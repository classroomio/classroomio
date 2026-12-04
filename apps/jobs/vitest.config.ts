import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@cio\/core\/(.*)$/, replacement: path.resolve(__dirname, '../../packages/core/src') + '/$1' },
      // `@cio/course-builder` sources so worker tests run without a prebuilt `dist`.
      {
        find: /^@cio\/course-builder$/,
        replacement: path.resolve(__dirname, '../../packages/course-builder/src/index.ts')
      },
      {
        find: /^@cio\/course-builder\/visual-lessons$/,
        replacement: path.resolve(__dirname, '../../packages/course-builder/src/verify/visual-lessons.ts')
      }
    ]
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts']
  }
});
