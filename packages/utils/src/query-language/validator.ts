import { DATA_QUERY_LIMITS, type DataQueryScope, type DataQueryValueType } from '../constants/data-query';
import type {
  ColumnRef,
  DatasetRef,
  Expression,
  FunctionCall,
  JoinType,
  NumberLiteral,
  Query,
  StringLiteral
} from './ast';
import {
  canReadColumn,
  DATA_QUERY_CLASS_SCOPES,
  isJoinKey,
  joinKeysBetween,
  type DataQueryColumn,
  type DataQueryDataset
} from './catalog';
import { invalidError, QueryLanguageError, type SourcePosition } from './errors';
import { DATE_TRUNC_UNITS, INTERVAL_UNITS, isAggregateFunction, MAX_ROUND_PLACES } from './functions';
import { closestNames } from './suggest';

export type ValidateQueryOptions = {
  catalog: readonly DataQueryDataset[];
  scopes: readonly DataQueryScope[];
  /** The most rows a query may return: 1,000 for queries, 50,000 for exports. */
  maxRows: number;
  /** Rows returned when neither the query nor the request sets a limit. Defaults to 100. */
  defaultRows?: number;
  /** The request's own limit, which can only lower the query's. */
  requestedLimit?: number;
};

export type QuerySource = {
  alias: string;
  dataset: DataQueryDataset;
  join?: { type: JoinType; keys: string[] };
};

export type ResolvedColumn = { source: string; column: DataQueryColumn };

export type OutputColumn = { name: string; type: DataQueryValueType; expression: Expression };

/** A query the validator accepted, with every name resolved against the catalog, ready to compile. */
export type ValidatedQuery = {
  ast: Query;
  sources: QuerySource[];
  /** The result columns in order, with `*` expanded to the columns the scopes can read. */
  output: OutputColumn[];
  /** The dataset column behind every column reference, including the references `*` expands to. */
  columns: ReadonlyMap<ColumnRef, ResolvedColumn>;
  /** GROUP BY and ORDER BY references to a select alias, as an index into `output`. */
  aliases: ReadonlyMap<ColumnRef, number>;
  /** String literals that stand for an id or a timestamp. Every other string literal is text. */
  stringTypes: ReadonlyMap<StringLiteral, 'uuid' | 'timestamp'>;
  /** Whole-number literals compared with a whole number, such as an integer column: bound as integers so indexes apply. */
  integerLiterals: ReadonlySet<NumberLiteral>;
  aggregated: boolean;
  limit: number;
  offset: number;
};

/** `string` is a string literal, whose type comes from what it is compared with. */
type Type = DataQueryValueType | 'string' | 'null';
type Context = { scope: QuerySource[]; clause: string; aggregates: 'allowed' | 'forbidden' | 'inside' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIMESTAMP =
  /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}(?::?\d{2})?)?)?$/;
const INTERVAL = new RegExp(`^(\\d{1,6}) (${INTERVAL_UNITS.join('|')})s?$`);

const INT8_MAX = 2n ** 63n - 1n;
const INT8_MIN = -(2n ** 63n);

const isNumber = (type: Type): type is 'integer' | 'numeric' => type === 'integer' || type === 'numeric';

const TYPE_NAMES: Record<Type, string> = {
  uuid: 'an id',
  text: 'text',
  integer: 'a number',
  numeric: 'a number',
  boolean: 'true or false',
  timestamp: 'a timestamp',
  interval: 'an interval',
  string: 'a string',
  null: 'NULL'
};

function isValidTimestamp(value: string): boolean {
  const match = TIMESTAMP.exec(value);
  if (!match) return false;

  const [year, month, day, hour = 0, minute = 0, second = 0] = match.slice(1).map((part) => Number(part ?? 0));
  const daysInMonth = new Date(Date.UTC(year!, month!, 0)).getUTCDate();

  return month! >= 1 && month! <= 12 && day! >= 1 && day! <= daysInMonth && hour < 24 && minute < 60 && second < 60;
}

