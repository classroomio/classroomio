export type ShuffleCheckOption = { label?: string | null };

const POSITION_REFERENTIAL = [
  /\ball of the (above|below)\b/,
  /\bnone of the (above|below)\b/,
  /\bboth of the (above|below)\b/,
  /\b(all|none|both|any) of these\b/,
  /\bboth\b.*\band\b/,
  /^(answers?\s+)?[a-d]\s+and\s+[a-d]\b/,
  /^[a-d],\s*[a-d]/,
  /^\s*\d+\s*[.)]\s+\S/,
  /alle ovenst(å|a)ende|ingen af ovenst(å|a)ende|begge ovenst(å|a)ende/,
  /alle oben genannten|keines der oben genannten|beide oben genannten|alle oben|keiner der oben/,
  /todas las (anteriores|de arriba)|todos los anteriores|ninguna de las anteriores|ambas (anteriores|de arriba)/,
  /toutes les (r[ée]ponses )?(ci-dessus|pr[ée]c[ée]dentes)|tous les ci-dessus|aucune des (r[ée]ponses )?(ci-dessus|pr[ée]c[ée]dentes)|les deux ci-dessus/,
  /उपरोक्त सभी|ऊपर के सभी|सभी उपरोक्त|उपरोक्त में से कोई नहीं/,
  /tutte le (opzioni |risposte )?(precedenti|superiori)|tutti i precedenti|nessuna delle precedenti|entrambi i precedenti/,
  /上記すべて|上記のすべて|すべて上記|上記いずれでも/,
  /wszystkie powyższe|żadne z powyższych|oba powyższe|żadna z powyższych/,
  /todas as (anteriores|opções anteriores|respostas anteriores|acima)|nenhuma das anteriores|ambas as anteriores/,
  /все вышеперечисленное|все перечисленное выше|ни один из (вышеперечисленных|перечисленных выше)|ни одна из перечисленных выше/,
  /yukarıdakilerin hepsi|yukarıdakilerden hiçbiri|yukarıda belirtilenlerin hepsi/,
  /tất cả các đáp án trên|tất cả ở trên|không có đáp án nào ở trên/
];

/** True when an option's text points at other positions, e.g. "All of the above" or "Both A and B". */
export function isPositionReferentialOption(label: string | null | undefined): boolean {
  const normalized = String(label ?? '')
    .trim()
    .toLowerCase();

  return POSITION_REFERENTIAL.some((pattern) => pattern.test(normalized));
}

function leadingNumber(label: string | null | undefined): number | null {
  const match = String(label ?? '')
    .trim()
    .replace(/^[^\d-]+/, '')
    .match(/^-?\d+(?:\.\d+)?/);

  return match ? Number(match[0]) : null;
}

/** True when every option leads with a number and the numbers run in order, e.g. "0-10, 11-20, 21-30". */
export function isNaturallyOrderedOptionSet(options: readonly ShuffleCheckOption[]): boolean {
  const numbers = options.map((option) => leadingNumber(option.label));
  if (numbers.some((value) => value === null)) return false;

  const values = numbers as number[];
  const ascending = values.every((value, i) => i === 0 || value >= values[i - 1]);
  const descending = values.every((value, i) => i === 0 || value <= values[i - 1]);

  return ascending || descending;
}

/**
 * True when reordering the options cannot change their meaning: at least two options, none position-referential,
 * and not a numerically ordered set.
 */
export function isShuffleSafe(question: { options: readonly ShuffleCheckOption[] }): boolean {
  const { options } = question;
  if (options.length < 2) return false;
  if (options.some((option) => isPositionReferentialOption(option.label))) return false;
  if (isNaturallyOrderedOptionSet(options)) return false;

  return true;
}
