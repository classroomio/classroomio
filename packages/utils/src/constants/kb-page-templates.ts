import { CLASSROOMIO_TEMPLATES } from './kb-page-templates/classroomio';
import { HELP_CENTER_TEMPLATES } from './kb-page-templates/help-center';
import { PRODUCT_DOCS_TEMPLATES } from './kb-page-templates/product-docs';
import { TEAM_TEMPLATES } from './kb-page-templates/team';
import { TRAINING_TEMPLATES } from './kb-page-templates/training';
import type { KbBuiltInTemplateId } from './kb-page-templates/ids';
import type { KbBuiltInTemplateDefinition, KbTemplatePage } from './kb-page-templates/types';

export { KB_BUILT_IN_TEMPLATE_IDS, KB_WELCOME_TEMPLATE_ID } from './kb-page-templates/ids';
export type { KbBuiltInTemplateId } from './kb-page-templates/ids';

export { KB_TEMPLATE_CATEGORIES } from './kb-page-templates/types';
export type {
  KbTemplateAccordionItem,
  KbTemplateBlock,
  KbTemplateCategory,
  KbTemplatePage
} from './kb-page-templates/types';

export type KbBuiltInTemplate = KbBuiltInTemplateDefinition<KbBuiltInTemplateId>;

export const KB_BUILT_IN_TEMPLATES: KbBuiltInTemplate[] = [
  ...CLASSROOMIO_TEMPLATES,
  ...PRODUCT_DOCS_TEMPLATES,
  ...HELP_CENTER_TEMPLATES,
  ...TEAM_TEMPLATES,
  ...TRAINING_TEMPLATES
];

export function getKbBuiltInTemplateById(templateId: string): KbBuiltInTemplate | undefined {
  return KB_BUILT_IN_TEMPLATES.find((template) => template.id === templateId);
}

/** The Unsplash cover URL kb pages store, for picked covers and template covers alike. */
export function kbPageCoverUrl(photoId: string, width = 2000) {
  const height = Math.round(width / 4);

  return `https://images.unsplash.com/photo-${photoId}?auto=format&fit=crop&w=${width}&h=${height}&q=75`;
}

function escapePreviewText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** A template page's HTML followed by its later blocks, for the picker preview. Accordion items show as closed titles. */
export function kbTemplatePreviewHtml(templatePage: KbTemplatePage): string {
  const blockHtml = (templatePage.blocks ?? []).map((block) => {
    if (block.type === 'note') return block.html;

    return block.items.map((item) => '<p>▸ <strong>' + escapePreviewText(item.title) + '</strong></p>').join('');
  });

  return [templatePage.html, ...blockHtml].join('');
}

/** Every sub-page a template creates, at any depth. */
export function countKbTemplateSubPages(templatePage: KbTemplatePage): number {
  const children = templatePage.children ?? [];

  return children.reduce((total, child) => total + 1 + countKbTemplateSubPages(child), 0);
}
