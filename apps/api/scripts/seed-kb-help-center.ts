import 'dotenv/config';

import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { and, eq, inArray, isNull, notInArray, sql } from 'drizzle-orm';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { listActiveOrganizationRoles } from '@cio/db/queries/organization';
import {
  createTag,
  createTagGroup,
  findTagByName,
  findTagGroupByName,
  generateUniqueTagGroupSlug,
  generateUniqueTagSlug
} from '@cio/db/queries/tag';
import { getStorageConfig } from '@cio/core/config/storage';
import { getKbPageBlocks } from '@cio/core/services/block/kb-page-block';
import { registerImageAsset } from '@cio/core/services/block/image-assets';
import { uploadToS3 } from '@cio/core/utils/s3';
import type { TBlockCreate } from '@cio/utils/validation/block';

import {
  createKbPageService,
  deleteKbPageService,
  publishKbPageService,
  removeKbPageVerificationService,
  unpublishKbPageService,
  updateKbPageOwnerService,
  updateKbPageService,
  verifyKbPageService
} from '@api/services/kb/kb';
import { createKbPageBlockService, removeKbPagePlacementService } from '@api/services/kb/blocks';
import { replaceKbPageTagsService } from '@api/services/kb/tags';
import {
  ADMIN_ID,
  ADMIN_ROLE,
  assertTarget,
  createTargetSpaces,
  DANIEL_ID,
  LOCAL_DEMO,
  MAYA_ID,
  ORG_ID,
  ORG_SITE,
  PRIYA_ID,
  seedKbWelcomePage,
  SPACE,
  type KbDemoSpace
} from './kb-demo-target';
import { HELP_TOPICS } from './kb-help-center';
import type { HelpArticle, HelpBlock, HelpOwner, HelpScreenshot, HelpTopic } from './kb-help-center/types';

const DAY_MS = 24 * 60 * 60 * 1000;
const SCREENSHOT_DIR = path.join(import.meta.dirname, 'kb-help-center', 'screenshots');
const TAG_GROUP_NAME = 'Knowledge Base';
const PORTRAIT_SCREENSHOTS = new Set<HelpScreenshot>([
  'mobile-dashboard',
  'mobile-lesson',
  'login',
  'signup',
  'forgot-password'
]);
const TAG_COLORS = ['#4f46e5', '#0891b2', '#16a34a', '#ca8a04', '#dc2626', '#9333ea', '#db2777', '#0d9488'];
const OWNER_IDS: Record<HelpOwner, string> = { maya: MAYA_ID, daniel: DANIEL_ID, priya: PRIYA_ID, admin: ADMIN_ID };

interface ExistingPage {
  id: string;
  title: string;
  spaceId: string | null;
  parentId: string | null;
}

interface PlacedPage {
  spec: HelpArticle;
  id: string;
}

const ids = new Map<string, string>();
const claimed = new Set<string>();
const screenshotUrls = new Map<HelpScreenshot, string>();
const tagIds = new Map<string, string>();

const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();
const cover = (photo: string) =>
  'https://images.unsplash.com/photo-' + photo + '?auto=format&fit=crop&w=2000&h=500&q=75';
const photoUrl = (photo: string) => 'https://images.unsplash.com/photo-' + photo + '?auto=format&fit=crop&w=1600&q=80';
const actor = (kbPageId: string) => ({ organizationId: ORG_ID, userId: ADMIN_ID, roleId: ADMIN_ROLE, kbPageId });
const kbPageHref = (id: string) => '/org/' + ORG_SITE + '/kb/' + id;

function withLinks(html: string) {
  return html.replace(/\[\[([a-zA-Z0-9]+)\|([^\]]+)\]\]/g, (_match, key: string, text: string) => {
    const id = ids.get(key);
    if (!id) throw new Error('Link target does not exist: ' + key);

    return '<a data-kb-page-link="' + id + '" href="' + kbPageHref(id) + '">' + text + '</a>';
  });
}

/** Uploads one screenshot to the media bucket under a content-addressed key, so a rerun reuses the same object. */
async function uploadScreenshot(name: HelpScreenshot) {
  const cached = screenshotUrls.get(name);
  if (cached) return cached;

  const storage = getStorageConfig();
  if (!storage.mediaPublicBaseUrl) throw new Error('Media storage has no public URL; screenshots cannot be served');

  const bytes = await readFile(path.join(SCREENSHOT_DIR, name + '.webp'));
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 10);
  const key = ORG_ID + '/kb-help-' + name + '-' + hash + '.webp';
  const uploaded = await uploadToS3({ Bucket: storage.bucketMedia, Key: key, Body: bytes, ContentType: 'image/webp' });
  if (!uploaded.success) throw new Error('Could not upload screenshot ' + name + ': ' + uploaded.error);

  const url = storage.mediaPublicBaseUrl.replace(/\/$/, '') + '/' + key;
  await registerImageAsset({ organizationId: ORG_ID, profileId: ADMIN_ID, url });
  screenshotUrls.set(name, url);

  return url;
}

