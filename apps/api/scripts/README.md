# OpenAPI Spec Generator Script

This script generates the OpenAPI specification for the public API routes only and optionally uploads it to a Cloudflare R2 bucket.

## Usage

### Generate and Upload OpenAPI spec

```bash
pnpm run upload:openapi
```

### Direct script usage

```bash
tsx scripts/upload-openapi-spec.ts
```

## Examples

```bash
# Write the spec into apps/docs without uploading
pnpm upload:openapi --docs
```

## Environment Variables

For R2 upload functionality, set these environment variables:

```bash
CLOUDFLARE_ACCESS_KEY=your_access_key
CLOUDFLARE_SECRET_ACCESS_KEY=your_secret_key
CLOUDFLARE_ACCOUNT_ID=your_account_id
```

Optional — purge Cloudflare CDN cache for `api.cdn.clsrio.com` (after R2 upload):

```bash
CLOUDFLARE_API_TOKEN=your_api_token   # Zone → Cache Purge → Purge
CLOUDFLARE_ZONE_ID=your_zone_id
OPENAPI_SKIP_CDN_PURGE=1              # skip purge when set
```

## Output

The script will:

1. **Generate** the OpenAPI specification from your Hono app routes
2. **Filter** the output to `/public-api/v1/*`
3. **Save locally** to `dist/openapi/public-api/openapi.json`
4. **Upload to R2** (if credentials provided):
   - `openapi/public-api/openapi-YYYY-MM-DD.json` (dated version)
   - `openapi/public-api/openapi-latest.json` (latest version)
5. **Purge Cloudflare CDN** (if `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ZONE_ID` are set) for both public URLs, after upload

## GitHub Action Integration

This script is integrated with a GitHub Action that automatically generates and uploads the OpenAPI spec on code changes.

### Automatic Workflow

The GitHub Action runs on:

- **Push to main** - Automatically uploads to R2
- **Pull Requests** - Generates spec for review (no upload)
- **Manual dispatch** - Allows manual triggering with custom parameters

### Setup

1. **Required secrets:**
   - `CLOUDFLARE_ACCESS_KEY`
   - `CLOUDFLARE_SECRET_ACCESS_KEY`
   - `CLOUDFLARE_ACCOUNT_ID`

2. **Optional secrets** (CDN cache purge for `api.cdn.clsrio.com`):
   - `CLOUDFLARE_API_TOKEN`
   - `CLOUDFLARE_ZONE_ID`

## Features

- ✅ Automatic OpenAPI spec generation from Hono routes
- ✅ Local file generation for development
- ✅ Cloudflare R2 upload with versioning
- ✅ Optional Cloudflare CDN cache purge (after upload)
- ✅ GitHub Action integration
- ✅ Environment-specific deployments
- ✅ PR previews and artifacts
- ✅ Error handling and logging
- ✅ CLI help with `--help` flag

# Claim email-only memberships

