export type Look = 'paper' | 'blocks' | 'points' | 'product' | 'magazine' | 'poster' | 'blueprint';

export interface LookOption {
  key: Look;
  name: string;
  versions: { key: string; name: string }[];
}

export type SceneType = 'screen' | 'steps' | 'compare' | 'timeline' | 'list' | 'table';

/** One spoken line of a clip, in seconds. Each word is its start time and its text. */
export interface NarrationLine {
  start: number;
  end: number;
  words: [number, string][];
}

/** A drawn clip and its still. A clip without a still shows its last frame until it plays. Narration is set when the clip has a voice. */
export interface Board {
  video: string;
  still?: string;
  label: string;
  narration?: NarrationLine[];
}

export interface EditRequest {
  key: string;
  ask: string;
  board: Board;
  note: string;
  lines: { before: string; after: string }[];
}
