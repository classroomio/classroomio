/** The functions CIOQL allows, and how many arguments each takes. Any other name is a parse error. */
export const CIOQL_FUNCTIONS = {
  count: { aggregate: true, minArgs: 1, maxArgs: 1 },
  sum: { aggregate: true, minArgs: 1, maxArgs: 1 },
  avg: { aggregate: true, minArgs: 1, maxArgs: 1 },
  min: { aggregate: true, minArgs: 1, maxArgs: 1 },
  max: { aggregate: true, minArgs: 1, maxArgs: 1 },
  date_trunc: { aggregate: false, minArgs: 2, maxArgs: 2 },
  now: { aggregate: false, minArgs: 0, maxArgs: 0 },
  coalesce: { aggregate: false, minArgs: 2, maxArgs: Number.POSITIVE_INFINITY },
  lower: { aggregate: false, minArgs: 1, maxArgs: 1 },
  upper: { aggregate: false, minArgs: 1, maxArgs: 1 },
  round: { aggregate: false, minArgs: 1, maxArgs: 2 },
  extract: { aggregate: false, minArgs: 1, maxArgs: 1 }
} as const;

export type CioqlFunctionName = keyof typeof CIOQL_FUNCTIONS;

export function isCioqlFunction(name: string): name is CioqlFunctionName {
  return Object.prototype.hasOwnProperty.call(CIOQL_FUNCTIONS, name);
}

export function isAggregateFunction(name: string): boolean {
  return isCioqlFunction(name) && CIOQL_FUNCTIONS[name].aggregate;
}

/** Units for `date_trunc('<unit>', …)`. */
export const DATE_TRUNC_UNITS = ['minute', 'hour', 'day', 'week', 'month', 'quarter', 'year'] as const;

/** Fields for `extract(<field> FROM …)`. */
export const EXTRACT_FIELDS = [
  'year',
  'quarter',
  'month',
  'week',
  'day',
  'dow',
  'isodow',
  'doy',
  'hour',
  'minute',
  'second',
  'epoch'
] as const;

/** Units for `INTERVAL '<n> <unit>'`, singular or plural. */
export const INTERVAL_UNITS = ['second', 'minute', 'hour', 'day', 'week', 'month', 'year'] as const;

/** The most decimal places `round(x, places)` takes. */
export const MAX_ROUND_PLACES = 10;
