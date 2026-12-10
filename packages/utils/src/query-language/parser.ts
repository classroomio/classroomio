import { DATA_QUERY_LIMITS } from '../constants/data-query';
import type {
  ColumnRef,
  ComparisonOperator,
  DatasetRef,
  Expression,
  Join,
  JoinType,
  Literal,
  NumberLiteral,
  OrderItem,
  Query,
  SelectItem,
  SelectList,
  StringLiteral
} from './ast';
import { parseError, QueryLanguageError, type SourcePosition } from './errors';
import { CIOQL_FUNCTIONS, EXTRACT_FIELDS, isCioqlFunction } from './functions';
import { closestNames } from './suggest';
import { tokenize, type Token } from './tokenizer';

const COMPARISON_OPERATORS = new Set<string>(['=', '!=', '<', '<=', '>', '>=']);
const PREDICATE_KEYWORDS = new Set(['IN', 'BETWEEN', 'LIKE', 'ILIKE', 'IS']);

/** Clauses after FROM, in the order they must appear. */
const CLAUSES = ['JOIN', 'WHERE', 'GROUP BY', 'HAVING', 'ORDER BY', 'LIMIT', 'OFFSET'] as const;
type Clause = (typeof CLAUSES)[number];

const EXPRESSION = 'a column, value or expression';
const SUBQUERIES = 'Subqueries are not supported.';

function describe(token: Token): string {
  switch (token.kind) {
    case 'end':
      return 'end of query';
    case 'keyword':
      return token.value;
    case 'number':
      return token.value;
    case 'string':
      return `the string '${token.value.length > 20 ? `${token.value.slice(0, 20)}…` : token.value}'`;
    default:
      return `'${token.value}'`;
  }
}

/**
 * A hand-written recursive-descent parser for the v1 grammar. It accepts only what the grammar lists, so anything it
 * does not recognise is an error: it never strips or skips input.
 */
class Parser {
  private index = 0;
  private nodes = 0;

  constructor(private readonly tokens: Token[]) {}

  parse(): Query {
    const start = this.peek();
    if (!this.isKeyword('SELECT')) throw this.unexpected(['SELECT']);
    this.next();
    this.count(start.position);

    if (this.isKeyword('DISTINCT')) {
      throw parseError('SELECT DISTINCT is not supported: use GROUP BY.', this.peek().position);
    }

    const select = this.parseSelectList();
    if (!this.isKeyword('FROM')) throw this.unexpected(select.star ? ['FROM'] : [',', 'FROM']);
    this.next();
    const from = this.parseDatasetRef();

    const query: Query = {
      kind: 'query',
      position: start.position,
      select,
      from,
      joins: [],
      groupBy: [],
      orderBy: [],
      nodeCount: 0
    };
    let last: Clause | 'FROM' = 'FROM';

    while (this.isKeyword('JOIN') || this.isKeyword('INNER') || this.isKeyword('LEFT')) {
      const join = this.parseJoin();
      if (query.joins.length === DATA_QUERY_LIMITS.maxJoins) {
        throw this.limitExceeded(
          'joins',
          DATA_QUERY_LIMITS.maxJoins,
          `A query can join at most ${DATA_QUERY_LIMITS.maxJoins} datasets.`,
          join.position
        );
      }
      query.joins.push(join);
      last = 'JOIN';
    }

    if (this.acceptKeyword('WHERE')) {
      query.where = this.parseExpression();
      last = 'WHERE';
    }
    if (this.isKeyword('GROUP')) {
      this.next();
      this.expectKeyword('BY');
      query.groupBy = this.parseList(() => this.parseColumnOrAlias('GROUP BY'));
      last = 'GROUP BY';
    }
    if (this.acceptKeyword('HAVING')) {
      query.having = this.parseExpression();
      last = 'HAVING';
    }
    if (this.isKeyword('ORDER')) {
      this.next();
      this.expectKeyword('BY');
      query.orderBy = this.parseList(() => this.parseOrderItem());
      last = 'ORDER BY';
    }
    if (this.acceptKeyword('LIMIT')) {
      query.limit = this.parseWholeNumber('LIMIT');
      last = 'LIMIT';
    }
    if (this.acceptKeyword('OFFSET')) {
      query.offset = this.parseWholeNumber('OFFSET');
      last = 'OFFSET';
    }

    if (this.peek().kind !== 'end') {
      const remaining = last === 'FROM' || last === 'JOIN' ? CLAUSES : CLAUSES.slice(CLAUSES.indexOf(last) + 1);
      throw this.unexpected([...remaining, 'end of query']);
    }

    query.nodeCount = this.nodes;
    return query;
  }

