import { sql, type SQL } from 'drizzle-orm';

import type { DataQueryValueType } from '@cio/utils/constants/data-query';
import type {
  ColumnRef,
  Expression,
  FunctionCall,
  LikeExpression,
  StringLiteral,
  ValidatedQuery
} from '@cio/utils/query-language';

import { anchoredDataset } from './anchor';
import { getDataQueryDataset, type DataQueryDataset } from './catalog';

export type CompiledDataQuery = {
  query: SQL;
  /** The result columns in order. The query names them c0, c1, … so no name can be cut short or collide. */
  columns: Array<{ name: string; type: DataQueryValueType }>;
  limit: number;
  offset: number;
};

export type CompileDataQueryOptions = {
  /** The most rows the surface may return: the query's own limit can only be lower. */
  maxRows: number;
  /** Fetch one row past the limit, so the caller can tell whether the result was cut short. */
  fetchOneMore?: boolean;
};

const STRING_TYPES = { text: sql.raw('text'), uuid: sql.raw('uuid'), timestamp: sql.raw('timestamptz') };
const COMPARISONS = { '=': '=', '!=': '<>', '<': '<', '<=': '<=', '>': '>', '>=': '>=' } as const;
const ARITHMETIC = { '+': '+', '-': '-', '*': '*' } as const;
const AGGREGATES = { count: 'count', sum: 'sum', avg: 'avg', min: 'min', max: 'max' } as const;
const TEXT_FUNCTIONS = { lower: 'lower', upper: 'upper' } as const;

/**
 * The pattern a CIOQL LIKE means. `%` is the only wildcard, and only at the ends; `%`, `_` and `\` anywhere else are
 * literal characters, so they are escaped for Postgres, which reads the result with `ESCAPE '\'`.
 */
