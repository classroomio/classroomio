import { describe, expect, it } from 'vitest';

import { missingTaskRows, sourceFileName } from './worker-tasks.mjs';

const task = (domain, url) => ({ domain, source: { url } });

describe('missingTaskRows', () => {
  it('records an error for each assigned task with no row, keeping completed ones out', () => {
    const tasks = [task('a.com', 'https://help.a.com/'), task('a.com', 'https://docs.a.com/')];
    const rows = [{ domain: 'a.com', url: 'https://help.a.com/', outcome: 'complete' }];

    expect(missingTaskRows(tasks, rows, 'worker exited')).toEqual([
      { domain: 'a.com', url: 'https://docs.a.com/', error: 'worker exited' }
    ]);
  });

  it('tells apart two organisations that list the same source URL', () => {
    const tasks = [task('a.com', 'https://shared.example/'), task('b.com', 'https://shared.example/')];
    const rows = [{ domain: 'a.com', url: 'https://shared.example/' }];

    expect(missingTaskRows(tasks, rows, 'deadline')).toEqual([
      { domain: 'b.com', url: 'https://shared.example/', error: 'deadline' }
    ]);
  });
});

describe('sourceFileName', () => {
  it('gives different names to URLs that differ only in punctuation', () => {
    const dotted = sourceFileName('https://docs.example.com/v1.0');
    const dashed = sourceFileName('https://docs.example.com/v1-0');

    expect(dotted).not.toBe(dashed);
    expect(dotted.startsWith('docs-example-com-v1-0-')).toBe(true);
    expect(sourceFileName('https://docs.example.com/v1.0')).toBe(dotted);
  });
});