  private parseSelectList(): SelectList {
    const star = this.peek();
    if (this.isOperator('*')) {
      this.next();
      if (this.isPunctuation(',')) {
        throw parseError('* cannot be combined with other columns: list the columns instead.', this.peek().position);
      }
      return { star: true, position: star.position };
    }

    return { star: false, items: this.parseList(() => this.parseSelectItem()) };
  }

  private parseSelectItem(): SelectItem {
    const position = this.peek().position;
    this.count(position);
    const expression = this.parseExpression();
    const alias = this.parseAlias();

    return { kind: 'selectItem', position, expression, ...(alias ? { alias } : {}) };
  }

  private parseAlias(): string | undefined {
    if (this.acceptKeyword('AS')) return this.expectIdentifier('an alias').value;
    if (this.peek().kind === 'identifier') return this.next().value;
    return undefined;
  }

  private parseDatasetRef(): DatasetRef {
    const token = this.peek();

    if (this.isPunctuation('(') || this.isKeyword('SELECT')) {
      throw parseError(`${SUBQUERIES} FROM and JOIN take one dataset name.`, token.position);
    }
    const name = this.expectIdentifier('a dataset name');
    if (this.isPunctuation('.')) {
      throw parseError(`Dataset names are not qualified: write the dataset name on its own.`, token.position);
    }
    this.count(token.position);
    const alias = this.parseAlias();

    return { kind: 'dataset', position: token.position, name: name.value, ...(alias ? { alias } : {}) };
  }

  private parseJoin(): Join {
    const position = this.peek().position;
    let type: JoinType = 'inner';

    if (this.acceptKeyword('LEFT')) {
      type = 'left';
      this.acceptKeyword('OUTER');
    } else {
      this.acceptKeyword('INNER');
    }
    this.expectKeyword('JOIN');
    this.count(position);

    const dataset = this.parseDatasetRef();
    this.expectKeyword('ON');
    const on = this.parseExpression();

    return { kind: 'join', position, type, dataset, on };
  }

  private parseColumnOrAlias(clause: 'GROUP BY' | 'ORDER BY'): ColumnRef {
    const token = this.peek();
    const reason = `${clause} takes columns or select aliases. To use an expression, name it with AS in SELECT and use that name.`;

    if (token.kind !== 'identifier') {
      if (token.kind === 'number' || token.kind === 'string' || this.isPunctuation('(') || this.isOperator('-')) {
        throw parseError(reason, token.position);
      }
      throw this.unexpected(['a column or select alias']);
    }
    if (this.peekAt(1).kind === 'punctuation' && this.peekAt(1).value === '(') {
      throw parseError(reason, token.position);
    }

    const ref = this.parseColumnRef();
    if (this.isOperator() || this.isPunctuation('(')) throw parseError(reason, token.position);

    return ref;
  }

  private parseOrderItem(): OrderItem {
    const position = this.peek().position;
    const target = this.parseColumnOrAlias('ORDER BY');
    this.count(position);
    let direction: OrderItem['direction'] = 'asc';
    if (this.acceptKeyword('DESC')) direction = 'desc';
    else this.acceptKeyword('ASC');

    return { kind: 'orderItem', position, target, direction };
  }

