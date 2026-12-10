import type { SourcePosition } from './errors';

type Node<Kind extends string> = { kind: Kind; position: SourcePosition };

export type ColumnRef = Node<'column'> & { table?: string; name: string };
export type StringLiteral = Node<'string'> & { value: string };
/** The number as written, so no precision is lost before it is bound. */
export type NumberLiteral = Node<'number'> & { value: string };
export type BooleanLiteral = Node<'boolean'> & { value: boolean };
export type NullLiteral = Node<'null'>;
/** `INTERVAL '90 days'`: the string as written. */
export type IntervalLiteral = Node<'interval'> & { value: string };
export type Literal = StringLiteral | NumberLiteral | BooleanLiteral | NullLiteral;

export type ArithmeticOperator = '+' | '-' | '*' | '/';
export type ComparisonOperator = '=' | '!=' | '<' | '<=' | '>' | '>=';
export type LogicalOperator = 'AND' | 'OR';

export type NegateExpression = Node<'negate'> & { operand: Expression };
export type NotExpression = Node<'not'> & { operand: Expression };
export type ArithmeticExpression = Node<'arithmetic'> & {
  operator: ArithmeticOperator;
  left: Expression;
  right: Expression;
};
export type ComparisonExpression = Node<'comparison'> & {
  operator: ComparisonOperator;
  left: Expression;
  right: Expression;
};
export type LogicalExpression = Node<'logical'> & { operator: LogicalOperator; left: Expression; right: Expression };
export type InExpression = Node<'in'> & { operand: Expression; values: Literal[]; negated: boolean };
export type BetweenExpression = Node<'between'> & {
  operand: Expression;
  low: Expression;
  high: Expression;
  negated: boolean;
};
export type IsNullExpression = Node<'isNull'> & { operand: Expression; negated: boolean };
export type LikeExpression = Node<'like'> & {
  operand: Expression;
  pattern: StringLiteral;
  caseInsensitive: boolean;
  negated: boolean;
};
export type CaseExpression = Node<'case'> & {
  branches: Array<{ when: Expression; then: Expression }>;
  otherwise?: Expression;
};
/** A call to an allowlisted function. `count(*)` has `star`; `count(DISTINCT x)` has `distinct`. */
export type FunctionCall = Node<'function'> & { name: string; args: Expression[]; star: boolean; distinct: boolean };
export type ExtractExpression = Node<'extract'> & { field: string; source: Expression };

export type Expression =
  | ColumnRef
  | Literal
  | IntervalLiteral
  | NegateExpression
  | NotExpression
  | ArithmeticExpression
  | ComparisonExpression
  | LogicalExpression
  | InExpression
  | BetweenExpression
  | IsNullExpression
  | LikeExpression
  | CaseExpression
  | FunctionCall
  | ExtractExpression;

export type SelectItem = Node<'selectItem'> & { expression: Expression; alias?: string };
export type SelectList = { star: true; position: SourcePosition } | { star: false; items: SelectItem[] };

export type DatasetRef = Node<'dataset'> & { name: string; alias?: string };
export type JoinType = 'inner' | 'left';
export type Join = Node<'join'> & { type: JoinType; dataset: DatasetRef; on: Expression };

export type OrderDirection = 'asc' | 'desc';
/** GROUP BY and ORDER BY name a column or a select alias. */
export type OrderItem = Node<'orderItem'> & { target: ColumnRef; direction: OrderDirection };

export type Query = Node<'query'> & {
  select: SelectList;
  from: DatasetRef;
  joins: Join[];
  where?: Expression;
  groupBy: ColumnRef[];
  having?: Expression;
  orderBy: OrderItem[];
  limit?: NumberLiteral;
  offset?: NumberLiteral;
  /** How many AST nodes the query has, counted against the node limit. */
  nodeCount: number;
};
