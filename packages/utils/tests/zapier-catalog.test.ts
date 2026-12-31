import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { ZAPIER_TEMPLATE_IDS, getZapierTemplateUrl } from '../src/constants/zapier';

const workList = readFileSync(new URL('../../../prd/zapier/zap-templates.md', import.meta.url), 'utf8');

describe('Zapier templates', () => {
  it('lists unique numeric template ids', () => {
    const ids = Object.values(ZAPIER_TEMPLATE_IDS);

    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^\d+$/);
  });

  it('matches the template links recorded in the work list', () => {
    for (const [recipeId, templateId] of Object.entries(ZAPIER_TEMPLATE_IDS)) {
      const row = workList.split('\n').find((line) => line.includes(`| \`${recipeId}\` |`));

      expect(row, recipeId).toBeDefined();
      expect(row).toContain(getZapierTemplateUrl(templateId));
    }
  });

  it('has an id for every template in the work list', () => {
    const recipeIds = [...workList.matchAll(/^\| [^|]+ \| `(\w+)` \|/gm)].map((match) => match[1]);

    expect(recipeIds.sort()).toEqual(Object.keys(ZAPIER_TEMPLATE_IDS).sort());
  });

  it('builds the template editor URL', () => {
    expect(getZapierTemplateUrl('255739375')).toBe('https://zapier.com/webintent/create-zap?template=255739375');
  });
});