async function toBlockInput(block: HelpBlock): Promise<TBlockCreate> {
  switch (block.type) {
    case 'text':
      return { type: 'note', data: {}, content: withLinks(block.html) } as TBlockCreate;
    case 'video':
      return {
        type: 'video',
        data: { type: 'youtube', link: 'https://www.youtube.com/watch?v=' + block.youtubeId }
      } as TBlockCreate;
    case 'screenshot': {
      const url = await uploadScreenshot(block.screenshot);

      const fit = PORTRAIT_SCREENSHOTS.has(block.screenshot) ? 'contain' : 'natural';

      return { type: 'image', data: { url, alt: block.alt, fit } } as TBlockCreate;
    }
    case 'photo':
      return { type: 'image', data: { url: photoUrl(block.photo), alt: block.alt, fit: 'cover' } } as TBlockCreate;
    case 'chart': {
      const points = block.points.map(([label, value], index) => ({ id: 'p' + (index + 1), label, value }));

      return { type: 'chart', data: { title: block.title, type: block.chart, points } } as TBlockCreate;
    }
    case 'process': {
      const steps = block.steps.map((step, index) => ({ id: 's' + (index + 1), ...step }));

      return { type: 'process', data: { steps } } as TBlockCreate;
    }
  }
}

async function loadExistingPages(): Promise<ExistingPage[]> {
  return db
    .select({
      id: schema.kbPage.id,
      title: schema.kbPage.title,
      spaceId: schema.kbPage.spaceId,
      parentId: schema.kbPage.parentId
    })
    .from(schema.kbPage)
    .where(
      and(
        eq(schema.kbPage.organizationId, ORG_ID),
        eq(schema.kbPage.origin, 'organization'),
        isNull(schema.kbPage.deletedAt),
        inArray(schema.kbPage.spaceId, Object.values(SPACE))
      )
    );
}

/** Finds the page a spec replaces in its space: its own title first, then the older titles it lists. */
function findAdoptable(existing: ExistingPage[], spec: HelpArticle, space: KbDemoSpace) {
  const inSpace = existing.filter((page) => page.spaceId === SPACE[space] && !claimed.has(page.id));
  const exact = inSpace.find((page) => page.title === spec.title);
  if (exact) return exact;

  return inSpace.find((page) => spec.aliases?.includes(page.title));
}

/** Pairs every spec with the page it adopts before any page moves, so an exact title always wins over an alias. */
function planAdoptions(existing: ExistingPage[]) {
  const plan = new Map<string, string>();
  const everySpec = HELP_TOPICS.flatMap((topic) => [topic, ...topic.articles].map((spec) => ({ spec, topic })));

  for (const { spec, topic } of everySpec) {
    const exact = existing.find(
      (page) => page.spaceId === SPACE[topic.space] && !claimed.has(page.id) && page.title === spec.title
    );
    if (exact) {
      plan.set(spec.key, exact.id);
      claimed.add(exact.id);
    }
  }

  for (const { spec, topic } of everySpec) {
    if (plan.has(spec.key)) continue;

    const alias = findAdoptable(existing, spec, topic.space);
    if (alias) {
      plan.set(spec.key, alias.id);
      claimed.add(alias.id);
    }
  }

  return plan;
}

/** Builds every replacement block before removing the old ones, so a failed upload leaves the page untouched. */
async function replaceBlocks(kbPageId: string, blocks: HelpBlock[]) {
  const inputs: TBlockCreate[] = [];
  for (const block of blocks) inputs.push(await toBlockInput(block));

  const current = await getKbPageBlocks(kbPageId);
  for (const block of current) {
    await removeKbPagePlacementService(actor(kbPageId), block.placementId);
  }

  for (const input of inputs) {
    await createKbPageBlockService(actor(kbPageId), input);
  }
}

