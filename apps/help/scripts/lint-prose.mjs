/**
 * Flags help pages that are hard to scan: long paragraphs, long sentences,
 * long list items, dense table cells, steps written as prose, long pages with
 * no `##` headings, vague or filler words, and "This guide covers" openers.
 *
 * Usage: `pnpm help:lint-prose [paths...] [--strict] [--json]`
 * Reports only and exits 0 unless `--strict` is passed. With no paths it lints
 * every article under `content/help`. Relative paths resolve from the directory
 * pnpm was started in, which is the repository root when run with `pnpm -w`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const content = resolve(root, 'content/help');

const LIMITS = {
  paragraphWords: 80,
  sentenceWords: 40,
  sentencesPerPage: 2,
  listItemWords: 50,
  tableCellWords: 45,
  headinglessWords: 150
};

const VAGUE_WORDS =
  /\b(relevant|appropriate(?:ly)?|as needed|if needed|if necessary|where applicable|as applicable|properly|various|a number of|in some cases|and so on|and more|etc|simply|easily|seamless(?:ly)?|obviously|in order to|note that)\b/gi;
const META_OPENER =
  /\b(?:this (?:guide|article|page) (?:covers|explains|walks|shows|describes)|in this (?:guide|article))\b/i;

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const asJson = args.includes('--json');
const targets = args.filter((arg) => !arg.startsWith('--'));

function findMdxFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) return findMdxFiles(full);
    return entry.isFile() && entry.name.endsWith('.mdx') ? [full] : [];
  });
}

function stripCodeFences(source) {
  const kept = [];
  let fence = null;

  for (const line of source.split('\n')) {
    const marker = line.match(/^\s*(`{3,}|~{3,})(.*)$/);

    const opens = marker && !(marker[1][0] === '`' && marker[2].includes('`'));

    if (fence === null && opens) {
      fence = { character: marker[1][0], length: marker[1].length };
      continue;
    }

    if (fence !== null) {
      const closes =
        marker && marker[1][0] === fence.character && marker[1].length >= fence.length && marker[2].trim() === '';
      if (closes) {
        fence = null;
        kept.push('');
      }
      continue;
    }

    kept.push(line);
  }

  return kept.join('\n');
}

function stripNonProse(source) {
  const withoutFrontmatter = source.replace(/^---[\s\S]*?\r?\n---/, '');

  return stripCodeFences(withoutFrontmatter).replace(/^[ \t]*:::.*$/gm, '');
}

function wordCount(text) {
  return text.split(/\s+/).filter(Boolean).length;
}

function splitProseParagraphs(body) {
  const blocks = body
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean);

  return blocks.filter((block) => !/^(#|\||!\[|[-*]\s|\d+\.\s|<|import )/.test(block));
}

function collectListItems(body) {
  const finished = [];
  const open = [];
  let sawBlank = false;

  const closeFrom = (depth) => {
    while (open.length > depth) finished.push(open.pop().text);
  };

  for (const line of body.split('\n')) {
    const marker = line.match(/^(\s*)([-*]|\d+\.)(\s+)(.*)$/);

    if (marker) {
      const markerIndent = marker[1].length;
      while (open.length > 0 && open[open.length - 1].markerIndent >= markerIndent) finished.push(open.pop().text);
      open.push({
        markerIndent,
        contentIndent: markerIndent + marker[2].length + marker[3].length,
        text: marker[4]
      });
      sawBlank = false;
      continue;
    }

    if (open.length === 0) continue;

    if (line.trim() === '') {
      sawBlank = true;
      continue;
    }

    const indent = line.length - line.trimStart().length;
    const startsBlock = /^(#|\||<)/.test(line.trim());

    if (startsBlock && indent === 0) {
      closeFrom(0);
      sawBlank = false;
      continue;
    }

    if (sawBlank) {
      let owner = open.length;
      while (owner > 0 && open[owner - 1].contentIndent > indent) owner -= 1;
      closeFrom(owner);
    }

    sawBlank = false;
    if (open.length === 0) continue;

    if (!/^\s*!\[/.test(line)) open[open.length - 1].text += ` ${line.trim()}`;
  }

  closeFrom(0);

  return finished;
}

function isTableDelimiterRow(line) {
  return line.includes('|') && line.includes('-') && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(line);
}

function collectTableRows(body) {
  const lines = body.split('\n');
  const rows = [];

  for (let index = 0; index < lines.length; index += 1) {
    const startsTable =
      /(?<!\\)\|/.test(lines[index]) && index + 1 < lines.length && isTableDelimiterRow(lines[index + 1]);
    if (!startsTable) continue;

    rows.push(lines[index]);

    let next = index + 2;
    while (next < lines.length && lines[next].trim() !== '') {
      rows.push(lines[next]);
      next += 1;
    }
    index = next;
  }

  return rows;
}

function splitTableCells(row) {
  const trimmed = row
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '');

  return trimmed.split(/(?<!\\)\|/);
}

function looksLikeProseSteps(paragraph) {
  const sequenceWords = paragraph.match(/\b(then|next|after that|finally)\b/gi) ?? [];
  const boldLabels = paragraph.match(/\*\*[^*]+\*\*/g) ?? [];

  return sequenceWords.length >= 2 && boldLabels.length >= 3;
}