function describeColumn(ref: ColumnRef): string {
  return ref.table ? `${ref.table}.${ref.name}` : ref.name;
}

/** Where an expression's text starts: binary nodes sit at their operator, so follow the left operand. */
function startOf(expression: Expression): SourcePosition {
  switch (expression.kind) {
    case 'arithmetic':
    case 'comparison':
    case 'logical':
      return startOf(expression.left);
    case 'in':
    case 'between':
    case 'isNull':
    case 'like':
      return startOf(expression.operand);
    default:
      return expression.position;
  }
}

function walk(expression: Expression, visit: (node: Expression, insideAggregate: boolean) => void, inside = false) {
  visit(expression, inside);

  const children = (): Expression[] => {
    switch (expression.kind) {
      case 'negate':
      case 'not':
        return [expression.operand];
      case 'arithmetic':
      case 'comparison':
      case 'logical':
        return [expression.left, expression.right];
      case 'in':
        return [expression.operand];
      case 'between':
        return [expression.operand, expression.low, expression.high];
      case 'isNull':
        return [expression.operand];
      case 'like':
        return [expression.operand];
      case 'case':
        return [
          ...expression.branches.flatMap((branch) => [branch.when, branch.then]),
          ...(expression.otherwise ? [expression.otherwise] : [])
        ];
      case 'function':
        return expression.args;
      case 'extract':
        return [expression.source];
      default:
        return [];
    }
  };

  const insideChildren = inside || (expression.kind === 'function' && isAggregateFunction(expression.name));
  for (const child of children()) walk(child, visit, insideChildren);
}

function containsAggregate(expression: Expression): boolean {
  let found = false;
  walk(expression, (node) => {
    if (node.kind === 'function' && isAggregateFunction(node.name)) found = true;
  });
  return found;
}

class Validator {
  private readonly sources: QuerySource[] = [];
  private readonly columns = new Map<ColumnRef, ResolvedColumn>();
  private readonly aliases = new Map<ColumnRef, number>();
  private readonly stringTypes = new Map<StringLiteral, 'uuid' | 'timestamp'>();
  private readonly integerLiterals = new Set<NumberLiteral>();

  constructor(
    private readonly query: Query,
    private readonly options: ValidateQueryOptions
  ) {}

  validate(): ValidatedQuery {
    const { query } = this;

    this.addSource(query.from);
    for (const join of query.joins) {
      const source = this.addSource(join.dataset);
      source.join = { type: join.type, keys: this.validateJoin(join.on, source) };
    }

    const output = this.validateSelect();

    if (query.where)
      this.requireCondition(query.where, { scope: this.sources, clause: 'WHERE', aggregates: 'forbidden' });

    const explicitAliases = new Map<string, number>();
    if (!query.select.star) {
      query.select.items.forEach((item, index) => {
        if (item.alias !== undefined) explicitAliases.set(item.alias, index);
      });
    }

    for (const ref of query.groupBy) this.resolveTarget(ref, explicitAliases);
    if (query.having)
      this.requireCondition(query.having, { scope: this.sources, clause: 'HAVING', aggregates: 'allowed' });

    const outputNames = new Map(output.map((column, index) => [column.name, index]));
    for (const item of query.orderBy) this.resolveTarget(item.target, outputNames);

    const aggregated =
      query.groupBy.length > 0 ||
      query.having !== undefined ||
      output.some((column) => containsAggregate(column.expression));
    if (aggregated) this.checkGrouping(output);

    return {
      ast: query,
      sources: this.sources,
      output,
      columns: this.columns,
      aliases: this.aliases,
      stringTypes: this.stringTypes,
      integerLiterals: this.integerLiterals,
      aggregated,
      ...this.validateLimits()
    };
  }