async function placePage(
  spec: HelpArticle,
  topic: HelpTopic,
  adoptedId: string | undefined,
  parentId: string | null,
  sortOrder: number
) {
  const kbPageId =
    adoptedId ??
    (
      await createKbPageService(ADMIN_ID, ADMIN_ROLE, {
        organizationId: ORG_ID,
        title: spec.title,
        content: '',
        origin: 'organization',
        spaceId: parentId ? undefined : SPACE[topic.space],
        parentId
      })
    ).id;
  ids.set(spec.key, kbPageId);

  const coverImageUrl = spec.photo ? cover(spec.photo) : null;
  await updateKbPageService(ORG_ID, ADMIN_ID, ADMIN_ROLE, kbPageId, {
    title: spec.title,
    icon: spec.icon,
    coverImageUrl,
    parentId,
    sortOrder
  });

  console.log(adoptedId ? '  updated' : '  created', spec.title);

  return kbPageId;
}

async function finishPage({ spec, id }: PlacedPage, teamIds: Set<string>) {
  await replaceBlocks(id, spec.blocks);

  if (spec.draft) {
    await unpublishKbPageService(ORG_ID, ADMIN_ID, ADMIN_ROLE, id);
  } else {
    await publishKbPageService(ORG_ID, ADMIN_ID, ADMIN_ROLE, id);
  }

  if (spec.verify) {
    await verifyKbPageService(ORG_ID, ADMIN_ID, ADMIN_ROLE, id, {
      duration: spec.verify === 'expired' ? '90d' : spec.verify
    });
  } else {
    await removeKbPageVerificationService(ORG_ID, ADMIN_ID, ADMIN_ROLE, id);
  }

  const ownerId = teamIds.has(OWNER_IDS[spec.owner]) ? OWNER_IDS[spec.owner] : ADMIN_ID;
  await updateKbPageOwnerService(ORG_ID, ADMIN_ID, ADMIN_ROLE, id, { ownerId });

  const pageTagIds: string[] = [];
  for (const tag of spec.tags ?? []) pageTagIds.push(await ensureTag(tag));
  await replaceKbPageTagsService(ORG_ID, ADMIN_ID, ADMIN_ROLE, id, { tagIds: pageTagIds });

  await topUpFeedback(id, spec.feedback);
  await recordViews(id, spec.views);
}

async function createKbTagGroup() {
  const slug = await generateUniqueTagGroupSlug(ORG_ID, TAG_GROUP_NAME);

  return createTagGroup({
    organizationId: ORG_ID,
    name: TAG_GROUP_NAME,
    slug,
    description: 'Topics used to organise Knowledge Base pages'
  });
}

async function ensureTag(name: string) {
  const cached = tagIds.get(name);
  if (cached) return cached;

  const existing = await findTagByName(ORG_ID, name);
  if (existing) {
    tagIds.set(name, existing.id);
    return existing.id;
  }

  const group = (await findTagGroupByName(ORG_ID, TAG_GROUP_NAME)) ?? (await createKbTagGroup());
  const slug = await generateUniqueTagSlug(ORG_ID, name);
  const color = TAG_COLORS[tagIds.size % TAG_COLORS.length];
  const created = await createTag({ organizationId: ORG_ID, groupId: group.id, name, slug, color });
  tagIds.set(name, created.id);

  return created.id;
}

/** Adds reader votes until the page has at least the requested helpful and not-helpful counts. */
async function topUpFeedback(kbPageId: string, feedback: HelpArticle['feedback']) {
  if (!feedback) return;

  const counts = await db
    .select({ helpful: schema.kbPageFeedback.helpful, total: sql<number>`count(*)::int` })
    .from(schema.kbPageFeedback)
    .where(eq(schema.kbPageFeedback.kbPageId, kbPageId))
    .groupBy(schema.kbPageFeedback.helpful);
  const helpfulNow = counts.find((row) => row.helpful)?.total ?? 0;
  const notHelpfulNow = counts.find((row) => !row.helpful)?.total ?? 0;
  const [helpfulTarget, notHelpfulTarget] = feedback;
  const rows = [
    ...Array.from({ length: Math.max(0, helpfulTarget - helpfulNow) }, () => true),
    ...Array.from({ length: Math.max(0, notHelpfulTarget - notHelpfulNow) }, () => false)
  ].map((helpful) => ({ kbPageId, visitorKey: randomUUID(), helpful }));
  if (rows.length) await db.insert(schema.kbPageFeedback).values(rows);
}

/** Spreads the weekly views over the last seven days, replacing any earlier seeded numbers for those days. */
async function recordViews(kbPageId: string, weeklyViews: number | undefined) {
  if (!weeklyViews) return;

  for (let day = 1; day <= 7; day++) {
    const views = Math.max(1, Math.round((weeklyViews / 7) * (0.8 + ((day * 37) % 40) / 100)));
    const uniqueVisitors = Math.max(1, Math.round(views * 0.7));
    const date = daysAgo(day).slice(0, 10);
    await db
      .insert(schema.analyticsKbPageDaily)
      .values({ kbPageId, orgId: ORG_ID, date, views, uniqueVisitors })
      .onConflictDoUpdate({
        target: [schema.analyticsKbPageDaily.kbPageId, schema.analyticsKbPageDaily.date],
        set: { views, uniqueVisitors }
      });
  }
}