`claim-email-only-memberships.ts` links email-only course, cohort and program rows to the active joined organization member with the same email, when that member's email is verified. It runs the same claim step as the accept, SSO and token sign-in, and join paths: a row the profile already has wins and the email-only duplicate is dropped, claimed cohort students are enrolled in the cohort's courses, and compliance records are created through the shared compliance service. It does not accept invitations and sends no webhooks or emails. Rows with no active joined member for their email are reported as pending and left alone. That covers people who have not joined yet, whose rows are linked when they join and prove the email is theirs (a verified address, the organization's SSO, a signed token or their own email invite), members whose email is not verified yet, and archived members. The script loads `apps/api/.env`, so run it with the API's database settings in place.

Dry run (counts claimable and pending rows; changes nothing):

```bash
pnpm --filter @cio/api claim:email-only-memberships
```

Apply, optionally for one organization:

```bash
pnpm --filter @cio/api claim:email-only-memberships -- --execute
pnpm --filter @cio/api claim:email-only-memberships -- --execute --org=<orgId>
```

Only members that still have claimable rows are visited, in batches of 500, with progress printed about every 30 seconds. A member archived or relinked after their batch was read is skipped and counted as skipped (no longer active) in the summary. Re-running is safe and finds nothing to do. Run it once in production after deploying the invites-and-membership changes.

# Knowledge Base demo seed

`seed-kb-demo.ts` fills the local `udemy-test` organization with Knowledge Base demo data for walkthroughs and screenshots. It calls the real KB services and runs the real Confluence sync engine against an in-memory connector, so no Atlassian account or network access is needed.

```bash
pnpm --filter @cio/db db:setup:seed
pnpm --filter @cio/api seed:kb-demo
```

It creates four spaces (Team handbook, Help center, Student handbook and a Confluence-synced Field Operations space), pages with owners, drafts, verified and expired pages, links, a comment thread, feedback, a deleted page in Trash, a Confluence source with three runs, help site settings, and a published course, Customer Support Academy, whose lessons cite KB pages (including citations whose page has changed since). Run it on a freshly seeded database. If the demo pages already exist it prints a message and changes nothing.

To seed another organization, such as a staging org, set `KB_DEMO_ORG_ID`, `KB_DEMO_ORG_SITE` (the organization's site name) and `KB_DEMO_ADMIN_ID` (a profile that is an admin of that organization). Optionally set `KB_DEMO_HELP_PATH` (default `help`) and `KB_DEMO_HELP_NAME` (default `Udemy Test Help Center`) for the help site address.

```bash
KB_DEMO_ORG_ID=<org id> KB_DEMO_ORG_SITE=<site name> KB_DEMO_ADMIN_ID=<admin profile id> \
  KB_DEMO_HELP_PATH=help KB_DEMO_HELP_NAME="Acme Help Center" pnpm --filter @cio/api seed:kb-demo
```

The script stops unless the help path is valid, the site name matches the organization and the profile is one of its admins. It creates the Team handbook (team), Help center (anyone) and Student handbook (members) spaces. It reuses a space that already has one of those names, and stops if that space's visibility differs. It skips the parts that need the local demo users: their member roles, page owners, the comment thread and the attributed edit. It also gives the course the slug `customer-support-academy-<site name>`. Existing rows are not changed apart from the organization's help site settings, which it overwrites.

## Help center content

`seed-kb-help-center.ts` writes a full help center into the same organization: seven Help center topics (Getting started, Taking courses, Certificates, Billing and payments, Account and security, Troubleshooting, Learning with your team) with five to nine articles each, a Support operations section in the Team handbook and a Student handbook essentials section. Articles mix text with callouts, tables and FAQs, YouTube videos, product screenshots, Unsplash photos, charts and step-by-step process blocks. The content lives in `scripts/kb-help-center/content/`, one file per topic, and the screenshots in `scripts/kb-help-center/screenshots/`.

```bash
pnpm --filter @cio/api seed:kb-help-center
```

It targets an organization with the same `KB_DEMO_ORG_ID`, `KB_DEMO_ORG_SITE` and `KB_DEMO_ADMIN_ID` variables as `seed:kb-demo`, and the local `udemy-test` organization when they are unset. It needs object storage (the `OBJECT_STORAGE_*` or `CLOUDFLARE_*` variables with a media public URL), because it uploads each screenshot to the media bucket under a content-addressed key and adds it to the media library.

You can run it again at any time. Each topic and article adopts the existing page in its space with the same title, or with one of the older titles it lists, and replaces that page's blocks, cover, icon, owner, tags, verification and status, so page ids, links, reader feedback and analytics are kept. Reader feedback is topped up to the counts in the content, and the daily views for the seven days before today are set from each page's weekly number, replacing any views already recorded for those days. Afterwards, older copies of Help center articles in any of the three spaces go to the Trash, with their lesson citations moved to the page that replaces them, and any other top-level Help center page moves to the Team handbook. It creates any missing tags (in a Knowledge Base tag group) and adds the screenshots to the media library; apart from those, the lesson citations it moves and the spaces it may create, nothing outside the three demo spaces is changed. Page owners fall back to the admin when the named owner is not an admin or tutor of the organization.

# Knowledge Base heading id backfill

`backfill-kb-heading-ids.ts` gives every heading on Knowledge Base pages a stable `data-toc-id`, so a link to a section keeps working after the heading is renamed. Text saved through the editor, the API, imports and templates gets these ids when it is saved; the backfill covers text saved before that. Headings that already have an id keep it. Anchor ids are not part of citation fingerprints, so no cited page is marked as changed. The script loads `apps/api/.env`.

```bash
pnpm --filter @cio/api backfill:kb-heading-ids              # dry run: counts the blocks it would change
pnpm --filter @cio/api backfill:kb-heading-ids -- --execute # apply
```

Re-running is safe and finds nothing to do.

# Knowledge Base welcome page refresh

`refresh-kb-welcome-page.ts` moves each organization's "Why use the ClassroomIO Knowledge Base" welcome page to the current template. It changes a page only while its body still equals an earlier version of the template, apart from heading ids. A page someone edited, extended or emptied is left alone, and so is a page edited while the script runs. The page keeps its title, icon, cover and heading ids, so links to its sections keep working. Deleted welcome pages are skipped. The script loads `apps/api/.env`.

```bash
pnpm --filter @cio/api refresh:kb-welcome-page              # dry run: counts the pages it would refresh
pnpm --filter @cio/api refresh:kb-welcome-page -- --execute # apply
```

Re-running is safe and finds nothing to do. When the welcome template changes again, add the version it replaces to `apps/api/src/services/kb/welcome-previous-templates.ts`.
