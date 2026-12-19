import {
  LESSON_VIDEO_LAYOUTS,
  ZLessonVideoStep,
  type LessonVideoDiagramKind,
  type LessonVideoLayout,
  type LessonVideoLine,
  type LessonVideoStep
} from './schema';

export interface LessonVideoSceneMeta {
  layout: LessonVideoLayout;
  heading: string | null;
  kind: LessonVideoDiagramKind | null;
  n: number | null;
  in: number | null;
  out: number | null;
}

const DEFAULT_SCENE: LessonVideoSceneMeta = {
  layout: 'bullets',
  heading: null,
  kind: null,
  n: null,
  in: null,
  out: null
};

function readJsonString(prefix: string, key: string, last = true): string | null {
  const pattern = new RegExp(`"${key}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")`, 'g');
  const matches = [...prefix.matchAll(pattern)];
  const match = last ? matches[matches.length - 1] : matches[0];
  if (!match) return null;

  try {
    const parsed: unknown = JSON.parse(match[1]);

    return typeof parsed === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

function readJsonNumber(prefix: string, key: string): number | null {
  const pattern = new RegExp(`"${key}"\\s*:\\s*(\\d+)`, 'g');
  const matches = [...prefix.matchAll(pattern)];
  const match = matches[matches.length - 1];
  if (!match) return null;

  const value = Number(match[1]);

  return Number.isFinite(value) ? value : null;
}

/** Scene objects each open with their required `layout` key, so counting those keys counts scenes. */
function countScenesBefore(buffer: string, position: number): number {
  return (buffer.slice(0, position).match(/"layout"\s*:/g) ?? []).length;
}

/** Reads the scene an object belongs to from the raw JSON already streamed before it. */
export function readSceneMetaBefore(buffer: string, position: number): LessonVideoSceneMeta {
  const prefix = buffer.slice(0, position);
  const layoutMatches = [...prefix.matchAll(/"layout"\s*:\s*"([a-z]+)"/g)];
  const layoutMatch = layoutMatches[layoutMatches.length - 1];
  const layout = LESSON_VIDEO_LAYOUTS.find((candidate) => candidate === layoutMatch?.[1]) ?? DEFAULT_SCENE.layout;
  const kindValue = readJsonString(prefix, 'kind');
  const kind = kindValue === 'io' || kindValue === 'hub' || kindValue === 'cycle' ? kindValue : null;

  return {
    layout,
    heading: readJsonString(prefix, 'heading'),
    kind,
    n: readJsonNumber(prefix, 'n'),
    in: readJsonNumber(prefix, 'in'),
    out: readJsonNumber(prefix, 'out')
  };
}

export interface LessonVideoStreamParserHandlers {
  onTitle?(title: string): void;
  onStep(step: LessonVideoStep, scene: LessonVideoSceneMeta, sceneOrdinal: number): void;
}

/**
 * Splits the model's streamed JSON document into closed step objects.
 *
 * The document is a single JSON object in which `scenes[i].steps[j]` is a complete
 * drawing step. Braces are balanced rather than split on newlines, because models
 * emit no newlines between objects, and each closed step is validated on its own so
 * one bad step cannot stall narration for the rest of the script.
 */
export class LessonVideoStreamParser {
  private buffer = '';
  private openBraces: number[] = [];
  private inString = false;
  private escaped = false;
  private titleRead = false;
  private sceneOrdinal = 0;
  private sceneCountBeforeTrim = 0;

  constructor(private readonly handlers: LessonVideoStreamParserHandlers) {}

  push(chunk: string): void {
    for (const char of chunk) {
      this.buffer += char;

      if (this.escaped) {
        this.escaped = false;
        continue;
      }

      if (char === '\\' && this.inString) {
        this.escaped = true;
        continue;
      }

      if (char === '"') {
        this.inString = !this.inString;
        continue;
      }

      if (this.inString) continue;

      if (char === '{') {
        this.openBraces.push(this.buffer.length - 1);
        continue;
      }

      if (char === '}') {
        const start = this.openBraces.pop();
        if (start === undefined) continue;

        this.handleClosedObject(start, this.buffer.length - 1);
      }
    }

    this.readTitle();
    this.trimBuffer();
  }

  get scenesSeen(): number {
    return this.sceneOrdinal;
  }

  private handleClosedObject(start: number, end: number): void {
    const raw = this.buffer.slice(start, end + 1);
    let parsed: unknown;

    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    if (!('say' in parsed)) return;

    const result = ZLessonVideoStep.safeParse(parsed);
    if (!result.success) return;

    const scene = readSceneMetaBefore(this.buffer, start);
    this.sceneOrdinal = this.sceneCountBeforeTrim + countScenesBefore(this.buffer, start);
    this.handlers.onStep(result.data, scene, this.sceneOrdinal);
  }

  private readTitle(): void {
    if (this.titleRead || !this.handlers.onTitle) return;

    const title = readJsonString(this.buffer, 'title', false);
    if (!title) return;

    this.titleRead = true;
    this.handlers.onTitle(title);
  }

  /** Keeps the buffer small while leaving the open scene's header readable. */
  private trimBuffer(): void {
    const keepFrom = Math.max(0, this.buffer.length - 24_000);

    if (keepFrom <= 0) return;

    const sceneHeaderStart = this.buffer.lastIndexOf('"layout"', keepFrom);
    const cut = sceneHeaderStart > 0 ? sceneHeaderStart : keepFrom;

    const droppedScenes = countScenesBefore(this.buffer, cut);
    this.sceneCountBeforeTrim += droppedScenes;
    this.buffer = this.buffer.slice(cut);
    this.openBraces = this.openBraces.map((index) => index - cut).filter((index) => index >= 0);
  }
}

function anchorInSay(say: string, anchor: string | null): string | undefined {
  if (!anchor) return undefined;

  const normalizedAnchor = anchor.trim().toLowerCase();
  if (!normalizedAnchor) return undefined;

  const words = say.toLowerCase().match(/[a-z0-9$%'’.]+/g) ?? [];
  const resolved = words.some((word) =>
    normalizedAnchor.length <= 2
      ? word.replace(/[^a-z0-9$%]/g, '') === normalizedAnchor
      : word.startsWith(normalizedAnchor)
  );

  return resolved ? anchor.trim() : undefined;
}

export class LessonVideoLineBuilder {
  private readonly lines: LessonVideoLine[] = [];
  private readonly sceneIds = new Set<string>();
  private sceneCount = 0;
  private sceneOrdinal = -1;
  private stepCount = 0;

  constructor(
    private readonly title: string,
    private readonly language: string
  ) {
    this.lines.push({ t: 'meta', v: 2, title, lang: language });
  }

  get script(): LessonVideoLine[] {
    return this.lines;
  }

  addStep(step: LessonVideoStep, scene: LessonVideoSceneMeta, sceneOrdinal = this.sceneCount): void {
    if (this.sceneCount === 0 || sceneOrdinal !== this.sceneOrdinal) {
      this.beginScene(scene, sceneOrdinal);
    }

    this.stepCount += 1;
    this.lines.push({ t: 'say', text: step.say.replace(/[*_#•]/g, '').trim() });

    const ordered = [...step.actions].sort((left, right) => Number(left.op !== 'write') - Number(right.op !== 'write'));

    for (const action of ordered) {
      if (action.op === 'write' || action.op === 'sketch') this.sceneIds.add(action.id);
    }

    for (const action of ordered) {
      const at = anchorInSay(step.say, action.at);

      if (action.op === 'write') {
        this.lines.push({
          t: 'write',
          id: action.id,
          text: action.text,
          ...(action.role ? { role: action.role } : {}),
          ...(at ? { at } : {})
        });
      } else if (action.op === 'sketch') {
        this.lines.push({
          t: 'sketch',
          id: action.id,
          icon: action.icon,
          ...(action.label ? { label: action.label } : {}),
          ...(at ? { at } : {})
        });
      } else if (action.op === 'arrow') {
        if (!this.hasId(action.from) || !this.hasId(action.to)) continue;

        this.lines.push({
          t: 'draw',
          id: `arrow-${action.from}-${action.to}-${this.stepCount}`,
          shape: 'arrow',
          target: action.from,
          ...(action.label ? { label: action.label } : {}),
          ...(at ? { at } : {})
        });
      } else {
        if (!this.hasId(action.target)) continue;

        if (action.shape === 'highlight') {
          this.lines.push({ t: 'highlight', target: action.target, ...(at ? { at } : {}) });
        } else {
          this.lines.push({
            t: 'draw',
            id: `mark-${action.target}-${this.stepCount}`,
            shape: action.shape,
            target: action.target,
            ...(at ? { at } : {})
          });
        }
      }
    }
  }

  finish(): LessonVideoLine[] {
    this.lines.push({ t: 'end' });

    return this.lines;
  }

  private hasId(id: string): boolean {
    return this.sceneIds.has(id);
  }

  private beginScene(scene: LessonVideoSceneMeta, sceneOrdinal: number): void {
    this.sceneCount += 1;
    this.sceneOrdinal = sceneOrdinal;
    this.sceneIds.clear();

    this.lines.push({
      t: 'scene',
      id: `s${this.sceneCount}`,
      layout: scene.layout,
      kind: scene.kind ?? undefined,
      n: scene.n ?? undefined,
      in: scene.layout === 'diagram' && scene.kind === 'io' ? (scene.in ?? undefined) : undefined,
      out: scene.layout === 'diagram' && scene.kind === 'io' ? (scene.out ?? undefined) : undefined
    });

    if (scene.heading) {
      this.lines.push({ t: 'write', id: `s${this.sceneCount}-heading`, text: scene.heading, role: 'heading' });
    }
  }
}
