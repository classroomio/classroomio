export const KB_TEMPLATE_CATEGORIES = ['classroomio', 'product_docs', 'help_center', 'team', 'training'] as const;

export type KbTemplateCategory = (typeof KB_TEMPLATE_CATEGORIES)[number];

export type KbTemplateAccordionItem = { title: string; body: string };

/** A block a template page adds after its first note. */
export type KbTemplateBlock = { type: 'note'; html: string } | { type: 'accordion'; items: KbTemplateAccordionItem[] };

/** One page a built-in template writes: a note of rich HTML, any further blocks, and the sub-pages nested under it. */
export type KbTemplatePage = {
  title: string;
  icon: string;
  html: string;
  blocks?: KbTemplateBlock[];
  children?: KbTemplatePage[];
};

export type KbBuiltInTemplateDefinition<Id extends string = string> = KbTemplatePage & {
  id: Id;
  category: KbTemplateCategory;
  description: string;
  /** Unsplash photo id used for the page cover and the picker thumbnail. */
  coverPhotoId: string;
};
