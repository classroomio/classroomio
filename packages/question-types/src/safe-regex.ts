const MAX_REGEX_LENGTH = 256;

function readQuantifierEnd(pattern: string, start: number): number {
  const ch = pattern[start];
  if (ch === '*' || ch === '+' || ch === '?') {
    return pattern[start + 1] === '?' ? start + 2 : start + 1;
  }

  if (ch !== '{') return -1;

  const closeIndex = pattern.indexOf('}', start + 1);
  if (closeIndex === -1) return -1;

  const body = pattern.slice(start + 1, closeIndex);
  if (!/^\d+(?:,\d*)?$/.test(body)) return -1;

  return pattern[closeIndex + 1] === '?' ? closeIndex + 2 : closeIndex + 1;
}

/** Rejects syntactically invalid, overly long, backreferencing, or nested-quantifier regex patterns. */
export function isSafeRegexPattern(pattern: string): boolean {
  if (typeof pattern !== 'string' || pattern.length === 0 || pattern.length > MAX_REGEX_LENGTH) {
    return false;
  }

  let inCharClass = false;
  const groupHasQuantifierStack: boolean[] = [];

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];

    if (ch === '\\') {
      const next = pattern[i + 1];
      if (!next) return false;
      if (next >= '1' && next <= '9' && !inCharClass) return false;
      i += 1;
      continue;
    }

    if (ch === '[' && !inCharClass) {
      inCharClass = true;
      continue;
    }

    if (ch === ']' && inCharClass) {
      inCharClass = false;
      continue;
    }

    if (inCharClass) continue;

    if (ch === '(') {
      if (pattern[i + 1] === '?' && (pattern[i + 2] === '=' || pattern[i + 2] === '!' || pattern[i + 2] === '<')) {
        return false;
      }

      groupHasQuantifierStack.push(false);
      continue;
    }

    if (ch === ')') {
      const groupHadQuantifier = groupHasQuantifierStack.pop() ?? false;
      const quantEnd = readQuantifierEnd(pattern, i + 1);
      if (quantEnd !== -1) {
        if (groupHadQuantifier) return false;

        if (groupHasQuantifierStack.length > 0) {
          groupHasQuantifierStack[groupHasQuantifierStack.length - 1] = true;
        }
        i = quantEnd - 1;
      } else if (groupHadQuantifier && groupHasQuantifierStack.length > 0) {
        groupHasQuantifierStack[groupHasQuantifierStack.length - 1] = true;
      }

      continue;
    }

    const quantEnd = readQuantifierEnd(pattern, i);
    if (quantEnd !== -1) {
      if (groupHasQuantifierStack.length > 0) {
        groupHasQuantifierStack[groupHasQuantifierStack.length - 1] = true;
      }
      i = quantEnd - 1;
    }
  }

  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}
