# ClassroomIO Zapier app

The Zapier Platform CLI app behind ClassroomIO's Zapier integration. Production integration `App249119`; public listing at [zapier.com/apps/classroomio/integrations](https://zapier.com/apps/classroomio/integrations).

It ships 14 instant triggers on the webhooks platform and 13 actions on the public REST API. `scripts/build.mjs` bundles `src/` into `dist/index.js`; `scripts/package-app.mjs` stages that bundle with the app manifest and runs the CLI's `build`, `push` or `upload` against Zapier.

## Local development

Run commands from `apps/zapier` with Node 24 (the repository's `.nvmrc`) after `pnpm install` at the root:

- `pnpm use:staging`, `pnpm use:production` — write `.zapierapprc` from `ZAPIER_INTEGRATION_ID_STAGING` or `ZAPIER_INTEGRATION_ID_PRODUCTION`. The file is gitignored; **Publish Zapier app** writes it for the environment it pushes to.
- `pnpm test` — the vitest suite, against a mocked API.
- `pnpm typecheck` — typechecks the sources.
- `pnpm validate` — builds the bundle and runs `zapier-platform validate`.
- `pnpm zapier:lock` — updates `push-package-lock.json`. The build and push scripts install the uploaded package with `npm ci` from it, so run this after changing the `zapier-platform-core` version.

The app reads its configuration from Zapier's per-version environment, not from a local file. `.env.example` lists the variables: `CLIENT_ID` and `CLIENT_SECRET` (the OAuth client from `pnpm --filter @cio/db oauth:register-client`), `CIO_APP_ORIGIN`, `CIO_API_ORIGIN`, and optionally `CIO_OAUTH_TOKEN_ORIGIN`. Zapier copies them forward when a new version is created; `npx zapier-platform env:set <version> KEY=VALUE` changes them for one version. A missing origin fails the request with an error naming the variable.

## Release

1. If the release calls a new public API route, add a named entry to `ZAPIER_PUBLIC_API_ROUTES` in `packages/utils/src/constants/zapier.ts` and call it with `apiRoute('<name>', params)` from `src/lib/api.ts`, the only way the app builds a public API URL. The API refuses Zapier tokens on any route not listed. `oauth-zapier-reachability.test.ts` fails when an entry isn't a real route, isn't used by the app, or when app code builds a public API URL any other way. If it needs a new scope, add it to `ZAPIER_OAUTH_SCOPES` with a migration that raises the Zapier client's scope ceiling and widens existing full-access connections, as `0072_zapier_lesson_scopes` does.
2. Deploy the backend the release needs before publishing the app: merge and deploy the API and jobs changes, then run the database migration. For a scope-widening migration like `0072_zapier_lesson_scopes`, deploy the API with the Zapier route restriction and wait until every API instance runs it before the migration runs, and do not roll the API back below that gate while the widened scopes remain. Publishing or testing the app against the previous backend cannot succeed for a release that calls new routes or scopes.
3. Bump `version` in `package.json`. Patch for fixes, minor for new triggers, actions or fields, and major only for breaking changes, because Zapier cannot migrate users across a major version.
4. Add a `CHANGELOG.md` section headed with the new version. **Promote Zapier app** runs `zapier-platform promote --yes`, which refuses a version with no changelog section and posts the section as the public changelog.
5. Run **Publish Zapier app** with `staging` and test the pushed version.
6. Run **Publish Zapier app** with `production`. It pushes a private version; the workflow refuses when `package.json` still matches the live public version, so the bump in step 3 is what lets it through.
7. Test that private version in a Zap, with the reviewer test account below.
8. Run **Promote Zapier app** with the version. It runs Zapier's validation and marks the version public. Zapier migrates users automatically within a major version, so users on `1.x` move to the new version without any action. Published Zap templates move to the promoted version too, unless the change breaks them: removing or hiding a trigger or action a template uses, or changing its key input fields. The templates are listed in `prd/zapier/zap-templates.md`.

## If Zapier edited the version

Zapier blocks pushes while its own edits are ahead of ours. Run `npx zapier-platform pull` in `apps/zapier` to bring them in, then push again.

## Dashboard coupling

The dashboard's Zaps page embeds Zapier's Workflow Element with `PUBLIC_ZAPIER_EMBED_CLIENT_ID` and the ID of every ClassroomIO Zap template (`ZAPIER_TEMPLATE_IDS` in `packages/utils/src/constants/zapier.ts`). Zapier shows only the public ones, so moving a template between draft and public needs no dashboard change. **Create a Zap** opens Zapier's plain editor. Neither names an integration version, so promoting a version needs no dashboard change.

## Reviewer test account

Zapier re-tests public integrations, so keep the reviewer account working. Create the org with `pnpm --filter @cio/db db:create-org "Zapier Integration Testing" integration-testing@zapier.com ENTERPRISE zapier-integration-testing`; [`packages/db/README.md`](../../packages/db/README.md#dbcreate-org) covers the password and dry-run options.
