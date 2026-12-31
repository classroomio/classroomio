// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { loadZapierElements, ZAPIER_ELEMENTS_ASSETS } from './zapier-elements';

function zapierTags() {
  return {
    stylesheets: document.head.querySelectorAll('link[data-zapier-elements]'),
    scripts: document.head.querySelectorAll<HTMLScriptElement>('script[data-zapier-elements]')
  };
}

afterEach(() => {
  document.head.innerHTML = '';
});

describe('loadZapierElements', () => {
  it('adds the stylesheet and module loader to the head and resolves once the loader has run', async () => {
    const loaded = loadZapierElements(document);
    const { stylesheets, scripts } = zapierTags();

    expect(stylesheets).toHaveLength(1);
    expect(stylesheets[0].getAttribute('href')).toBe(ZAPIER_ELEMENTS_ASSETS.stylesheet);
    expect(scripts).toHaveLength(1);
    expect(scripts[0].type).toBe('module');
    expect(scripts[0].getAttribute('src')).toBe(ZAPIER_ELEMENTS_ASSETS.script);

    scripts[0].dispatchEvent(new Event('load'));

    await expect(loaded).resolves.toBeUndefined();
  });

  it('reuses the tags already in the head', () => {
    void loadZapierElements(document);
    void loadZapierElements(document);

    const { stylesheets, scripts } = zapierTags();

    expect(stylesheets).toHaveLength(1);
    expect(scripts).toHaveLength(1);
  });

  it('removes the tags and rejects when the loader fails, so the next call can retry', async () => {
    const loaded = loadZapierElements(document);
    zapierTags().scripts[0].dispatchEvent(new Event('error'));

    await expect(loaded).rejects.toThrow('Failed to load the Zapier Workflow Element');
    expect(zapierTags().scripts).toHaveLength(0);
    expect(zapierTags().stylesheets).toHaveLength(0);

    void loadZapierElements(document);

    expect(zapierTags().scripts).toHaveLength(1);
  });

  it('rejects a second caller too when the shared load fails', async () => {
    const first = loadZapierElements(document);
    const second = loadZapierElements(document);

    zapierTags().scripts[0].dispatchEvent(new Event('error'));

    await expect(first).rejects.toThrow('Failed to load the Zapier Workflow Element');
    await expect(second).rejects.toThrow('Failed to load the Zapier Workflow Element');
  });
});
