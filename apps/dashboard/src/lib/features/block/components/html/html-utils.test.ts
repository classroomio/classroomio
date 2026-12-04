import { describe, expect, it } from 'vitest';
import { HTML_TEMPLATE_IDS } from '@cio/utils/validation/block';

import en from '$lib/utils/translations/en.json';

describe('HTML page templates', () => {
  it('has a label and a prompt in English for every template id', () => {
    const templates = en.course.navItem.lessons.materials.blocks.html.templates as Record<
      string,
      { label?: string; prompt?: string }
    >;

    for (const id of HTML_TEMPLATE_IDS) {
      expect(templates[id]?.label, id).toBeTruthy();
      expect(templates[id]?.prompt, id).toBeTruthy();
    }
    expect(Object.keys(templates).sort()).toEqual([...HTML_TEMPLATE_IDS].sort());
  });
});