export function likePattern(pattern: string): string {
  const contains = pattern.startsWith('%');
  const text = pattern.slice(contains ? 1 : 0, -1);

  return `${contains ? '%' : ''}${text.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
}

class Compiler {
  private readonly tables = new Map<string, { name: string; dataset: DataQueryDataset }>();

  constructor(private readonly validated: ValidatedQuery) {
    validated.sources.forEach((source, index) => {
      const dataset = getDataQueryDataset(source.dataset.name);
      if (!dataset || dataset.view !== source.dataset.view) {
        throw new Error(`Data query compiler: ${source.dataset.name} is not a catalog dataset`);
      }
      this.tables.set(source.alias, { name: `t${index}`, dataset });
    });
  }

  compile(options: CompileDataQueryOptions): CompiledDataQuery {
    const { ast, output, sources } = this.validated;
    const limit = Math.min(this.validated.limit, options.maxRows);
    const offset = this.validated.offset;

    const select = sql.join(
      output.map((column, index) => sql`${this.expression(column.expression)} AS ${sql.identifier(`c${index}`)}`),
      sql`, `
    );
    const from = sources.map((source, index) => {
      const table = this.tables.get(source.alias)!;
      const relation = sql`${anchoredDataset(table.dataset)} AS ${sql.identifier(table.name)}`;
      if (index === 0) return sql` FROM ${relation}`;

      const join = source.join!.type === 'left' ? sql` LEFT JOIN ` : sql` JOIN `;
      return sql`${join}${relation} ON ${this.expression(ast.joins[index - 1]!.on)}`;
    });
    const parts: SQL[] = [sql`SELECT ${select}`, ...from];

    if (ast.where) parts.push(sql` WHERE ${this.expression(ast.where)}`);
    if (ast.groupBy.length > 0) {
      parts.push(
        sql` GROUP BY ${sql.join(
          ast.groupBy.map((ref) => this.target(ref)),
          sql`, `
        )}`
      );
    }
    if (ast.having) parts.push(sql` HAVING ${this.expression(ast.having)}`);
    if (ast.orderBy.length > 0) {
      const items = ast.orderBy.map(
        (item) => sql`${this.target(item.target)} ${item.direction === 'desc' ? sql`DESC` : sql`ASC`}`
      );
      parts.push(sql` ORDER BY ${sql.join(items, sql`, `)}`);
    }
    parts.push(sql` LIMIT ${options.fetchOneMore ? limit + 1 : limit} OFFSET ${offset}`);

    const query = sql.join(parts);
    const columns = output.map((column) => ({ name: column.name, type: column.type }));
    return { query, columns, limit, offset };
  }

  /** A GROUP BY or ORDER BY target: a select alias becomes its position, so a bound value is never repeated. */
  private target(ref: ColumnRef): SQL {
    const index = this.validated.aliases.get(ref);
    return index === undefined ? this.column(ref) : sql.raw(String(index + 1));
  }

  private column(ref: ColumnRef): SQL {
    const resolved = this.validated.columns.get(ref);
    const table = resolved && this.tables.get(resolved.source);
    if (!resolved || !table || !table.dataset.columns.some((column) => column.name === resolved.column.name)) {
      throw new Error(`Data query compiler: ${ref.name} is not a resolved catalog column`);
    }

    return sql`${sql.identifier(table.name)}.${sql.identifier(resolved.column.name)}`;
  }

  private string(literal: StringLiteral): SQL {
    return sql`CAST(${literal.value} AS ${STRING_TYPES[this.validated.stringTypes.get(literal) ?? 'text']})`;
  }

  private expression(expression: Expression): SQL {
    switch (expression.kind) {
      case 'column':
        return this.column(expression);
      case 'string':
        return this.string(expression);
      case 'number':
        return this.validated.integerLiterals.has(expression)
          ? sql`CAST(${expression.value} AS bigint)`
          : sql`CAST(${expression.value} AS numeric)`;
      case 'boolean':
        return sql`CAST(${expression.value} AS boolean)`;
      case 'null':
        return sql`NULL`;
      case 'interval':
        return sql`CAST(${expression.value} AS interval)`;
      case 'negate':
        return sql`(- ${this.expression(expression.operand)})`;
      case 'not':
        return sql`(NOT ${this.expression(expression.operand)})`;
      case 'arithmetic': {
        const left = this.expression(expression.left);
        const right = this.expression(expression.right);
        // Division is always decimal: 1 / 4 is 0.25, never 0.
        if (expression.operator === '/') return sql`(CAST(${left} AS numeric) / CAST(${right} AS numeric))`;
        return sql`(${left} ${sql.raw(ARITHMETIC[expression.operator])} ${right})`;
      }
      case 'comparison':
        return sql`(${this.expression(expression.left)} ${sql.raw(COMPARISONS[expression.operator])} ${this.expression(expression.right)})`;
      case 'logical':
        return sql`(${this.expression(expression.left)} ${expression.operator === 'AND' ? sql`AND` : sql`OR`} ${this.expression(expression.right)})`;
      case 'in': {
        const values = sql.join(
          expression.values.map((value) => this.expression(value)),
          sql`, `
        );
        return sql`(${this.expression(expression.operand)} ${expression.negated ? sql`NOT IN` : sql`IN`} (${values}))`;
      }
      case 'between':
        return sql`(${this.expression(expression.operand)} ${expression.negated ? sql`NOT BETWEEN` : sql`BETWEEN`} ${this.expression(expression.low)} AND ${this.expression(expression.high)})`;
      case 'isNull':
        return sql`(${this.expression(expression.operand)} ${expression.negated ? sql`IS NOT NULL` : sql`IS NULL`})`;
      case 'like':
        return this.like(expression);
      case 'case': {
        const branches = expression.branches.map(
          (branch) => sql` WHEN ${this.expression(branch.when)} THEN ${this.expression(branch.then)}`
        );
        const otherwise = expression.otherwise ? sql` ELSE ${this.expression(expression.otherwise)}` : sql``;
        return sql`(CASE${sql.join(branches)}${otherwise} END)`;
      }
      case 'function':
        return this.call(expression);
      case 'extract':
        return sql`date_part(CAST(${expression.field} AS text), ${this.expression(expression.source)})`;
    }
  }

  private like(expression: LikeExpression): SQL {
    const keyword = expression.caseInsensitive
      ? expression.negated
        ? sql`NOT ILIKE`
        : sql`ILIKE`
      : expression.negated
        ? sql`NOT LIKE`
        : sql`LIKE`;

    return sql`(${this.expression(expression.operand)} ${keyword} CAST(${likePattern(expression.pattern.value)} AS text) ESCAPE '\\')`;
  }

  private call(call: FunctionCall): SQL {
    const args = call.args.map((argument) => this.expression(argument));

    switch (call.name) {
      case 'count':
        if (call.star) return sql`count(*)`;
        return call.distinct ? sql`count(DISTINCT ${args[0]})` : sql`count(${args[0]})`;
      case 'sum':
      case 'avg':
      case 'min':
      case 'max':
        return sql`${sql.raw(AGGREGATES[call.name])}(${args[0]})`;
      case 'date_trunc':
        return sql`date_trunc(${args[0]}, ${args[1]})`;
      case 'now':
        return sql`now()`;
      case 'coalesce':
        return sql`coalesce(${sql.join(args, sql`, `)})`;
      case 'lower':
      case 'upper':
        return sql`${sql.raw(TEXT_FUNCTIONS[call.name])}(${args[0]})`;
      case 'round': {
        const places = call.args[1];
        if (places && places.kind !== 'number') throw new Error('Data query compiler: round takes a number of places');
        const digits = places ? sql`, CAST(${places.value} AS integer)` : sql``;
        return sql`round(CAST(${args[0]} AS numeric)${digits})`;
      }
      default:
        throw new Error(`Data query compiler: ${call.name} is not an allowlisted function`);
    }
  }
}

/**
 * Turns a validated CIOQL query into SQL over `query_api` views only. Every dataset is the anchored subquery the catalog
 * builds, every value is a bound parameter, and the row limit is the lower of the query's and the surface's.
 */
export function compileDataQuery(validated: ValidatedQuery, options: CompileDataQueryOptions): CompiledDataQuery {
  return new Compiler(validated).compile(options);
}
