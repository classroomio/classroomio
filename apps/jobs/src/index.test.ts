import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const workerNames = readdirSync(path.join(__dirname, 'workers')).map((file) => path.basename(file, '.ts'));
const entrypoint = readFileSync(path.join(__dirname, 'index.ts'), 'utf8');

describe('jobs entrypoint', () => {
  it.each(workerNames)('starts the %s worker', (workerName) => {
    expect(entrypoint).toContain(`import './workers/${workerName}';`);
  });
});
