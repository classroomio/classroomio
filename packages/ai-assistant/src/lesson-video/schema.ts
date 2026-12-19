import { z } from 'zod';

export const LESSON_VIDEO_SCRIPT_VERSION = '1';

export const LESSON_VIDEO_LAYOUTS = [
  'title',
  'bullets',
  'definition',
  'compare',
  'flow',
  'formula',
  'diagram'
] as const;
export const LESSON_VIDEO_ROLES = ['heading', 'body', 'label', 'formula'] as const;
export const LESSON_VIDEO_SHAPES = [
  'underline',
  'box',
  'circle',
  'arrow',
  'bracket',
  'check',
  'cross',
  'strike'
] as const;
export const LESSON_VIDEO_ICONS = [
  'sun',
  'leaf',
  'drop',
  'cloud',
  'hexagon',
  'bubbles',
  'coins',
  'chart',
  'bulb',
  'clock',
  'star',
  'book',
  'person',
  'atom',
  'globe',
  'heart'
] as const;
export const LESSON_VIDEO_DIAGRAM_KINDS = ['io', 'hub', 'cycle'] as const;
export const LESSON_VIDEO_SLOTS = ['center', 'in', 'out', 'node', 'aside'] as const;

export type LessonVideoLayout = (typeof LESSON_VIDEO_LAYOUTS)[number];
export type LessonVideoRole = (typeof LESSON_VIDEO_ROLES)[number];
export type LessonVideoShape = (typeof LESSON_VIDEO_SHAPES)[number];
export type LessonVideoIcon = (typeof LESSON_VIDEO_ICONS)[number];
export type LessonVideoDiagramKind = (typeof LESSON_VIDEO_DIAGRAM_KINDS)[number];
export type LessonVideoSlot = (typeof LESSON_VIDEO_SLOTS)[number];

/** One validated line of the scene script the player consumes. */
export type LessonVideoLine =
  | { t: 'meta'; v: 2; title: string; lang: string }
  | {
      t: 'scene';
      id: string;
      layout: LessonVideoLayout;
      kind?: LessonVideoDiagramKind;
      n?: number;
      in?: number;
      out?: number;
    }
  | { t: 'say'; text: string }
  | {
      t: 'write';
      id: string;
      text: string;
      role?: LessonVideoRole;
      col?: 'a' | 'b';
      slot?: LessonVideoSlot;
      at?: string;
    }
  | {
      t: 'sketch';
      id: string;
      icon: LessonVideoIcon;
      label?: string;
      col?: 'a' | 'b';
      slot?: LessonVideoSlot;
      at?: string;
    }
  | { t: 'draw'; id: string; shape: LessonVideoShape; target: string; label?: string; at?: string }
  | { t: 'highlight'; target: string; at?: string }
  | { t: 'end' };

export interface LessonVideoWordTiming {
  w: string;
  cs: number;
  ce: number;
  t0: number;
  t1: number;
}

export interface LessonVideoClip {
  segmentIndex: number;
  text: string;
  mimeType: string;
  audioBase64: string;
  words: LessonVideoWordTiming[];
  durationMs: number;
}

const atField = z.string().min(1).max(40).nullable();

export const ZLessonVideoWriteAction = z.object({
  op: z.literal('write'),
  id: z.string().min(1).max(24),
  text: z.string().min(1).max(160),
  role: z.enum(LESSON_VIDEO_ROLES).nullable(),
  at: atField
});

export const ZLessonVideoSketchAction = z.object({
  op: z.literal('sketch'),
  id: z.string().min(1).max(24),
  icon: z.enum(LESSON_VIDEO_ICONS),
  label: z.string().min(1).max(60).nullable(),
  at: atField
});

export const ZLessonVideoArrowAction = z.object({
  op: z.literal('arrow'),
  from: z.string().min(1).max(24),
  to: z.string().min(1).max(24),
  label: z.string().max(40).nullable(),
  at: atField
});

export const ZLessonVideoMarkAction = z.object({
  op: z.literal('mark'),
  target: z.string().min(1).max(24),
  shape: z.enum(['box', 'circle', 'underline', 'highlight', 'check', 'cross', 'strike']),
  at: atField
});