  private parseWholeNumber(clause: 'LIMIT' | 'OFFSET'): NumberLiteral {
    const token = this.peek();
    if (token.kind !== 'number' || token.value.includes('.')) {
      throw parseError(`${clause} takes a whole number, such as 100.`, token.position);
    }
    this.next();
    this.count(token.position);

    return { kind: 'number', position: token.position, value: token.value };
  }

  private parseExpression(): Expression {
    return this.parseOr();
  }

  private parseOr(): Expression {
    let left = this.parseAnd();
    while (this.isKeyword('OR')) {
      const position = this.next().position;
      this.count(position);
      left = { kind: 'logical', position, operator: 'OR', left, right: this.parseAnd() };
    }
    return left;
  }

  private parseAnd(): Expression {
    let left = this.parseNot();
    while (this.isKeyword('AND')) {
      const position = this.next().position;
      this.count(position);
      left = { kind: 'logical', position, operator: 'AND', left, right: this.parseNot() };
    }
    return left;
  }

  private parseNot(): Expression {
    if (this.isKeyword('NOT')) {
      const position = this.next().position;
      this.count(position);
      return { kind: 'not', position, operand: this.parseNot() };
    }
    return this.parsePredicate();
  }

  private parsePredicate(): Expression {
    const operand = this.parseAdditive();
    const predicate = this.parsePredicateTail(operand);

    if (predicate !== operand && this.startsPredicate()) {
      throw parseError('Comparisons cannot be chained: join them with AND.', this.peek().position);
    }
    return predicate;
  }

  private startsPredicate(): boolean {
    const token = this.peek();
    if (token.kind === 'operator' && COMPARISON_OPERATORS.has(token.value)) return true;
    if (token.kind !== 'keyword') return false;
    if (PREDICATE_KEYWORDS.has(token.value)) return true;

    const next = this.peekAt(1);
    return (
      token.value === 'NOT' && next.kind === 'keyword' && PREDICATE_KEYWORDS.has(next.value) && next.value !== 'IS'
    );
  }

  private parsePredicateTail(operand: Expression): Expression {
    const token = this.peek();

    if (token.kind === 'operator' && COMPARISON_OPERATORS.has(token.value)) {
      this.next();
      this.count(token.position);
      return {
        kind: 'comparison',
        position: token.position,
        operator: token.value as ComparisonOperator,
        left: operand,
        right: this.parseAdditive()
      };
    }

    if (this.isKeyword('IS')) {
      this.next();
      this.count(token.position);
      const negated = this.acceptKeyword('NOT');
      if (!this.isKeyword('NULL')) throw this.unexpected(negated ? ['NULL'] : ['NULL', 'NOT NULL']);
      this.next();
      return { kind: 'isNull', position: token.position, operand, negated };
    }

    let negated = false;
    if (this.isKeyword('NOT')) {
      const next = this.peekAt(1);
      if (next.kind !== 'keyword' || !['IN', 'BETWEEN', 'LIKE', 'ILIKE'].includes(next.value)) return operand;
      this.next();
      negated = true;
    }

    const keyword = this.peek();
    if (this.acceptKeyword('IN')) {
      this.count(keyword.position);
      return { kind: 'in', position: keyword.position, operand, values: this.parseInList(), negated };
    }
    if (this.acceptKeyword('BETWEEN')) {
      this.count(keyword.position);
      const low = this.parseAdditive();
      this.expectKeyword('AND');
      return { kind: 'between', position: keyword.position, operand, low, high: this.parseAdditive(), negated };
    }
    if (this.isKeyword('LIKE') || this.isKeyword('ILIKE')) {
      this.next();
      this.count(keyword.position);
      const pattern = this.peek();
      if (pattern.kind !== 'string') {
        throw parseError(`${keyword.value} takes a string pattern, such as 'abc%'.`, pattern.position);
      }
      this.next();
      this.count(pattern.position);
      const patternNode: StringLiteral = { kind: 'string', position: pattern.position, value: pattern.value };

      return {
        kind: 'like',
        position: keyword.position,
        operand,
        pattern: patternNode,
        caseInsensitive: keyword.value === 'ILIKE',
        negated
      };
    }

    return operand;
  }

