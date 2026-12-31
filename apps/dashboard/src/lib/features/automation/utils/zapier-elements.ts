const ZAPIER_ELEMENTS_BASE_URL = 'https://cdn.zapier.com/packages/partner-sdk/v0/zapier-elements';

/** The Workflow Element's loader and stylesheet on Zapier's CDN. */
export const ZAPIER_ELEMENTS_ASSETS = {
  script: `${ZAPIER_ELEMENTS_BASE_URL}/zapier-elements.esm.js`,
  stylesheet: `${ZAPIER_ELEMENTS_BASE_URL}/zapier-elements.css`
} as const;

const ZAPIER_ELEMENTS_MARKER = 'data-zapier-elements';
const LOAD_ERROR_MESSAGE = 'Failed to load the Zapier Workflow Element';

function waitForZapierElements(doc: Document, script: Element): Promise<void> {
  const customElements = doc.defaultView?.customElements;
  const defined = customElements
    ? customElements.whenDefined('zapier-workflow').then(() => undefined)
    : Promise.resolve();
  const failed = new Promise<void>((_, reject) => {
    script.addEventListener('error', () => reject(new Error(LOAD_ERROR_MESSAGE)), { once: true });
  });

  return Promise.race([defined, failed]);
}

/**
 * Adds the Workflow Element's stylesheet and loader to the document head once, and resolves when the loader has run.
 * A later call, such as after navigating back to the page, reuses the tags already there. A failed load removes the
 * tags so the next call can try again.
 */
export function loadZapierElements(doc: Document): Promise<void> {
  const existingScript = doc.head.querySelector(`script[${ZAPIER_ELEMENTS_MARKER}]`);

  if (existingScript) return waitForZapierElements(doc, existingScript);

  const stylesheet = doc.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = ZAPIER_ELEMENTS_ASSETS.stylesheet;
  stylesheet.setAttribute(ZAPIER_ELEMENTS_MARKER, '');

  const script = doc.createElement('script');
  script.type = 'module';
  script.src = ZAPIER_ELEMENTS_ASSETS.script;
  script.setAttribute(ZAPIER_ELEMENTS_MARKER, '');

  return new Promise((resolve, reject) => {
    script.addEventListener('load', () => resolve(), { once: true });
    script.addEventListener(
      'error',
      () => {
        script.remove();
        stylesheet.remove();
        reject(new Error(LOAD_ERROR_MESSAGE));
      },
      { once: true }
    );

    doc.head.append(stylesheet, script);
  });
}
