export type ParsedSseFrame = { event: string; data: unknown };

/**
 * Splits a growing SSE buffer into complete frames. Vendors differ on line endings, so
 * both `\n\n` and `\r\n\r\n` end a frame; an incomplete tail is returned untouched and
 * prepended to the next chunk.
 */
export function splitSseFrames(buffer: string): { frames: string[]; rest: string } {
  const frames: string[] = [];
  const separator = /\r?\n\r?\n/g;
  let frameStart = 0;
  let match = separator.exec(buffer);

  while (match) {
    frames.push(buffer.slice(frameStart, match.index));
    frameStart = match.index + match[0].length;
    match = separator.exec(buffer);
  }

  return { frames, rest: buffer.slice(frameStart) };
}

export function parseSseFrame(frame: string): ParsedSseFrame | null {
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

  const raw = dataLines.join('\n');

  try {
    return { event, data: JSON.parse(raw) };
  } catch {
    return { event, data: { raw } };
  }
}

export function toSseFrame(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}