  private addSource(ref: DatasetRef): QuerySource {
    const dataset = this.options.catalog.find((candidate) => candidate.name === ref.name);
    if (!dataset) {
      throw new QueryLanguageError('QUERY_UNKNOWN_DATASET', `Unknown dataset ${ref.name}.`, {
        position: ref.position,
        suggestions: closestNames(
          ref.name,
          this.options.catalog.map((candidate) => candidate.name)
        )
      });
    }

    const alias = ref.alias ?? ref.name;
    if (this.sources.some((source) => source.alias === alias)) {
      throw invalidError(`The name ${alias} is used for two datasets: give one a different alias.`, ref.position);
    }

    const source: QuerySource = { alias, dataset };
    this.sources.push(source);
    return source;
  }

  /** ON must be one or more `a.key = b.key` joined with AND, linking the new dataset to an earlier one by a join key. */
  private validateJoin(on: Expression, joined: QuerySource): string[] {
    const earlier = this.sources.slice(0, -1);
    const allowedKeys = earlier.flatMap((source) =>
      joinKeysBetween(source.dataset, joined.dataset).map((key) => `${joined.alias}.${key} = ${source.alias}.${key}`)
    );
    const invalid = (reason: string, position: SourcePosition) =>
      new QueryLanguageError('QUERY_INVALID_JOIN', reason, { position, allowedKeys });

    if (allowedKeys.length === 0) {
      throw invalid(
        `${joined.dataset.name} cannot be joined to ${earlier.map((source) => source.dataset.name).join(' or ')}: they share no join key.`,
        startOf(on)
      );
    }

    const conditions: Expression[] = [];
    const collect = (expression: Expression) => {
      if (expression.kind === 'logical' && expression.operator === 'AND') {
        collect(expression.left);
        collect(expression.right);
      } else {
        conditions.push(expression);
      }
    };
    collect(on);

    const keys: string[] = [];
    const context: Context = { scope: this.sources, clause: 'ON', aggregates: 'forbidden' };
    const usage = `Join ${joined.dataset.name} with ON and its join keys, for example ON ${allowedKeys[0]}.`;

    for (const condition of conditions) {
      if (
        condition.kind !== 'comparison' ||
        condition.operator !== '=' ||
        condition.left.kind !== 'column' ||
        condition.right.kind !== 'column'
      ) {
        throw invalid(`ON takes only join keys. ${usage} Put filters in WHERE.`, startOf(condition));
      }

      const left = this.resolveColumn(condition.left, context);
      const right = this.resolveColumn(condition.right, context);
      const sides = [left.source, right.source];

      if (
        left.column.name !== right.column.name ||
        !isJoinKey(left.column.name) ||
        !sides.includes(joined.alias) ||
        sides[0] === sides[1]
      ) {
        throw invalid(
          `${describeColumn(condition.left)} = ${describeColumn(condition.right)} is not a join key of ${joined.dataset.name} and an earlier dataset. ${usage}`,
          startOf(condition)
        );
      }
      keys.push(left.column.name);
    }

    return keys;
  }

