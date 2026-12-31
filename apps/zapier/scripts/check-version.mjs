import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const PUBLIC_STATE = 'promoted';

/**
 * Lists the versions of the linked integration through the Zapier Platform CLI.
 *
 * `--format=json` writes the table to stdout and the spinner to stderr. Every cell is a string, so a
 * missing user count or deprecation date reads as "null":
 *
 * [
 *   {
 *     "Version": "1.0.0",
 *     "Platform": "19.3.0",
 *     "Zap Users": "3",
 *     "State": "promoted",
 *     "Legacy Date": "",
 *     "Deprecation Date": "null",
 *     "Created at": "2026-11-03T14:07:11+00:00",
 *     "Updated at": "2026-12-03T05:39:49+00:00"
 *   }
 * ]
 */
const listVersions = () =>
  JSON.parse(
    execFileSync('npx', ['--no-install', 'zapier-platform', 'versions', '--format=json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit']
    })
  );

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const publicVersion = listVersions().find(({ State }) => State === PUBLIC_STATE)?.Version;

if (publicVersion === version) {
  console.error(`Version ${version} is the live public version. Bump apps/zapier/package.json before pushing.`);
  process.exit(1);
}

console.log(`Version ${version} is not the live public version (${publicVersion ?? 'none'}); the push can proceed.`);