  private parseInList(): Literal[] {
    const open = this.peek();
    this.expectPunctuation('(');
    if (this.isKeyword('SELECT')) throw parseError(`${SUBQUERIES} IN takes a list of values.`, this.peek().position);

    const values: Literal[] = [];
    do {
      const token = this.peek();
      if (values.length === DATA_QUERY_LIMITS.maxInListValues) {
        throw this.limitExceeded(
          'inListValues',
          DATA_QUERY_LIMITS.maxInListValues,
          `IN takes at most ${DATA_QUERY_LIMITS.maxInListValues} values.`,
          token.position
        );
      }
      values.push(this.parseLiteral());
    } while (this.acceptPunctuation(','));

    if (!this.isPunctuation(')')) throw this.unexpected([',', ')']);
    this.next();
    if (values.length === 0) throw parseError('IN takes at least one value.', open.position);

    return values;
  }

  private parseLiteral(): Literal {
    const token = this.peek();
    this.count(token.position);

    if (token.kind === 'string') {
      this.next();
      return { kind: 'string', position: token.position, value: token.value };
    }
    if (token.kind === 'number') {
      this.next();
      return { kind: 'number', position: token.position, value: token.value };
    }
    if (this.isOperator('-') && this.peekAt(1).kind === 'number') {
      this.next();
      return { kind: 'number', position: token.position, value: `-${this.next().value}` };
    }
    if (this.isKeyword('TRUE') || this.isKeyword('FALSE')) {
      this.next();
      return { kind: 'boolean', position: token.position, value: token.value === 'TRUE' };
    }
    if (this.isKeyword('NULL')) {
      this.next();
      return { kind: 'null', position: token.position };
    }

    throw parseError('IN takes a list of values: strings, numbers, TRUE, FALSE or NULL.', token.position);
  }

  private parseAdditive(): Expression {
    let left = this.parseMultiplicative();
    while (this.isOperator('+') || this.isOperator('-')) {
      const token = this.next();
      this.count(token.position);
      left = {
        kind: 'arithmetic',
        position: token.position,
        operator: token.value as '+' | '-',
        left,
        right: this.parseMultiplicative()
      };
    }
    return left;
  }

  private parseMultiplicative(): Expression {
    let left = this.parseUnary();
    while (this.isOperator('*') || this.isOperator('/')) {
      const token = this.next();
      this.count(token.position);
      left = {
        kind: 'arithmetic',
        position: token.position,
        operator: token.value as '*' | '/',
        left,
        right: this.parseUnary()
      };
    }
    return left;
  }