  private validateSelect(): Array<OutputColumn> {
    const { select } = this.query;
    let output: OutputColumn[];

    if (select.star) {
      const readable = this.sources.flatMap((source) =>
        source.dataset.columns
          .filter((column) => canReadColumn(column, this.options.scopes))
          .map((column) => ({ source, column }))
      );
      if (readable.length === 0) {
        throw new QueryLanguageError(
          'QUERY_COLUMN_FORBIDDEN',
          'This credential cannot read any column of these datasets.',
          {
            position: select.position,
            requiredScope: 'data:read'
          }
        );
      }

      const counts = new Map<string, number>();
      for (const { column } of readable) counts.set(column.name, (counts.get(column.name) ?? 0) + 1);

      output = readable.map(({ source, column }) => {
        const ref: ColumnRef = { kind: 'column', position: select.position, table: source.alias, name: column.name };
        this.columns.set(ref, { source: source.alias, column });
        return {
          name: counts.get(column.name)! > 1 ? `${source.alias}.${column.name}` : column.name,
          type: column.type,
          expression: ref
        };
      });
    } else {
      const context: Context = { scope: this.sources, clause: 'SELECT', aggregates: 'allowed' };
      output = select.items.map((item, index) => ({
        name: item.alias ?? this.defaultName(item.expression, index),
        type: this.outputType(this.typeOf(item.expression, context)),
        expression: item.expression
      }));

      const seen = new Set<string>();
      select.items.forEach((item, index) => {
        const name = output[index]!.name;
        if (seen.has(name)) {
          throw invalidError(`Two result columns are named ${name}: give one an alias with AS.`, item.position);
        }
        seen.add(name);
      });
    }

    if (output.length > DATA_QUERY_LIMITS.maxSelectedColumns) {
      throw new QueryLanguageError(
        'QUERY_LIMIT_EXCEEDED',
        `A query can return at most ${DATA_QUERY_LIMITS.maxSelectedColumns} columns; this one returns ${output.length}.`,
        { limit: { name: 'selectedColumns', value: DATA_QUERY_LIMITS.maxSelectedColumns } }
      );
    }

    return output;
  }

  private defaultName(expression: Expression, index: number): string {
    if (expression.kind === 'column') return expression.name;
    if (expression.kind === 'function') return expression.name;
    if (expression.kind === 'extract') return 'extract';
    if (expression.kind === 'case') return 'case';
    return `column_${index + 1}`;
  }

  private outputType(type: Type): DataQueryValueType {
    return type === 'string' || type === 'null' ? 'text' : type;
  }

  /** GROUP BY and ORDER BY: an unqualified name that matches `aliases` refers to that select item, otherwise to a column. */
  private resolveTarget(ref: ColumnRef, aliases: ReadonlyMap<string, number>): void {
    const index = ref.table === undefined ? aliases.get(ref.name) : undefined;
    if (index !== undefined) {
      this.aliases.set(ref, index);
      return;
    }
    this.resolveColumn(ref, { scope: this.sources, clause: 'GROUP BY', aggregates: 'forbidden' });
  }

  /** In an aggregated query, every column outside an aggregate must be grouped, unless its select item is. */
  private checkGrouping(output: OutputColumn[]): void {
    const key = (ref: ColumnRef) => {
      const resolved = this.columns.get(ref)!;
      return `${resolved.source}.${resolved.column.name}`;
    };
    const groupedColumns = new Set<string>();
    const groupedItems = new Set<number>();

    for (const ref of this.query.groupBy) {
      const index = this.aliases.get(ref);
      if (index === undefined) {
        groupedColumns.add(key(ref));
      } else if (containsAggregate(output[index]!.expression)) {
        throw invalidError(`${ref.name} cannot be in GROUP BY: it is an aggregate.`, ref.position);
      } else {
        groupedItems.add(index);
        const aliased = output[index]!.expression;
        if (aliased.kind === 'column') groupedColumns.add(key(aliased));
      }
    }

    const requireGrouped = (expression: Expression) =>
      walk(expression, (node, insideAggregate) => {
        if (node.kind === 'column' && !insideAggregate && !groupedColumns.has(key(node))) {
          throw invalidError(
            `${describeColumn(node)} must be in GROUP BY or inside an aggregate such as count or max.`,
            node.position
          );
        }
      });

    output.forEach((column, index) => {
      if (!groupedItems.has(index)) requireGrouped(column.expression);
    });
    if (this.query.having) requireGrouped(this.query.having);
    for (const item of this.query.orderBy) {
      if (!this.aliases.has(item.target)) requireGrouped(item.target);
    }
  }

