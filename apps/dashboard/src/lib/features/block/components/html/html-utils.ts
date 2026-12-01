import FileTextIcon from '@lucide/svelte/icons/file-text';
import Gamepad2Icon from '@lucide/svelte/icons/gamepad-2';
import LayoutDashboardIcon from '@lucide/svelte/icons/layout-dashboard';
import LightbulbIcon from '@lucide/svelte/icons/lightbulb';
import PresentationIcon from '@lucide/svelte/icons/presentation';
import SmartphoneIcon from '@lucide/svelte/icons/smartphone';
import type { HtmlTemplate, HtmlTemplateTone } from '@cio/ui/custom/block';
import { HTML_TEMPLATE_IDS, type THtmlBlockData, type THtmlTemplateId } from '@cio/utils/validation/block';
import { t } from '$lib/utils/functions/translations';

/** One entry for each id of `HTML_TEMPLATE_IDS`, so a template the shared list lacks cannot be offered here. */
const TEMPLATES: Record<THtmlTemplateId, { tone: HtmlTemplateTone; icon: HtmlTemplate['icon'] }> = {
  slides: { tone: 'orange', icon: PresentationIcon },
  dashboard: { tone: 'pink', icon: LayoutDashboardIcon },
  report: { tone: 'red', icon: FileTextIcon },
  explainer: { tone: 'yellow', icon: LightbulbIcon },
  prototype: { tone: 'blue', icon: SmartphoneIcon },
  game: { tone: 'green', icon: Gamepad2Icon }
};

export function getHtmlTemplates(): HtmlTemplate[] {
  return HTML_TEMPLATE_IDS.map((id) => ({
    id,
    ...TEMPLATES[id],
    label: t.get(`course.navItem.lessons.materials.blocks.html.templates.${id}.label`),
    prompt: t.get(`course.navItem.lessons.materials.blocks.html.templates.${id}.prompt`)
  }));
}

/**
 * The signed URL the API adds to an HTML block when it reads the lesson; null before it has one.
 */
export function getHtmlContentUrl(data: THtmlBlockData): string | null {
  const url = (data as THtmlBlockData & { url?: unknown }).url;

  return typeof url === 'string' ? url : null;
}

export function getHtmlDownloadHref(contentUrl: string | null): string | undefined {
  return contentUrl ? `${contentUrl}&download=1` : undefined;
}
