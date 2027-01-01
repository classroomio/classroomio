import type { DataQueryScope } from '@cio/utils/constants/data-query';
import { canReadColumn, joinKeysBetween, type DataQueryColumn, type DataQueryDataset } from '@cio/utils/query-language';

/** A seeded mulberry32 generator, so a failing generated query can be found again. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Values the generator writes into queries, as plain JavaScript values; it quotes them itself. */
export type GeneratorValues = {
  uuid: readonly string[];
  text: readonly string[];
  number: readonly number[];
  timestamp: readonly string[];
};

export type GenerateOptions = {
  catalog: readonly DataQueryDataset[];
  scopes: readonly DataQueryScope[];
  values: GeneratorValues;
  /** The dataset in FROM; any dataset when left out. */
  from?: string;
  /** The chance of each join, up to two. */
  joinChance?: number;
  /** The chance of SELECT * instead of expressions or aggregates. */
  starChance?: number;
};

type Source = { alias: string; dataset: DataQueryDataset };
type Column = { source: Source; column: DataQueryColumn };

/** A CIOQL string literal: quotes doubled. */
export const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;

/** Generates valid CIOQL over a catalog: joins on join keys, typed predicates, expressions, grouping and ordering. */
export function createQueryGenerator(seed: number) {
  const next = seededRandom(seed);
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!;
  const chance = (probability: number) => next() < probability;

  /** A literal of the type; `plain` leaves out expressions such as now() - INTERVAL, which IN does not take. */
  function literal(type: DataQueryColumn['type'], values: GeneratorValues, plain = false): string {
    switch (type) {
      case 'uuid':
        return quote(pick(values.uuid));
      case 'text':
        return quote(pick(values.text));
      case 'integer':
      case 'numeric':
        return String(pick(values.number));
      case 'boolean':
        return pick(['TRUE', 'FALSE']);
      case 'timestamp':
        return !plain && chance(0.2) ? `now() - INTERVAL '${int(1, 400)} days'` : quote(pick(values.timestamp));
    }
  }

  function likePattern(values: GeneratorValues): string {
    const characters = Array.from(pick(values.text).replace(/%/g, '') || 'a');
    const middle = characters.slice(0, int(1, Math.min(6, characters.length))).join('');
    return quote(chance(0.5) ? `${middle}%` : `%${middle}%`);
  }

  function predicate(columns: Column[], values: GeneratorValues, depth: number): string {
    const roll = next();
    if (depth > 0 && roll < 0.1) return `NOT (${predicate(columns, values, depth - 1)})`;
    if (depth > 0 && roll < 0.3) {
      return `(${predicate(columns, values, depth - 1)} ${pick(['AND', 'OR'])} ${predicate(columns, values, depth - 1)})`;
    }

    const { source, column } = pick(columns);
    const ref = `${source.alias}.${column.name}`;
    const value = () => literal(column.type, values);
    const plainValue = () => literal(column.type, values, true);
    const kind = next();

    if (kind < 0.15) return `${ref} IS ${pick(['', 'NOT '])}NULL`;
    if (column.type === 'boolean') return `${ref} = ${value()}`;
    if (column.type === 'uuid') {
      return kind < 0.6
        ? `${ref} ${pick(['=', '!=', '<>'])} ${value()}`
        : `${ref} ${pick(['', 'NOT '])}IN (${plainValue()}, ${plainValue()})`;
    }
    if (column.type === 'text' && kind < 0.4) {
      return `${ref} ${pick(['', 'NOT '])}${pick(['LIKE', 'ILIKE'])} ${likePattern(values)}`;
    }
    if (column.type !== 'text' && kind < 0.35) return `${ref} ${pick(['', 'NOT '])}BETWEEN ${value()} AND ${value()}`;
    if (kind < 0.5) return `${ref} IN (${plainValue()}, ${plainValue()}, ${plainValue()})`;

    return `${ref} ${pick(['=', '!=', '<>', '<', '<=', '>', '>='])} ${value()}`;
  }

  /** A non-aggregate expression built on one column, named so output names never clash. */
  function expression({ source, column }: Column, values: GeneratorValues): string {
    const ref = `${source.alias}.${column.name}`;

    switch (column.type) {
      case 'text':
        return pick([ref, `lower(${ref})`, `upper(${ref})`, `coalesce(${ref}, 'none')`]);
      case 'integer':
      case 'numeric':
        return pick([ref, `${ref} + 1`, `${ref} * 2 - 3`, `round(${ref} / 3, 2)`, `-${ref}`, `coalesce(${ref}, 0)`]);
      case 'timestamp':
        return pick([
          ref,
          `date_trunc('month', ${ref})`,
          `extract(year FROM ${ref})`,
          `${ref} + INTERVAL '1 day'`,
          `now() - ${ref}`
        ]);
      case 'boolean':
        return pick([ref, `CASE WHEN ${ref} THEN 1 ELSE 0 END`]);
      case 'uuid':
        return ref;
    }
  }

  function aggregate({ source, column }: Column): string {
    const ref = `${source.alias}.${column.name}`;

    switch (column.type) {
      case 'integer':
      case 'numeric':
        return pick([`sum(${ref})`, `avg(${ref})`, `min(${ref})`, `max(${ref})`, `count(${ref})`]);
      case 'text':
      case 'timestamp':
        return pick([`min(${ref})`, `max(${ref})`, `count(${ref})`]);
      case 'uuid':
        return pick([`count(DISTINCT ${ref})`, `count(${ref})`]);
      case 'boolean':
        return `sum(CASE WHEN ${ref} THEN 1 ELSE 0 END)`;
    }
  }

  return {
    pick,
    chance,
    int,

    generate(options: GenerateOptions): string {
      const { catalog, scopes, values } = options;
      const first = options.from ? catalog.find((dataset) => dataset.name === options.from)! : pick(catalog);
      const sources: Source[] = [{ alias: 'a0', dataset: first }];
      const joins: string[] = [];

      for (let index = 1; index <= 2 && chance(options.joinChance ?? 0.4); index += 1) {
        const links = catalog.flatMap((dataset) =>
          sources.flatMap((earlier) =>
            joinKeysBetween(earlier.dataset, dataset).map((key) => ({ dataset, earlier, key }))
          )
        );
        if (links.length === 0) break;

        const { dataset, earlier, key } = pick(links);
        const source = { alias: `a${index}`, dataset };
        sources.push(source);
        joins.push(
          ` ${pick(['JOIN', 'INNER JOIN', 'LEFT JOIN', 'LEFT OUTER JOIN'])} ${dataset.name} ${source.alias} ON ${source.alias}.${key} = ${earlier.alias}.${key}`
        );
      }

      const columns: Column[] = sources.flatMap((source) =>
        source.dataset.columns.filter((column) => canReadColumn(column, scopes)).map((column) => ({ source, column }))
      );
      const where = chance(0.8) ? ` WHERE ${predicate(columns, values, 3)}` : '';
      const from = ` FROM ${first.name} a0${joins.join('')}`;
      const limit = chance(0.6) ? ` LIMIT ${int(1, 1000)}` : '';
      const offset = chance(0.2) ? ` OFFSET ${int(0, 50)}` : '';

      const star = chance(options.starChance ?? 0.1);

      if (!star && chance(0.3)) {
        const grouped = Array.from({ length: int(1, 2) }, () => pick(columns));
        const aggregates = Array.from({ length: int(1, 3) }, () => aggregate(pick(columns)));
        const items = [
          ...grouped.map((column, index) => `${column.source.alias}.${column.column.name} AS g${index}`),
          'count(*) AS total',
          ...aggregates.map((text, index) => `${text} AS m${index}`)
        ];
        const having = chance(0.3) ? ' HAVING count(*) > 0' : '';
        const order = chance(0.6) ? ` ORDER BY ${pick(['total', 'g0', 'm0'])} ${pick(['ASC', 'DESC'])}` : '';

        return `SELECT ${items.join(', ')}${from}${where} GROUP BY ${grouped.map((_, index) => `g${index}`).join(', ')}${having}${order}${limit}${offset}`;
      }

      const select = star
        ? '*'
        : Array.from({ length: int(1, 4) }, (_, index) => `${expression(pick(columns), values)} AS x${index}`).join(
            ', '
          );
      const ordered = pick(columns);
      const order = chance(0.5)
        ? ` ORDER BY ${ordered.source.alias}.${ordered.column.name} ${pick(['ASC', 'DESC'])}`
        : '';

      return `SELECT ${select}${from}${where}${order}${limit}${offset}${chance(0.1) ? ';' : ''}`;
    }
  };
}
