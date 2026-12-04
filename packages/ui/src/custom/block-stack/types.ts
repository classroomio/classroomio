export type BlockStackTone = 'muted' | 'primary' | 'solid' | 'sand' | 'tint' | 'soft' | 'blue' | 'ink' | 'empty';
export type BlockStackWidth = 'sm' | 'md' | 'lg' | 'full';
export type BlockStackVariant = 'list' | 'notch';
export type BlockStackAnimation = 'drop' | 'settle';
export type BlockStackSize = 'md' | 'lg';

export interface BlockStackBlock {
  id?: string;
  /** What the block stands for; set as `data-block` and shown when `kindLabel` is missing. */
  kind: string;
  /** The visible, translated name of `kind`. */
  kindLabel?: string;
  label: string;
  /** A short, translated state shown beside the kind, such as "Writing" or "Ready". */
  status?: string;
  tone?: BlockStackTone;
  /** A named width, or a width in pixels (the `notch` variant caps it at the stack width). */
  width?: BlockStackWidth | number;
  /** Renders the label as a placeholder bar instead of text, for a block whose content is not known yet. */
  placeholder?: boolean;
}
