import { and, eq } from 'drizzle-orm';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { claimKbWelcomePageState } from '@cio/db/queries/kb';
import { createKbSpaceService } from '@api/services/kb/spaces';
import { createKbWelcomePage } from '@api/services/kb/welcome';
import { isKbSitePathAvailable, type TCreateKbSpace } from '@cio/utils/validation/kb';

const TARGET_ORG_ID = process.env.KB_DEMO_ORG_ID || undefined;

export const LOCAL_DEMO = !TARGET_ORG_ID;
export const ORG_ID = TARGET_ORG_ID ?? '1a1dcddd-1abc-4f72-b644-0bd18191a289';
export const ORG_SITE = LOCAL_DEMO ? 'udemy-test' : requiredEnv('KB_DEMO_ORG_SITE');
export const ADMIN_ID = LOCAL_DEMO ? '7ac00503-8519-43c8-a5ea-b79aeca900b1' : requiredEnv('KB_DEMO_ADMIN_ID');
export const HELP_SITE_PATH = process.env.KB_DEMO_HELP_PATH || 'help';
export const HELP_SITE_NAME = process.env.KB_DEMO_HELP_NAME || 'Udemy Test Help Center';
export const ADMIN_ROLE = 1;
export const TUTOR_ROLE = 2;
export const MAYA_ID = '8f000000-9000-4000-8000-000000000001';
export const DANIEL_ID = '9a000000-9000-4000-8000-000000000002';
export const PRIYA_ID = '9a000000-9000-4000-8000-000000000004';

export const SPACE = {
  team: '8f000000-5000-4000-8000-000000000001',
  help: '8f000000-5000-4000-8000-000000000002',
  members: '8f000000-5000-4000-8000-000000000003'
};
export type KbDemoSpace = keyof typeof SPACE;

const SPACE_DEFAULTS: Record<KbDemoSpace, TCreateKbSpace> = {
  team: { name: 'Team handbook', icon: '📘', visibility: 'team' },
  help: { name: 'Help center', icon: '🌐', visibility: 'anyone' },
  members: { name: 'Student handbook', icon: '🎓', visibility: 'members' }
};

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(name + ' is required when KB_DEMO_ORG_ID is set');

  return value;
}

/** Fails unless the help path is valid, the target org has the given site name and the admin is one of its admins. */
export async function assertTarget() {
  if (!isKbSitePathAvailable(HELP_SITE_PATH)) {
    throw new Error('KB_DEMO_HELP_PATH is not a valid help site path: ' + HELP_SITE_PATH);
  }

  const [organization] = await db
    .select({ siteName: schema.organization.siteName })
    .from(schema.organization)
    .where(eq(schema.organization.id, ORG_ID));
  if (organization?.siteName !== ORG_SITE) {
    throw new Error('KB_DEMO_ORG_SITE does not match the site name of organization ' + ORG_ID);
  }

  const [membership] = await db
    .select({ roleId: schema.organizationmember.roleId })
    .from(schema.organizationmember)
    .where(
      and(eq(schema.organizationmember.organizationId, ORG_ID), eq(schema.organizationmember.profileId, ADMIN_ID))
    );
  if (membership?.roleId !== ADMIN_ROLE) {
    throw new Error('KB_DEMO_ADMIN_ID is not an admin of organization ' + ORG_ID);
  }
}

/** Points `SPACE` at the demo spaces of the target org, reusing any space with the same name and creating the rest. */
export async function createTargetSpaces() {
  const existingSpaces = await db
    .select({ id: schema.kbSpace.id, name: schema.kbSpace.name, visibility: schema.kbSpace.visibility })
    .from(schema.kbSpace)
    .where(eq(schema.kbSpace.organizationId, ORG_ID));

  const spaceKeys = Object.keys(SPACE) as KbDemoSpace[];
  for (const key of spaceKeys) {
    const defaults = SPACE_DEFAULTS[key];
    const match = existingSpaces.find((space) => space.name === defaults.name);
    if (match && match.visibility !== defaults.visibility) {
      throw new Error(
        'Space "' + defaults.name + '" exists with visibility ' + match.visibility + ', expected ' + defaults.visibility
      );
    }
  }

  for (const key of spaceKeys) {
    const defaults = SPACE_DEFAULTS[key];
    const match = existingSpaces.find((space) => space.name === defaults.name);
    if (match) {
      SPACE[key] = match.id;
      continue;
    }

    const created = await createKbSpaceService(ORG_ID, ADMIN_ID, ADMIN_ROLE, defaults);
    SPACE[key] = (created as { id: string }).id;
    console.log('  space', defaults.name);
  }
}

/** Adds the welcome page every organization gets, even though the demo org already has pages. Safe to run again. */
export async function seedKbWelcomePage() {
  const claimed = await claimKbWelcomePageState(ORG_ID, 'created', { overrideSkipped: true });
  if (!claimed) return;

  const kbPage = await createKbWelcomePage(ORG_ID, ADMIN_ID);
  console.log('  page', kbPage.title);
}
