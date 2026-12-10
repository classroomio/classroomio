import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const INLINE_LINK = /\]\((\/(?!\/)[^)\s]*)/g;
const REFERENCE_DEFINITION = /^( {0,3}\[[^\]]+\]:[ \t]*<?)(\/(?!\/)[^\s>]*)/;
const HREF_ATTRIBUTE = /(\bhref=["'])(\/(?!\/)[^"'\s]*)/g;

function isUnder(target, prefix) {
  return target === prefix || ['/', '#', '?'].some((boundary) => target.startsWith(`${prefix}${boundary}`));
}

/**
 * Turns a root-relative link target into an absolute URL under `basePath`.
 * Targets already under `basePath` or one of `siblingBasePaths` keep their path and gain the origin.
 */
export function rebaseTarget(target, { origin, basePath, siblingBasePaths = [] }) {
  const keepsPath = [basePath, ...siblingBasePaths].some((prefix) => isUnder(target, prefix));
  const rebasedPath = keepsPath ? target : `${basePath}${target}`;

  return `${origin}${rebasedPath}`;
}

function isClosingFence(marker, rest, openFence) {
  return marker[0] === openFence[0] && marker.length >= openFence.length && rest.trim() === '';
}

/**
 * Rewrites root-relative Markdown links, reference definitions and `href`
 * attributes to absolute URLs under `basePath`, leaving fenced code untouched.
 */
export function rebaseMarkdownLinks(markdown, options) {
  const lines = markdown.split('\n');
  let openFence = null;

  const rebasedLines = lines.map((line) => {
    const fenceMatch = line.match(FENCE);
    if (fenceMatch && !openFence) {
      openFence = fenceMatch[1];

      return line;
    }

    if (openFence) {
      if (fenceMatch && isClosingFence(fenceMatch[1], fenceMatch[2], openFence)) openFence = null;

      return line;
    }

    return line
      .replace(REFERENCE_DEFINITION, (_match, prefix, target) => `${prefix}${rebaseTarget(target, options)}`)
      .replace(INLINE_LINK, (_match, target) => `](${rebaseTarget(target, options)}`)
      .replace(HREF_ATTRIBUTE, (_match, prefix, target) => `${prefix}${rebaseTarget(target, options)}`);
  });

  return rebasedLines.join('\n');
}

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true, recursive: true });

  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
}

function isPagePayload(relativePath) {
  return relativePath.startsWith(join('api', 'docs', 'pages')) && relativePath.endsWith('.json');
}

function isMarkdownExport(relativePath) {
  return relativePath.endsWith('.md') || relativePath.endsWith('.mdx') || relativePath === 'llms-full.txt';
}

async function rebasePagePayload(file, options) {
  const payload = JSON.parse(await readFile(file, 'utf8'));
  if (typeof payload.markdown !== 'string') return false;

  const markdown = rebaseMarkdownLinks(payload.markdown, options);
  if (markdown === payload.markdown) return false;

  payload.markdown = markdown;
  await writeFile(file, JSON.stringify(payload));

  return true;
}

async function rebaseMarkdownFile(file, options) {
  const markdown = await readFile(file, 'utf8');
  const rebased = rebaseMarkdownLinks(markdown, options);
  if (rebased === markdown) return false;

  await writeFile(file, rebased);

  return true;
}

/**
 * Rebases links in every agent-facing Markdown export under `siteRoot`: page
 * `.md`/`.mdx` mirrors, `llms-full.txt` and the `markdown` field of the JSON
 * page payloads. Returns the number of files changed.
 */
export async function rebaseMarkdownExports(siteRoot, options) {
  const files = await listFiles(siteRoot);
  let changed = 0;

  for (const file of files) {
    const relativePath = relative(siteRoot, file);

    if (isPagePayload(relativePath)) {
      if (await rebasePagePayload(file, options)) changed += 1;
    } else if (isMarkdownExport(relativePath)) {
      if (await rebaseMarkdownFile(file, options)) changed += 1;
    }
  }

  return changed;
}
