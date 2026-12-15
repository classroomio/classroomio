--> Data Query: customers query views in `query_api`, never base tables.
--> `cio_query` runs every data query and can read only those views. `cio_query_owner` owns the views and can read
--> only the base tables, and the `profile` columns, the views use. Both roles are cluster-wide, so they are created
--> only when missing. If the migration user cannot create or use them, the migration stops with the SQL to run.
DO $$
DECLARE
  role_name text;
  can_set_role boolean;
  problems text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['cio_query', 'cio_query_owner'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      BEGIN
        EXECUTE format('CREATE ROLE %I NOLOGIN', role_name);
      EXCEPTION
        -- Another database on this server created it first: duplicate_object once that commits, unique_violation while
        -- both are creating it at the same moment.
        WHEN duplicate_object OR unique_violation THEN NULL;
        WHEN insufficient_privilege THEN
          RAISE EXCEPTION 'Data Query needs the database role %, and the migration user % cannot create roles.', role_name, current_user
            USING HINT = format(
              'Ask a database superuser to run: CREATE ROLE cio_query NOLOGIN; CREATE ROLE cio_query_owner NOLOGIN; GRANT cio_query, cio_query_owner TO %I; then run the migrations again.',
              current_user
            );
      END;
    END IF;

    SELECT concat_ws(', ',
      CASE WHEN rolsuper THEN 'SUPERUSER' END,
      CASE WHEN rolcanlogin THEN 'LOGIN' END,
      CASE WHEN rolcreaterole THEN 'CREATEROLE' END,
      CASE WHEN rolcreatedb THEN 'CREATEDB' END,
      CASE WHEN rolreplication THEN 'REPLICATION' END,
      CASE WHEN rolbypassrls THEN 'BYPASSRLS' END
    )
    INTO problems
    FROM pg_roles WHERE rolname = role_name;

    IF problems <> '' THEN
      RAISE EXCEPTION 'The database role % has %. Data Query needs it NOLOGIN with no other attributes.', role_name, problems
        USING HINT = format('Run: ALTER ROLE %I NOSUPERUSER NOLOGIN NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;', role_name);
    END IF;

    SELECT string_agg(m.roleid::regrole::text, ', ' ORDER BY m.roleid::regrole::text)
    INTO problems
    FROM pg_auth_members m
    WHERE m.member = role_name::regrole;

    IF problems IS NOT NULL THEN
      RAISE EXCEPTION 'The database role % is a member of %, so it would inherit their privileges.', role_name, problems
        USING HINT = format('Run: REVOKE %s FROM %I;', problems, role_name);
    END IF;

    can_set_role := pg_has_role(
      current_user,
      role_name,
      CASE WHEN current_setting('server_version_num')::int >= 160000 THEN 'SET' ELSE 'MEMBER' END
    );

    IF NOT can_set_role THEN
      BEGIN
        EXECUTE format('GRANT %I TO %I', role_name, current_user);
      EXCEPTION WHEN insufficient_privilege OR invalid_grant_operation THEN
        RAISE EXCEPTION 'The migration user % must be able to SET ROLE %.', current_user, role_name
          USING HINT = format('Ask a database superuser to run: GRANT %I TO %I; then run the migrations again.', role_name, current_user);
      END;
    END IF;
  END LOOP;
END $$;--> statement-breakpoint

--> Either role may already exist, here or from another database on the server, holding privileges in this database.
--> Revoke them all, then grant only what Data Query needs below. Stop if any privilege is left, or if a role owns
--> anything but the `query_api` views.
DO $$
DECLARE
  this_database oid := (SELECT oid FROM pg_database WHERE datname = current_database());
  revoke_sql text;
  problems text;
BEGIN
  FOR revoke_sql IN
    SELECT DISTINCT CASE d.classid
      WHEN 'pg_class'::regclass THEN format(
        'REVOKE ALL ON %s %s FROM cio_query, cio_query_owner',
        CASE WHEN (SELECT relkind FROM pg_class WHERE oid = d.objid) = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END,
        d.objid::regclass
      )
      WHEN 'pg_namespace'::regclass THEN format('REVOKE ALL ON SCHEMA %s FROM cio_query, cio_query_owner', d.objid::regnamespace)
      WHEN 'pg_proc'::regclass THEN format('REVOKE ALL ON ROUTINE %s FROM cio_query, cio_query_owner', d.objid::regprocedure)
      WHEN 'pg_type'::regclass THEN format('REVOKE ALL ON TYPE %s FROM cio_query, cio_query_owner', d.objid::regtype)
      WHEN 'pg_database'::regclass THEN format('REVOKE ALL ON DATABASE %I FROM cio_query, cio_query_owner', current_database())
    END
    FROM pg_shdepend d
    WHERE d.refclassid = 'pg_authid'::regclass
      AND d.refobjid IN ('cio_query'::regrole, 'cio_query_owner'::regrole)
      AND d.deptype = 'a'
      AND (d.dbid = this_database OR (d.classid = 'pg_database'::regclass AND d.objid = this_database))
  LOOP
    CONTINUE WHEN revoke_sql IS NULL;
    BEGIN
      EXECUTE revoke_sql;
    EXCEPTION
      -- Granted by someone this user cannot revoke for, or passed on to other roles: reported below.
      WHEN insufficient_privilege OR dependent_objects_still_exist THEN NULL;
    END;
  END LOOP;

  SELECT string_agg(
    format(
      '%s %s %s %s',
      d.refobjid::regrole,
      CASE d.deptype WHEN 'o' THEN 'owns' WHEN 'r' THEN 'is named in' ELSE 'has privileges on' END,
      o.type,
      o.identity
    ),
    '; ' ORDER BY d.refobjid::regrole::text, o.type, o.identity
  )
  INTO problems
  FROM pg_shdepend d
  CROSS JOIN LATERAL pg_identify_object(d.classid, d.objid, d.objsubid) o
  WHERE d.refclassid = 'pg_authid'::regclass
    AND d.refobjid IN ('cio_query'::regrole, 'cio_query_owner'::regrole)
    AND (d.dbid = this_database OR (d.classid = 'pg_database'::regclass AND d.objid = this_database))
    AND NOT (
      d.deptype = 'o'
      AND d.refobjid = 'cio_query_owner'::regrole
      AND d.classid = 'pg_class'::regclass
      AND EXISTS (
        SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.oid = d.objid AND c.relkind = 'v' AND n.nspname = 'query_api'
      )
    );

  IF problems IS NOT NULL THEN
    RAISE EXCEPTION 'The Data Query roles hold privileges the migration could not remove: %.', problems
      USING HINT = 'Revoke them as the user that granted them, and move anything the roles own to another owner, then run the migrations again.';
  END IF;
END $$;--> statement-breakpoint

CREATE SCHEMA IF NOT EXISTS "query_api";--> statement-breakpoint
REVOKE ALL ON SCHEMA "query_api" FROM PUBLIC;--> statement-breakpoint
GRANT USAGE ON SCHEMA "query_api" TO "cio_query";--> statement-breakpoint
--> A non-superuser can only hand a view to a role that may create objects in the view's schema.
GRANT USAGE, CREATE ON SCHEMA "query_api" TO "cio_query_owner";--> statement-breakpoint
GRANT USAGE ON SCHEMA "public" TO "cio_query_owner";--> statement-breakpoint
--> The view owner reads exactly the columns the views read, and nothing else (checked by the CI guard).
GRANT SELECT ("created_at", "id", "name", "organization_id", "status") ON TABLE "public"."cohort" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("added_at", "cohort_id", "course_id") ON TABLE "public"."cohort_course" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("cohort_id", "created_at", "profile_id", "role_id") ON TABLE "public"."cohort_member" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("cost", "created_at", "currency", "group_id", "id", "is_private", "is_published", "is_template", "slug", "status", "title") ON TABLE "public"."course" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("course_id", "expires_at", "id", "issued_at", "profile_id", "revoked_at", "status") ON TABLE "public"."course_certificate_issue" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("attempts", "completed_at", "course_id", "cycle_number", "due_date", "profile_id", "score", "started_at", "status", "time_spent_minutes", "valid_until") ON TABLE "public"."course_completion_record" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("groupmember_id", "revoked_at") ON TABLE "public"."course_enrollment_grant" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("course_id", "created_at", "id", "order", "title") ON TABLE "public"."course_section" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("course_id", "created_at", "due_by", "id", "pass_threshold", "section_id", "title") ON TABLE "public"."exercise" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("id", "organization_id") ON TABLE "public"."group" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("course_id", "created_at", "is_present", "lesson_id", "student_id") ON TABLE "public"."group_attendance" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("certificate_earned_at", "completed_at", "created_at", "group_id", "id", "profile_id", "role_id") ON TABLE "public"."groupmember" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("created_at", "id", "is_published", "name", "organization_id", "status") ON TABLE "public"."learning_path" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("completed_at", "completed_course_count", "enrolled_at", "learning_path_id", "profile_id", "progress_percent", "removed_at", "status") ON TABLE "public"."learning_path_member" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("course_id", "created_at", "id", "lesson_at", "order", "section_id", "title") ON TABLE "public"."lesson" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("is_complete", "lesson_id", "profile_id", "updated_at") ON TABLE "public"."lesson_completion" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("asset_id", "completed_at", "duration_seconds", "is_complete", "lesson_id", "profile_id", "watched_seconds") ON TABLE "public"."lesson_video_progress" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("created_at", "id", "last_active_at", "organization_id", "profile_id", "role_id", "status") ON TABLE "public"."organizationmember" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("avatar_url", "email", "fullname", "id") ON TABLE "public"."profile" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("id", "type") ON TABLE "public"."role" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("course_id", "created_at", "exercise_id", "id", "status_id", "submitted_by", "total", "updated_at") ON TABLE "public"."submission" TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("id", "label") ON TABLE "public"."submissionstatus" TO "cio_query_owner";--> statement-breakpoint

--> Access sets. `current_setting` without `missing_ok` raises when the org is not set, so every view fails closed.
CREATE OR REPLACE VIEW "query_api"."access_courses" WITH (security_barrier = true) AS
SELECT co.id
FROM "public"."course" co
JOIN "public"."group" g ON g.id = co.group_id
WHERE g.organization_id = current_setting('cio.org_id')::uuid
  AND co.is_template = false;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."access_members" WITH (security_barrier = true) AS
SELECT om.id, om.profile_id
FROM "public"."organizationmember" om
WHERE om.organization_id = current_setting('cio.org_id')::uuid
  AND om.profile_id IS NOT NULL;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."access_cohorts" WITH (security_barrier = true) AS
SELECT ch.id
FROM "public"."cohort" ch
WHERE ch.organization_id = current_setting('cio.org_id')::uuid;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."access_paths" WITH (security_barrier = true) AS
SELECT lp.id
FROM "public"."learning_path" lp
WHERE lp.organization_id = current_setting('cio.org_id')::uuid;--> statement-breakpoint

--> Datasets. Each base table joins an access set, or an anchored table through a foreign key to a primary key.
CREATE OR REPLACE VIEW "query_api"."courses" WITH (security_barrier = true) AS
SELECT
  co.id AS course_id,
  co.title,
  co.slug,
  co.status,
  co.is_published,
  co.is_private,
  co.cost,
  co.currency,
  co.created_at
FROM "public"."course" co
JOIN "query_api"."access_courses" ac ON ac.id = co.id;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."people" WITH (security_barrier = true) AS
SELECT
  om.profile_id AS person_id,
  r.type AS role,
  om.status::text AS status,
  om.created_at AS joined_at,
  om.last_active_at,
  p.fullname AS name,
  p.email,
  p.avatar_url
FROM "public"."organizationmember" om
JOIN "query_api"."access_members" am ON am.id = om.id
JOIN "public"."profile" p ON p.id = om.profile_id
JOIN "public"."role" r ON r.id = om.role_id;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."submissions" WITH (security_barrier = true) AS
SELECT
  s.id AS submission_id,
  s.course_id,
  s.exercise_id,
  gm.profile_id AS person_id,
  ss.label AS status,
  s.total AS score,
  s.created_at AS submitted_at,
  s.updated_at
FROM "public"."submission" s
JOIN "query_api"."access_courses" ac ON ac.id = s.course_id
JOIN "public"."groupmember" gm ON gm.id = s.submitted_by
JOIN "query_api"."access_members" am ON am.profile_id = gm.profile_id
JOIN "public"."submissionstatus" ss ON ss.id = s.status_id;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."sections" WITH (security_barrier = true) AS
SELECT
  cs.id AS section_id,
  cs.course_id,
  cs.title,
  cs."order" AS position,
  cs.created_at
FROM "public"."course_section" cs
JOIN "query_api"."access_courses" ac ON ac.id = cs.course_id;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."lessons" WITH (security_barrier = true) AS
SELECT
  l.id AS lesson_id,
  l.course_id,
  l.section_id,
  l.title,
  l."order" AS position,
  l.lesson_at,
  l.created_at
FROM "public"."lesson" l
JOIN "query_api"."access_courses" ac ON ac.id = l.course_id;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."exercises" WITH (security_barrier = true) AS
SELECT
  e.id AS exercise_id,
  e.course_id,
  e.section_id,
  e.title,
  e.due_by,
  e.pass_threshold,
  e.created_at
FROM "public"."exercise" e
JOIN "query_api"."access_courses" ac ON ac.id = e.course_id;--> statement-breakpoint

--> access_revoked_at: a student's access needs a live grant; tutors and admins have none, so theirs is always NULL.
CREATE OR REPLACE VIEW "query_api"."enrollments" WITH (security_barrier = true) AS
SELECT
  co.id AS course_id,
  gm.profile_id AS person_id,
  r.type AS role,
  gm.created_at AS enrolled_at,
  gm.completed_at,
  gm.certificate_earned_at,
  CASE WHEN r.type = 'STUDENT' THEN (
    SELECT CASE WHEN bool_or(ceg.revoked_at IS NULL) THEN NULL ELSE max(ceg.revoked_at) END
    FROM "public"."course_enrollment_grant" ceg
    WHERE ceg.groupmember_id = gm.id
  ) END AS access_revoked_at
FROM "public"."course" co
JOIN "query_api"."access_courses" ac ON ac.id = co.id
JOIN "public"."group" g ON g.id = co.group_id
JOIN "public"."groupmember" gm ON gm.group_id = g.id
JOIN "query_api"."access_members" am ON am.profile_id = gm.profile_id
JOIN "public"."role" r ON r.id = gm.role_id;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."lesson_completions" WITH (security_barrier = true) AS
SELECT
  lc.lesson_id,
  l.course_id,
  lc.profile_id AS person_id,
  lc.is_complete,
  lc.updated_at
FROM "public"."lesson_completion" lc
JOIN "public"."lesson" l ON l.id = lc.lesson_id
JOIN "query_api"."access_courses" ac ON ac.id = l.course_id
JOIN "query_api"."access_members" am ON am.profile_id = lc.profile_id;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."video_progress" WITH (security_barrier = true) AS
SELECT
  vp.lesson_id,
  l.course_id,
  vp.profile_id AS person_id,
  vp.asset_id AS video_id,
  vp.duration_seconds,
  vp.watched_seconds,
  vp.is_complete,
  vp.completed_at
FROM "public"."lesson_video_progress" vp
JOIN "public"."lesson" l ON l.id = vp.lesson_id
JOIN "query_api"."access_courses" ac ON ac.id = l.course_id
JOIN "query_api"."access_members" am ON am.profile_id = vp.profile_id;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."attendance" WITH (security_barrier = true) AS
SELECT
  ga.course_id,
  ga.lesson_id,
  gm.profile_id AS person_id,
  ga.is_present,
  ga.created_at
FROM "public"."group_attendance" ga
JOIN "query_api"."access_courses" ac ON ac.id = ga.course_id
JOIN "public"."groupmember" gm ON gm.id = ga.student_id
JOIN "query_api"."access_members" am ON am.profile_id = gm.profile_id;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."certificates" WITH (security_barrier = true) AS
SELECT
  ci.id AS certificate_id,
  ci.course_id,
  ci.profile_id AS person_id,
  ci.status,
  ci.issued_at,
  ci.expires_at,
  ci.revoked_at
FROM "public"."course_certificate_issue" ci
JOIN "query_api"."access_courses" ac ON ac.id = ci.course_id
JOIN "query_api"."access_members" am ON am.profile_id = ci.profile_id;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."course_completions" WITH (security_barrier = true) AS
SELECT
  cr.course_id,
  cr.profile_id AS person_id,
  cr.cycle_number,
  cr.status,
  cr.due_date,
  cr.started_at,
  cr.completed_at,
  cr.valid_until,
  cr.score,
  cr.attempts,
  cr.time_spent_minutes
FROM "public"."course_completion_record" cr
JOIN "query_api"."access_courses" ac ON ac.id = cr.course_id
JOIN "query_api"."access_members" am ON am.profile_id = cr.profile_id;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."cohorts" WITH (security_barrier = true) AS
SELECT
  ch.id AS cohort_id,
  ch.name,
  ch.status::text AS status,
  ch.created_at
FROM "public"."cohort" ch
JOIN "query_api"."access_cohorts" acs ON acs.id = ch.id;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."cohort_courses" WITH (security_barrier = true) AS
SELECT
  cc.cohort_id,
  cc.course_id,
  cc.added_at
FROM "public"."cohort_course" cc
JOIN "query_api"."access_cohorts" acs ON acs.id = cc.cohort_id
JOIN "query_api"."access_courses" ac ON ac.id = cc.course_id;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."cohort_members" WITH (security_barrier = true) AS
SELECT
  cm.cohort_id,
  cm.profile_id AS person_id,
  r.type AS role,
  cm.created_at AS joined_at
FROM "public"."cohort_member" cm
JOIN "query_api"."access_cohorts" acs ON acs.id = cm.cohort_id
JOIN "query_api"."access_members" am ON am.profile_id = cm.profile_id
JOIN "public"."role" r ON r.id = cm.role_id;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."learning_paths" WITH (security_barrier = true) AS
SELECT
  lp.id AS path_id,
  lp.name,
  lp.status,
  lp.is_published,
  lp.created_at
FROM "public"."learning_path" lp
JOIN "query_api"."access_paths" ap ON ap.id = lp.id;--> statement-breakpoint

CREATE OR REPLACE VIEW "query_api"."path_members" WITH (security_barrier = true) AS
SELECT
  pm.learning_path_id AS path_id,
  pm.profile_id AS person_id,
  pm.status::text AS status,
  pm.progress_percent,
  pm.completed_course_count,
  pm.enrolled_at,
  pm.completed_at,
  pm.removed_at
FROM "public"."learning_path_member" pm
JOIN "query_api"."access_paths" ap ON ap.id = pm.learning_path_id
JOIN "query_api"."access_members" am ON am.profile_id = pm.profile_id;--> statement-breakpoint

ALTER VIEW "query_api"."access_courses" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."access_members" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."access_cohorts" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."access_paths" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."courses" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."people" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."submissions" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."sections" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."lessons" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."exercises" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."enrollments" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."lesson_completions" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."video_progress" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."attendance" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."certificates" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."course_completions" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."cohorts" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."cohort_courses" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."cohort_members" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."learning_paths" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."path_members" OWNER TO "cio_query_owner";--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA "query_api" FROM PUBLIC;--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA "query_api" TO "cio_query";--> statement-breakpoint
--> Exports run from the dashboard are recorded here; API and MCP exports go to automation_change_log.
CREATE TABLE IF NOT EXISTS "dashboard_data_export_audit" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action,
  "actor_profile_id" uuid REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action,
  "query_hash" varchar(64) NOT NULL,
  "row_count" integer NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_dashboard_data_export_audit_org_created_at" ON "dashboard_data_export_audit" USING btree ("organization_id","created_at");--> statement-breakpoint
--> Raise dynamically registered OAuth clients to today's scope list so they can request the data query scopes.
--> Existing consents and refresh tokens are not widened: data queries need an admin to reconnect and approve them.
UPDATE "oauth_client"
SET "scopes" = "scopes" || ARRAY(
  SELECT scope FROM unnest(ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write', 'organization:domain:write', 'learning_path:read', 'learning_path:write', 'webhook:subscription:read', 'webhook:subscription:write', 'data:read', 'data:read:pii', 'offline_access']::text[]) AS scope
  WHERE NOT scope = ANY("oauth_client"."scopes")
)
WHERE "scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write']::text[]
  AND NOT "scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write', 'organization:domain:write', 'learning_path:read', 'learning_path:write', 'webhook:subscription:read', 'webhook:subscription:write', 'data:read', 'data:read:pii', 'offline_access']::text[];