  private validateLimits(): { limit: number; offset: number } {
    const { maxRows, requestedLimit } = this.options;
    const tooMany = (reason: string, position?: SourcePosition) =>
      new QueryLanguageError('QUERY_LIMIT_EXCEEDED', reason, {
        ...(position ? { position } : {}),
        limit: { name: 'rows', value: maxRows }
      });

    const queryLimit = this.query.limit ? Number(this.query.limit.value) : undefined;
    if (queryLimit !== undefined && queryLimit > maxRows) {
      throw tooMany(`LIMIT can be at most ${maxRows}.`, this.query.limit!.position);
    }
    if (requestedLimit !== undefined && requestedLimit > maxRows) {
      throw tooMany(`The limit can be at most ${maxRows}.`);
    }

    const base =
      queryLimit ?? requestedLimit ?? Math.min(this.options.defaultRows ?? DATA_QUERY_LIMITS.defaultRows, maxRows);
    const offset = this.query.offset ? this.wholeNumber(this.query.offset, 'OFFSET') : 0;

    return { limit: requestedLimit === undefined ? base : Math.min(base, requestedLimit), offset };
  }

  private wholeNumber(literal: NumberLiteral, clause: string): number {
    const value = Number(literal.value);
    if (!Number.isSafeInteger(value)) throw invalidError(`${clause} is too large.`, literal.position);
    return value;
  }

  private requireCondition(expression: Expression, context: Context): void {
    const type = this.typeOf(expression, context);
    if (type !== 'boolean') {
      throw invalidError(
        `${context.clause} needs a condition that is true or false, not ${TYPE_NAMES[type]}.`,
        startOf(expression)
      );
    }
  }

  private resolveColumn(ref: ColumnRef, context: Context): ResolvedColumn {
    let source: QuerySource;
    let column: DataQueryColumn | undefined;

    if (ref.table !== undefined) {
      const qualifier = context.scope.find((candidate) => candidate.alias === ref.table);
      if (!qualifier) {
        const aliased = context.scope.find((candidate) => candidate.dataset.name === ref.table);
        throw new QueryLanguageError(
          'QUERY_UNKNOWN_DATASET',
          aliased
            ? `${ref.table} has the alias ${aliased.alias} here: write ${aliased.alias}.${ref.name}.`
            : `Unknown dataset or alias ${ref.table}.`,
          {
            position: ref.position,
            suggestions: aliased
              ? []
              : closestNames(
                  ref.table,
                  context.scope.map((candidate) => candidate.alias)
                )
          }
        );
      }
      source = qualifier;
      column = source.dataset.columns.find((candidate) => candidate.name === ref.name);
      if (!column) {
        throw new QueryLanguageError('QUERY_UNKNOWN_COLUMN', `${source.dataset.name} has no column ${ref.name}.`, {
          position: ref.position,
          suggestions: closestNames(
            ref.name,
            source.dataset.columns.map((candidate) => candidate.name)
          )
        });
      }
    } else {
      const matches = context.scope.filter((candidate) =>
        candidate.dataset.columns.some((dataset) => dataset.name === ref.name)
      );

      if (matches.length === 0) {
        throw new QueryLanguageError('QUERY_UNKNOWN_COLUMN', `Unknown column ${ref.name}.`, {
          position: ref.position,
          suggestions: closestNames(
            ref.name,
            context.scope.flatMap((candidate) => candidate.dataset.columns.map((dataset) => dataset.name))
          )
        });
      }
      if (matches.length > 1) {
        throw invalidError(
          `${ref.name} is in more than one dataset: write ${matches.map((match) => `${match.alias}.${ref.name}`).join(' or ')}.`,
          ref.position
        );
      }
      source = matches[0]!;
      column = source.dataset.columns.find((candidate) => candidate.name === ref.name)!;
    }

    if (!canReadColumn(column, this.options.scopes)) {
      const requiredScope = DATA_QUERY_CLASS_SCOPES[column.class];
      throw new QueryLanguageError(
        'QUERY_COLUMN_FORBIDDEN',
        `Reading ${source.dataset.name}.${column.name} needs the ${requiredScope} scope.`,
        { position: ref.position, requiredScope }
      );
    }

    const resolved = { source: source.alias, column };
    this.columns.set(ref, resolved);
    return resolved;
  }

