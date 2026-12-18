import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { DEFAULT_SESSION_DURATION_MINUTES } from '@cio/utils/functions/live-session';

/** The default these docs state in words; change it together with every phrase below. */
const DOCUMENTED_DEFAULT_MINUTES = 60;

const DOCS_STATING_THE_DEFAULT = [
  { file: '../../../help/content/help/create-and-deliver/live-class.mdx', phrase: '(one hour by default)' },
  { file: '../../../help/content/help/student-guides/join-a-live-class.mdx', phrase: '(one hour unless they' },
  { file: '../../../docs/content/docs/developers/webhooks.mdx', phrase: '60 (one hour) when none is set' }
];

function readDoc(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');
}

describe('default live session length in the docs', () => {
  it('matches the length the code uses', () => {
    const files = DOCS_STATING_THE_DEFAULT.map((doc) => doc.file).join(', ');

    expect(
      DEFAULT_SESSION_DURATION_MINUTES,
      `DEFAULT_SESSION_DURATION_MINUTES changed: update the default in ${files}, the lesson.session.scheduled example, and DOCUMENTED_DEFAULT_MINUTES`
    ).toBe(DOCUMENTED_DEFAULT_MINUTES);
  });

  it.each(DOCS_STATING_THE_DEFAULT)('$file states the default', ({ file, phrase }) => {
    expect(readDoc(file)).toContain(phrase);
  });
});