function stripLabelsAndLinkTargets(body) {
  return body
    .replace(/^ {0,3}\[[^\]]+\]:.*$/gm, '')
    .replace(/\*\*[^*]+\*\*/g, '')
    .replace(/`[^`]*`/g, '')
    .replace(/\]\((?:[^()]|\([^()]*\))*\)/g, ']')
    .replace(/(?<!\n)[ \t]*\n(?!\n)[ \t]*/g, ' ');
}

function lintBody(body) {
  const findings = [];
  const paragraphs = splitProseParagraphs(body);

  for (const paragraph of paragraphs) {
    const words = wordCount(paragraph);
    if (words > LIMITS.paragraphWords) {
      findings.push({ rule: 'long-paragraph', detail: `${words} words: "${paragraph.slice(0, 60)}…"` });
    }
    if (looksLikeProseSteps(paragraph)) {
      findings.push({ rule: 'steps-in-prose', detail: `"${paragraph.slice(0, 60)}…"` });
    }
  }

  const longSentences = paragraphs
    .flatMap((paragraph) => paragraph.split(/(?<=[.!?])\s+/))
    .filter((sentence) => wordCount(sentence) > LIMITS.sentenceWords);
  if (longSentences.length >= LIMITS.sentencesPerPage) {
    findings.push({
      rule: 'long-sentences',
      detail: `${longSentences.length} sentences over ${LIMITS.sentenceWords} words`
    });
  }

  for (const item of collectListItems(body)) {
    const words = wordCount(item);
    if (words > LIMITS.listItemWords) {
      findings.push({ rule: 'long-list-item', detail: `${words} words: "${item.slice(0, 60)}…"` });
    }
  }

  for (const row of collectTableRows(body)) {
    for (const cell of splitTableCells(row)) {
      const words = wordCount(cell);
      if (words > LIMITS.tableCellWords) {
        findings.push({ rule: 'dense-table-cell', detail: `${words} words: "${cell.trim().slice(0, 60)}…"` });
      }
    }
  }

  const wording = stripLabelsAndLinkTargets(body);
  const vagueWords = [...new Set((wording.match(VAGUE_WORDS) ?? []).map((word) => word.toLowerCase()))];
  if (vagueWords.length > 0) findings.push({ rule: 'vague-words', detail: vagueWords.join(', ') });

  const metaOpener = wording.match(META_OPENER);
  if (metaOpener) findings.push({ rule: 'meta-opener', detail: `"${metaOpener[0]}"` });

  const hasSectionHeading = /^##\s/m.test(body);
  if (!hasSectionHeading && wordCount(body) > LIMITS.headinglessWords) {
    findings.push({ rule: 'no-headings', detail: `${wordCount(body)} words and no ## heading` });
  }

  return findings;
}

const callerDirectory = process.env.INIT_CWD ?? process.cwd();
const files = targets.length > 0 ? targets.map((target) => resolve(callerDirectory, target)) : findMdxFiles(content);
const report = [];

for (const file of files) {
  const findings = lintBody(stripNonProse(readFileSync(file, 'utf8')));
  if (findings.length > 0) report.push({ path: relative(root, file), findings });
}

report.sort((a, b) => b.findings.length - a.findings.length);

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  for (const { path, findings } of report) {
    console.log(`${path} (${findings.length})`);
    for (const { rule, detail } of findings) console.log(`  ${rule}: ${detail}`);
  }
  console.log(`\n${report.length} of ${files.length} pages flagged.`);
}

if (strict && report.length > 0) process.exit(1);
