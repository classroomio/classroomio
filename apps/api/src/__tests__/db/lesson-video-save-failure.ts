import { sql } from 'drizzle-orm';

import { db } from '@cio/db/drizzle';

const NAME = 'fail_lesson_video_save';

/** Makes the database refuse every new video of an organization, until the returned function is called. */
export async function failSavingVideosOf(organizationId: string): Promise<() => Promise<void>> {
  await db.execute(
    sql.raw(`CREATE OR REPLACE FUNCTION ${NAME}() RETURNS trigger AS $$
      BEGIN
        IF NEW.organization_id = '${organizationId}' THEN RAISE EXCEPTION 'the video could not be saved'; END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql`)
  );
  await db.execute(
    sql.raw(
      `CREATE OR REPLACE TRIGGER ${NAME} BEFORE INSERT ON lesson_video_ref FOR EACH ROW EXECUTE FUNCTION ${NAME}()`
    )
  );

  return async () => {
    await db.execute(sql.raw(`DROP TRIGGER IF EXISTS ${NAME} ON lesson_video_ref`));
    await db.execute(sql.raw(`DROP FUNCTION IF EXISTS ${NAME}()`));
  };
}