  private typeOf(expression: Expression, context: Context): Type {
    switch (expression.kind) {
      case 'column':
        return this.resolveColumn(expression, context).column.type;
      case 'string':
        return 'string';
      case 'number':
        return expression.value.includes('.') ? 'numeric' : 'integer';
      case 'boolean':
        return 'boolean';
      case 'null':
        return 'null';
      case 'interval':
        if (!INTERVAL.test(expression.value.trim().toLowerCase())) {
          throw invalidError(
            `INTERVAL takes a whole number and one unit, such as '90 days'. Units: ${INTERVAL_UNITS.join(', ')}.`,
            startOf(expression)
          );
        }
        return 'interval';
      case 'negate': {
        const type = this.typeOf(expression.operand, context);
        if (isNumber(type) || type === 'interval') return type;
        throw invalidError(`Only numbers and intervals can be negated, not ${TYPE_NAMES[type]}.`, expression.position);
      }
      case 'not':
        this.requireBoolean(expression.operand, context, 'NOT');
        return 'boolean';
      case 'logical':
        this.requireBoolean(expression.left, context, expression.operator);
        this.requireBoolean(expression.right, context, expression.operator);
        return 'boolean';
      case 'arithmetic':
        return this.arithmeticType(expression, context);
      case 'comparison': {
        if (expression.left.kind === 'null' || expression.right.kind === 'null') {
          throw invalidError('Comparing with NULL is never true: use IS NULL or IS NOT NULL.', expression.position);
        }
        this.requireComparable(expression.left, expression.right, context, expression.operator, expression.position);
        return 'boolean';
      }
      case 'in':
        for (const value of expression.values) {
          if (value.kind === 'null') {
            throw invalidError('NULL never matches in IN: use IS NULL or IS NOT NULL.', value.position);
          }
          this.requireComparable(expression.operand, value, context, 'IN', value.position);
        }
        return 'boolean';
      case 'between':
        this.requireComparable(expression.operand, expression.low, context, 'BETWEEN', expression.low.position);
        this.requireComparable(expression.operand, expression.high, context, 'BETWEEN', expression.high.position);
        return 'boolean';
      case 'isNull':
        this.typeOf(expression.operand, context);
        return 'boolean';
      case 'like': {
        const keyword = expression.caseInsensitive ? 'ILIKE' : 'LIKE';
        const type = this.typeOf(expression.operand, context);
        if (type !== 'text') {
          throw invalidError(`${keyword} works on text, not ${TYPE_NAMES[type]}.`, expression.position);
        }
        this.checkLikePattern(expression.pattern, keyword);
        return 'boolean';
      }
      case 'case': {
        for (const branch of expression.branches) this.requireBoolean(branch.when, context, 'WHEN');
        const results = [...expression.branches.map((branch) => branch.then)];
        if (expression.otherwise) results.push(expression.otherwise);
        return this.commonType(results, context, 'The results of CASE');
      }
      case 'function':
        return this.functionType(expression, context);
      case 'extract': {
        const type = this.typeOf(expression.source, context);
        if (type !== 'timestamp' && type !== 'interval') {
          throw invalidError(
            `extract works on timestamps and intervals, not ${TYPE_NAMES[type]}.`,
            expression.position
          );
        }
        return 'numeric';
      }
    }
  }

  private requireBoolean(expression: Expression, context: Context, operator: string): void {
    const type = this.typeOf(expression, context);
    if (type !== 'boolean') {
      throw invalidError(
        `${operator} needs a condition that is true or false, not ${TYPE_NAMES[type]}.`,
        expression.position
      );
    }
  }