  private parseUnary(): Expression {
    if (this.isOperator('-')) {
      const position = this.next().position;
      this.count(position);
      return { kind: 'negate', position, operand: this.parseUnary() };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): Expression {
    const token = this.peek();

    switch (token.kind) {
      case 'number':
      case 'string':
        return this.parseLiteral();
      case 'identifier':
        return this.peekAt(1).kind === 'punctuation' && this.peekAt(1).value === '('
          ? this.parseFunctionCall()
          : this.parseColumnRef();
      case 'keyword':
        switch (token.value) {
          case 'TRUE':
          case 'FALSE':
          case 'NULL':
            return this.parseLiteral();
          case 'INTERVAL': {
            this.next();
            this.count(token.position);
            const value = this.peek();
            if (value.kind !== 'string') {
              throw parseError("INTERVAL takes a string, such as INTERVAL '90 days'.", value.position);
            }
            this.next();
            return { kind: 'interval', position: token.position, value: value.value };
          }
          case 'CASE':
            return this.parseCase();
          case 'SELECT':
            throw parseError(SUBQUERIES, token.position);
          case 'DISTINCT':
            throw parseError('DISTINCT is only supported in count(DISTINCT …).', token.position);
        }
        break;
      case 'punctuation':
        if (token.value === '(') {
          this.next();
          this.count(token.position);
          if (this.isKeyword('SELECT')) throw parseError(SUBQUERIES, this.peek().position);
          const expression = this.parseExpression();
          if (!this.isPunctuation(')')) throw this.unexpected([')']);
          this.next();
          return expression;
        }
        break;
    }

    throw this.unexpected([EXPRESSION]);
  }

  private parseColumnRef(): ColumnRef {
    const first = this.expectIdentifier('a column');
    this.count(first.position);

    if (!this.acceptPunctuation('.')) return { kind: 'column', position: first.position, name: first.value };

    if (this.isOperator('*')) {
      throw parseError(`${first.value}.* is not supported: write * on its own, or list the columns.`, first.position);
    }
    const name = this.expectIdentifier('a column');
    if (this.isPunctuation('.')) {
      throw parseError('Column names take at most one qualifier: the dataset or its alias.', first.position);
    }

    return { kind: 'column', position: first.position, table: first.value, name: name.value };
  }

  private parseFunctionCall(): Expression {
    const nameToken = this.next();
    const name = nameToken.value;
    const position = nameToken.position;

    if (!isCioqlFunction(name)) {
      throw new QueryLanguageError('QUERY_PARSE_ERROR', `The function ${name} is not supported.`, {
        position,
        suggestions: closestNames(name, Object.keys(CIOQL_FUNCTIONS))
      });
    }
    this.count(position);
    this.expectPunctuation('(');

    if (name === 'extract') {
      const field = this.peek();
      if (field.kind !== 'identifier' || !(EXTRACT_FIELDS as readonly string[]).includes(field.value)) {
        throw parseError(`extract takes a field before FROM, such as extract(year FROM …).`, field.position, [
          ...EXTRACT_FIELDS
        ]);
      }
      this.next();
      this.expectKeyword('FROM');
      const source = this.parseExpression();
      this.expectPunctuation(')');
      return { kind: 'extract', position, field: field.value, source };
    }

    if (name === 'count' && this.isOperator('*')) {
      this.next();
      this.expectPunctuation(')');
      return { kind: 'function', position, name, args: [], star: true, distinct: false };
    }

    const distinctToken = this.peek();
    const distinct = this.acceptKeyword('DISTINCT');
    if (distinct && name !== 'count') {
      throw parseError('DISTINCT is only supported in count(DISTINCT …).', distinctToken.position);
    }

    const args: Expression[] = [];
    if (!this.isPunctuation(')')) {
      do args.push(this.parseExpression());
      while (this.acceptPunctuation(','));
    }
    if (!this.isPunctuation(')')) throw this.unexpected([',', ')']);
    this.next();

    const spec = CIOQL_FUNCTIONS[name];
    if (args.length < spec.minArgs || args.length > spec.maxArgs) {
      throw parseError(`${name} ${describeArity(name)}.`, position);
    }

    return { kind: 'function', position, name, args, star: false, distinct };
  }

  private parseCase(): Expression {
    const position = this.next().position;
    this.count(position);

    if (!this.isKeyword('WHEN')) {
      throw parseError(
        'Write CASE WHEN condition THEN value … END; CASE value WHEN … is not supported.',
        this.peek().position
      );
    }

    const branches: Array<{ when: Expression; then: Expression }> = [];
    while (this.acceptKeyword('WHEN')) {
      const when = this.parseExpression();
      this.expectKeyword('THEN');
      branches.push({ when, then: this.parseExpression() });
    }

    const otherwise = this.acceptKeyword('ELSE') ? this.parseExpression() : undefined;
    if (!this.isKeyword('END')) throw this.unexpected(otherwise ? ['END'] : ['WHEN', 'ELSE', 'END']);
    this.next();

    return { kind: 'case', position, branches, ...(otherwise ? { otherwise } : {}) };
  }

  private parseList<T>(parseItem: () => T): T[] {
    const items = [parseItem()];
    while (this.acceptPunctuation(',')) items.push(parseItem());
    return items;
  }

  private count(position: SourcePosition): void {
    this.nodes++;
    if (this.nodes > DATA_QUERY_LIMITS.maxAstNodes) {
      throw this.limitExceeded(
        'astNodes',
        DATA_QUERY_LIMITS.maxAstNodes,
        `The query is too complex: it has more than ${DATA_QUERY_LIMITS.maxAstNodes} parts.`,
        position
      );
    }
  }

  private limitExceeded(
    name: 'joins' | 'inListValues' | 'astNodes',
    value: number,
    reason: string,
    position: SourcePosition
  ): QueryLanguageError {
    return new QueryLanguageError('QUERY_LIMIT_EXCEEDED', reason, { position, limit: { name, value } });
  }

  private peek(): Token {
    return this.peekAt(0);
  }

  private peekAt(ahead: number): Token {
    return this.tokens[Math.min(this.index + ahead, this.tokens.length - 1)]!;
  }

  private next(): Token {
    const token = this.peek();
    if (token.kind !== 'end') this.index++;
    return token;
  }

  private isKeyword(value: string): boolean {
    const token = this.peek();
    return token.kind === 'keyword' && token.value === value;
  }

  private isOperator(value?: string): boolean {
    const token = this.peek();
    return token.kind === 'operator' && (value === undefined || token.value === value);
  }

  private isPunctuation(value: string): boolean {
    const token = this.peek();
    return token.kind === 'punctuation' && token.value === value;
  }

  private acceptKeyword(value: string): boolean {
    if (!this.isKeyword(value)) return false;
    this.next();
    return true;
  }

  private acceptPunctuation(value: string): boolean {
    if (!this.isPunctuation(value)) return false;
    this.next();
    return true;
  }

  private expectKeyword(value: string): Token {
    if (!this.isKeyword(value)) throw this.unexpected([value]);
    return this.next();
  }

  private expectPunctuation(value: string): Token {
    if (!this.isPunctuation(value)) throw this.unexpected([`'${value}'`]);
    return this.next();
  }

  private expectIdentifier(description: string): Token {
    if (this.peek().kind !== 'identifier') throw this.unexpected([description]);
    return this.next();
  }

  private unexpected(expected: string[]): QueryLanguageError {
    const token = this.peek();
    return parseError(`Unexpected ${describe(token)}.`, token.position, expected.map(quoteExpected));
  }
}

function quoteExpected(expected: string): string {
  return expected === ',' || expected === ')' ? `'${expected}'` : expected;
}

function describeArity(name: keyof typeof CIOQL_FUNCTIONS): string {
  const { minArgs, maxArgs } = CIOQL_FUNCTIONS[name];
  if (name === 'count') return 'takes *, one value, or DISTINCT and one value';
  if (minArgs === 0 && maxArgs === 0) return 'takes no arguments';
  if (maxArgs === Number.POSITIVE_INFINITY) return `takes at least ${minArgs} arguments`;
  if (minArgs === maxArgs) return `takes ${minArgs} argument${minArgs === 1 ? '' : 's'}`;
  return `takes ${minArgs} to ${maxArgs} arguments`;
}

/** Parses a CIOQL query into a typed AST, or throws a `QueryLanguageError`. */
export function parseQuery(text: string): Query {
  const tokens = tokenize(text);
  if (tokens.length === 1) throw parseError('The query is empty: write a SELECT.', tokens[0]!.position);

  return new Parser(tokens).parse();
}
