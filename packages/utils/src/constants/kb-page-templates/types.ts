export const KB_TEMPLATE_CATEGORIES = ['classroomio', 'product_docs', 'help_center', 'team', 'training'] as const;

export type KbTemplateCategory = (typeof KB_TEMPLATE_CATEGORIES)[number];

/** One page a built-in template writes: a single note of rich HTML, and the sub-pages nested under it. */
export type KbTemplatePage = {
  title: string;
  icon: string;
  html: string;
  children?: KbTemplatePage[];
};

export type KbBuiltInTemplateDefinition<Id extends string = string> = KbTemplatePage & {
  id: Id;
  category: KbTemplateCategory;
  description: string;
  /** Unsplash photo id used for the page cover and the picker thumbnail. */
  coverPhotoId: string;
};
