import type { LessonVideoEvent, LessonVideoEventName } from './types';

const KNOWN_EVENTS: LessonVideoEventName[] = ['op', 'clip', 'done', 'error'];

/** Both line endings appear in the wild, and frames can split across chunks. */
export function createLessonVideoSseParser(onEvent: (event: LessonVideoEvent) => void) {
  let buffer = '';

  return {
    push(chunk: string) {
      buffer += chunk;

      let separator = /\r?\n\r?\n/.exec(buffer);

      while (separator) {
        const frame = buffer.slice(0, separator.index);
        buffer = buffer.slice(separator.index + separator[0].length);

        const parsed = parseFrame(frame);
        if (parsed) onEvent(parsed);

        separator = /\r?\n\r?\n/.exec(buffer);
      }
    }
  };
}

function parseFrame(frame: string): LessonVideoEvent | null {
  let event = 'message';
  const dataLines: string[] = [];

  for (const line of frame.split(/\r?\n/)) {
    if (!line || line.startsWith(':')) continue;

    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    const rawValue = colon === -1 ? '' : line.slice(colon + 1);
    const value = rawValue.startsWith(' ') ? rawValue.slice(1) : rawValue;

    if (field === 'event') event = value;
    if (field === 'data') dataLines.push(value);
  }

  if (dataLines.length === 0) return null;
  if (!KNOWN_EVENTS.includes(event as LessonVideoEventName)) return null;

  try {
    return { event: event as LessonVideoEventName, data: JSON.parse(dataLines.join('\n')) as Record<string, unknown> };
  } catch {
    return null;
  }
}