  private arithmeticType(expression: Expression & { kind: 'arithmetic' }, context: Context): Type {
    const left = this.typeOf(expression.left, context);
    const right = this.typeOf(expression.right, context);
    if (isNumber(left) && isNumber(right)) {
      return expression.operator === '/' || left === 'numeric' || right === 'numeric' ? 'numeric' : 'integer';
    }

    const pair = `${left} ${expression.operator} ${right}`;
    const result: Record<string, Type> = {
      'timestamp + interval': 'timestamp',
      'interval + timestamp': 'timestamp',
      'timestamp - interval': 'timestamp',
      'timestamp - timestamp': 'interval',
      'interval + interval': 'interval',
      'interval - interval': 'interval'
    };

    if (pair in result) return result[pair]!;
    throw invalidError(
      `Cannot use ${expression.operator} on ${TYPE_NAMES[left]} and ${TYPE_NAMES[right]}.`,
      expression.position
    );
  }

  private requireComparable(
    left: Expression,
    right: Expression,
    context: Context,
    operator: string,
    position: SourcePosition
  ): void {
    const leftType = this.typeOf(left, context);
    const rightType = this.typeOf(right, context);

    if (leftType === 'string' && rightType !== 'string') this.checkStringAs(left as StringLiteral, rightType, operator);
    else if (rightType === 'string' && leftType !== 'string')
      this.checkStringAs(right as StringLiteral, leftType, operator);
    else if (isNumber(leftType) && isNumber(rightType)) {
      if (rightType === 'integer') this.markInteger(left);
      if (leftType === 'integer') this.markInteger(right);
    } else if (leftType !== rightType) {
      throw invalidError(
        `Cannot compare ${TYPE_NAMES[leftType]} with ${TYPE_NAMES[rightType]} using ${operator}.`,
        position
      );
    }
  }

  /**
   * A whole-number literal, or its negation, compared with a whole number is bound as an integer if it fits in 64 bits.
   * The literal is cast before it is negated, so the literal itself has to fit.
   */
  private markInteger(expression: Expression): void {
    const literal = expression.kind === 'negate' ? expression.operand : expression;
    if (literal.kind !== 'number' || literal.value.includes('.')) return;
    const value = BigInt(literal.value);
    if (value >= INT8_MIN && value <= INT8_MAX) this.integerLiterals.add(literal);
  }

  /** A string literal can stand for text, an id or a timestamp, if it is written as one. */
  private checkStringAs(literal: StringLiteral, type: Type, operator: string): void {
    if (type === 'text') return;
    if ((type === 'uuid' && UUID.test(literal.value)) || (type === 'timestamp' && isValidTimestamp(literal.value))) {
      this.stringTypes.set(literal, type);
      return;
    }

    if (type === 'uuid') {
      throw invalidError(`'${literal.value}' is not an id: ids look like 7c1e0a52-…`, literal.position);
    }
    if (type === 'timestamp') {
      throw invalidError(
        `'${literal.value}' is not a date: write 'YYYY-MM-DD' or 'YYYY-MM-DD HH:MM:SS', with an optional time zone.`,
        literal.position
      );
    }
    throw invalidError(`Cannot compare ${TYPE_NAMES[type]} with a string using ${operator}.`, literal.position);
  }

  private checkLikePattern(pattern: StringLiteral, keyword: string): void {
    const value = pattern.value;
    const prefix = /^[^%]+%$/.test(value);
    const contains = /^%[^%]+%$/.test(value);

    if (!prefix && !contains) {
      throw invalidError(
        `${keyword} takes a prefix ('abc%') or a contains match ('%abc%'). To match the whole value, use =.`,
        pattern.position
      );
    }
  }