/** Sets the edit and verification dates the specs describe, after every service call has stamped "now". */
async function backdate({ spec, id }: PlacedPage) {
  const patch: Partial<typeof schema.kbPage.$inferInsert> = { updatedAt: daysAgo(spec.editedDaysAgo + 0.1) };
  if (spec.verify === 'expired') {
    patch.verifiedAt = daysAgo(110);
    patch.verifiedUntil = daysAgo(20);
  } else if (spec.verify) {
    patch.verifiedAt = daysAgo(Math.min(spec.editedDaysAgo, 5));
  }
  await db.update(schema.kbPage).set(patch).where(eq(schema.kbPage.id, id));
}

/**
 * Clears the Help center of pages the catalogue does not own. Older copies of catalogue articles, in any space, go to
 * the trash. Any other Help center page moves to the Team handbook, so nothing unknown is deleted and no topic is
 * left empty on the help site.
 */
async function tidyLeftovers(existing: ExistingPage[]) {
  const replacementKeys = new Map<string, string>();
  for (const topic of HELP_TOPICS.filter((entry) => entry.space === 'help')) {
    for (const spec of [topic, ...topic.articles]) {
      for (const title of [spec.title, ...(spec.aliases ?? [])]) {
        if (!replacementKeys.has(title)) replacementKeys.set(title, spec.key);
      }
    }
  }
  const leftovers = existing.filter((page) => !claimed.has(page.id));

  for (const page of leftovers) {
    const replacementKey = replacementKeys.get(page.title);
    if (replacementKey) {
      await moveCitations(page.id, ids.get(replacementKey)!);
      await deleteKbPageService(ORG_ID, ADMIN_ID, ADMIN_ROLE, page.id);
      console.log('  trashed', page.title);
      continue;
    }

    if (page.spaceId === SPACE.help && !page.parentId) {
      await updateKbPageService(ORG_ID, ADMIN_ID, ADMIN_ROLE, page.id, { spaceId: SPACE.team });
      console.log('  moved to the team handbook', page.title);
    }
  }
}

/** Points lesson citations of a page about to be trashed at the page that replaces it, so lessons keep their source. */
async function moveCitations(fromKbPageId: string, toKbPageId: string) {
  const alreadyCited = db
    .select({ lessonId: schema.kbPageCitation.lessonId })
    .from(schema.kbPageCitation)
    .where(eq(schema.kbPageCitation.kbPageId, toKbPageId));
  await db
    .update(schema.kbPageCitation)
    .set({ kbPageId: toKbPageId })
    .where(
      and(eq(schema.kbPageCitation.kbPageId, fromKbPageId), notInArray(schema.kbPageCitation.lessonId, alreadyCited))
    );
}

async function resolveSpaces() {
  const rows = await db
    .select({ id: schema.kbSpace.id })
    .from(schema.kbSpace)
    .where(and(eq(schema.kbSpace.organizationId, ORG_ID), inArray(schema.kbSpace.id, Object.values(SPACE))));
  if (rows.length === Object.keys(SPACE).length) return;

  await createTargetSpaces();
}

async function main() {
  if (!LOCAL_DEMO) await assertTarget();
  await resolveSpaces();
  await seedKbWelcomePage();

  const roles = await listActiveOrganizationRoles(ORG_ID, Object.values(OWNER_IDS));
  const teamIds = new Set(roles.filter((role) => role.roleId === 1 || role.roleId === 2).map((role) => role.profileId));

  const existing = await loadExistingPages();
  const adoptions = planAdoptions(existing);
  const placed: PlacedPage[] = [];
  const topicOrder = { help: 0, team: 0, members: 0 };

  for (const topic of HELP_TOPICS) {
    const topicId = await placePage(topic, topic, adoptions.get(topic.key), null, topicOrder[topic.space]++);
    placed.push({ spec: topic, id: topicId });

    for (const [sortOrder, article] of topic.articles.entries()) {
      const articleId = await placePage(article, topic, adoptions.get(article.key), topicId, sortOrder);
      placed.push({ spec: article, id: articleId });
    }
  }

  await tidyLeftovers(existing);

  for (const page of placed) {
    await finishPage(page, teamIds);
  }
  for (const page of placed) {
    await backdate(page);
  }

  console.log('KB help center seeded:', placed.length, 'pages,', screenshotUrls.size, 'screenshots');
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