export const ZLessonVideoAction = z.discriminatedUnion('op', [
  ZLessonVideoWriteAction,
  ZLessonVideoSketchAction,
  ZLessonVideoArrowAction,
  ZLessonVideoMarkAction
]);

export const ZLessonVideoStep = z.object({
  say: z.string().min(1).max(400),
  actions: z.array(ZLessonVideoAction).max(6)
});

export const ZLessonVideoScene = z.object({
  layout: z.enum(LESSON_VIDEO_LAYOUTS),
  heading: z.string().max(120).nullable(),
  kind: z.enum(LESSON_VIDEO_DIAGRAM_KINDS).nullable(),
  n: z.number().int().min(1).max(6).nullable(),
  steps: z.array(ZLessonVideoStep).min(1).max(8)
});

export const ZLessonVideoPlan = z.object({
  title: z.string().min(1).max(120),
  scenes: z.array(ZLessonVideoScene).min(1).max(8)
});

export type LessonVideoPlan = z.infer<typeof ZLessonVideoPlan>;
export type LessonVideoStep = z.infer<typeof ZLessonVideoStep>;
export type LessonVideoScene = z.infer<typeof ZLessonVideoScene>;
export type LessonVideoAction = z.infer<typeof ZLessonVideoAction>;

const nullableString = { type: ['string', 'null'] };

/**
 * Strict JSON schema for the model's single response document.
 *
 * Strict mode requires `additionalProperties: false` and every property listed in
 * `required`, so optional values are nullable instead of omitted.
 */
export const LESSON_VIDEO_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'scenes'],
  properties: {
    title: { type: 'string', maxLength: 120 },
    scenes: {
      type: 'array',
      minItems: 1,
      maxItems: 8,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['layout', 'heading', 'kind', 'n', 'steps'],
        properties: {
          layout: { type: 'string', enum: [...LESSON_VIDEO_LAYOUTS] },
          heading: nullableString,
          kind: { type: ['string', 'null'], enum: [...LESSON_VIDEO_DIAGRAM_KINDS, null] },
          n: { type: ['integer', 'null'], minimum: 1, maximum: 6 },
          steps: {
            type: 'array',
            minItems: 1,
            maxItems: 8,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['say', 'actions'],
              properties: {
                say: { type: 'string' },
                actions: {
                  type: 'array',
                  maxItems: 6,
                  items: {
                    anyOf: [
                      {
                        type: 'object',
                        additionalProperties: false,
                        required: ['op', 'id', 'text', 'role', 'at'],
                        properties: {
                          op: { const: 'write' },
                          id: { type: 'string' },
                          text: { type: 'string' },
                          role: { type: ['string', 'null'], enum: [...LESSON_VIDEO_ROLES, null] },
                          at: nullableString
                        }
                      },
                      {
                        type: 'object',
                        additionalProperties: false,
                        required: ['op', 'id', 'icon', 'label', 'at'],
                        properties: {
                          op: { const: 'sketch' },
                          id: { type: 'string' },
                          icon: { type: 'string', enum: [...LESSON_VIDEO_ICONS] },
                          label: nullableString,
                          at: nullableString
                        }
                      },
                      {
                        type: 'object',
                        additionalProperties: false,
                        required: ['op', 'from', 'to', 'label', 'at'],
                        properties: {
                          op: { const: 'arrow' },
                          from: { type: 'string' },
                          to: { type: 'string' },
                          label: nullableString,
                          at: nullableString
                        }
                      },
                      {
                        type: 'object',
                        additionalProperties: false,
                        required: ['op', 'target', 'shape', 'at'],
                        properties: {
                          op: { const: 'mark' },
                          target: { type: 'string' },
                          shape: {
                            type: 'string',
                            enum: ['box', 'circle', 'underline', 'highlight', 'check', 'cross', 'strike']
                          },
                          at: nullableString
                        }
                      }
                    ]
                  }
                }
              }
            }
          }
        }
      }
    }
  }
} as const;