  /** The type several results share. NULL fits any type; a string literal fits text, ids and timestamps. */
  private commonType(expressions: Expression[], context: Context, subject: string): Type {
    const typed = expressions.map((expression) => ({ expression, type: this.typeOf(expression, context) }));
    const concrete = typed.filter(({ type }) => type !== 'null' && type !== 'string');
    let result = concrete[0]?.type ?? (typed.some(({ type }) => type === 'string') ? 'text' : 'null');
    if (isNumber(result) && concrete.some(({ type }) => type === 'numeric')) result = 'numeric';

    for (const { expression, type } of typed) {
      if (type === 'null') continue;
      if (type === 'string') this.checkStringAs(expression as StringLiteral, result, 'CASE');
      else if (type !== result && !(isNumber(type) && isNumber(result))) {
        throw invalidError(
          `${subject} must all have one type: found ${TYPE_NAMES[result]} and ${TYPE_NAMES[type]}.`,
          startOf(expression)
        );
      }
    }

    return result;
  }

  private functionType(call: FunctionCall, context: Context): Type {
    const aggregate = isAggregateFunction(call.name);

    if (aggregate && context.aggregates === 'forbidden') {
      throw invalidError(
        `Aggregates such as ${call.name} are not allowed in ${context.clause}${context.clause === 'WHERE' ? ': use HAVING' : ''}.`,
        call.position
      );
    }
    if (aggregate && context.aggregates === 'inside') {
      throw invalidError('Aggregates cannot be nested.', call.position);
    }

    const argumentContext: Context = aggregate ? { ...context, aggregates: 'inside' } : context;
    const argument = (index: number) => this.typeOf(call.args[index]!, argumentContext);
    const requireArgument = (index: number, allowed: Type[], description: string): Type => {
      const type = argument(index);
      if (!allowed.includes(type)) {
        throw invalidError(`${call.name} takes ${description}, not ${TYPE_NAMES[type]}.`, call.args[index]!.position);
      }
      return type;
    };

    switch (call.name) {
      case 'count':
        if (!call.star) argument(0);
        return 'integer';
      case 'sum':
        return requireArgument(0, ['integer', 'numeric'], 'a number');
      case 'avg':
        requireArgument(0, ['integer', 'numeric'], 'a number');
        return 'numeric';
      case 'min':
      case 'max':
        return requireArgument(0, ['integer', 'numeric', 'text', 'timestamp'], 'a number, text or a timestamp');
      case 'date_trunc': {
        const unit = call.args[0]!;
        if (unit.kind !== 'string' || !(DATE_TRUNC_UNITS as readonly string[]).includes(unit.value.toLowerCase())) {
          throw invalidError(
            `date_trunc takes a unit first: ${DATE_TRUNC_UNITS.map((name) => `'${name}'`).join(', ')}.`,
            unit.position
          );
        }
        requireArgument(1, ['timestamp'], 'a timestamp after the unit');
        return 'timestamp';
      }
      case 'now':
        return 'timestamp';
      case 'coalesce':
        return this.commonType(call.args, argumentContext, 'The arguments of coalesce');
      case 'lower':
      case 'upper':
        requireArgument(0, ['text'], 'text');
        return 'text';
      case 'round': {
        requireArgument(0, ['integer', 'numeric'], 'a number');
        const places = call.args[1];
        if (
          places &&
          (places.kind !== 'number' || !/^\d+$/.test(places.value) || Number(places.value) > MAX_ROUND_PLACES)
        ) {
          throw invalidError(
            `round takes the number of decimal places as a whole number from 0 to ${MAX_ROUND_PLACES}.`,
            places.position
          );
        }
        return 'numeric';
      }
      default:
        throw invalidError(`The function ${call.name} is not supported.`, call.position);
    }
  }
}

/**
 * Checks a parsed query against the catalog and the credential's scopes: every dataset and column exists, joins use
 * join keys, types fit, columns are readable, aggregates are grouped, and every limit holds. Throws a
 * `QueryLanguageError` otherwise.
 */
export function validateQuery(query: Query, options: ValidateQueryOptions): ValidatedQuery {
  return new Validator(query, options).validate();
}
