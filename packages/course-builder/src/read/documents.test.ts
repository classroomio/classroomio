import { describe, expect, it } from 'vitest';

import { captionsToMarkdown, isOwnHost, isPdfUrl, pdfToMarkdown } from './documents';

const PARAGRAPH =
  'Switch the meter on and hold the button until the display shows a steady light, then wait for the unit to finish its self check before you connect any cable to the unit. ';

describe('isPdfUrl and isOwnHost', () => {
  it('recognises a PDF by its path and follows files only to the site or its brand domain', () => {
    expect(isPdfUrl('https://acme.com/files/Manual.PDF?download=1')).toBe(true);
    expect(isPdfUrl('https://acme.com/files/manual')).toBe(false);
    expect(isOwnHost('https://cdn.acme.com/m.pdf', 'www.acme.com', 'acme.com')).toBe(true);
    expect(isOwnHost('https://other.com/m.pdf', 'www.acme.com', 'acme.com')).toBe(false);
  });
});

describe('pdfToMarkdown', () => {
  const text = [
    'USER MANUAL',
    '',
    'Page 1 of 3',
    '1 Installation',
    PARAGRAPH.repeat(3)
      .replace(/ (?=\w+ \w+ \w+ \w+ )/g, ' ')
      .trim(),
    'wrapped across lines with a hyphen-',
    'ated word that continues here.',
    '',
    'Troubleshooting',
    '',
    PARAGRAPH.repeat(4),
    '3'
  ].join('\n');

  it('turns extracted text into a titled document with headings and joined paragraphs, dropping page numbers', () => {
    const document = pdfToMarkdown(text, 'https://acme.com/files/meter-manual.pdf');

    expect(document?.title).toBe('USER MANUAL');
    expect(document?.markdown).toContain('# USER MANUAL');
    expect(document?.markdown).toContain('## Installation');
    expect(document?.markdown).toContain('## Troubleshooting');
    expect(document?.markdown).toContain('hyphenated word');
    expect(document?.markdown).not.toMatch(/Page 1 of 3/);
  });

  it('keeps a hyphen that joins parts of a word only, not a numeric range', () => {
    const ranged = pdfToMarkdown(
      `${PARAGRAPH.repeat(8)}\n\nUse versions 10-\n20 for this task.`,
      'https://acme.com/a.pdf'
    );

    expect(ranged?.markdown).toContain('Use versions 10-20 for this task.');
  });

  it('names the document after its file when it has no heading, and gives up on a nearly empty one', () => {
    const plain = pdfToMarkdown(`${PARAGRAPH.repeat(8)}`, 'https://acme.com/files/meter-manual.pdf');

    expect(plain?.title).toBe('meter manual');
    expect(pdfToMarkdown('Short text.', 'https://acme.com/a.pdf')).toBeNull();
  });
});

describe('captionsToMarkdown', () => {
  it('groups punctuated sentences into paragraphs of five', () => {
    const sentences = Array.from({ length: 12 }, (_, index) => `Sentence number ${index}.`).join(' ');

    expect(captionsToMarkdown(sentences).split('\n\n')).toHaveLength(3);
  });

  it('splits an unpunctuated transcript by length', () => {
    const run = Array.from({ length: 200 }, () => 'word').join(' ');

    expect(captionsToMarkdown(run).split('\n\n')).toHaveLength(3);
  });
});
