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
GRANT SELECT ON TABLE
  "public"."course",
  "public"."group",
  "public"."groupmember",
  "public"."organizationmember",
  "public"."role",
  "public"."submission",
  "public"."submissionstatus"
TO "cio_query_owner";--> statement-breakpoint
GRANT SELECT ("id", "fullname", "email", "avatar_url") ON TABLE "public"."profile" TO "cio_query_owner";--> statement-breakpoint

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

ALTER VIEW "query_api"."access_courses" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."access_members" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."courses" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."people" OWNER TO "cio_query_owner";--> statement-breakpoint
ALTER VIEW "query_api"."submissions" OWNER TO "cio_query_owner";--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA "query_api" FROM PUBLIC;--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA "query_api" TO "cio_query";
