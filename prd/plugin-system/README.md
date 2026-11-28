# Plugin Platform

Status: **approved direction, implementation in progress**

The platform foundation orders 1–8 are now represented in code: tenant-bound installation access,
the canonical capability registry and scope migration, hardened launch/bridge boundaries,
plugin isolation CI, immutable versioned artifacts, and typed hosted browser APIs for organization
profiles and members, courses and enrollments, lessons, exercises, progress, submissions, grades,
cohorts, analytics, certificates, and plugin storage. Planned scopes remain unavailable until their
full vertical slices satisfy the definition of done.

## Architecture

ClassroomIO plugins are independently versioned, installable applications with declarative
manifests. Plugin code must not depend on ClassroomIO source paths, private stores, internal API
clients, database queries, or session cookies.

The compatibility boundary consists of:

- the versioned plugin manifest;
- explicit permission scopes and installation grants;
- the public Plugin API and SDK;
- sandboxed iframe contributions or host-rendered declarative contributions;
- stable, host-owned contribution targets;
- typed hosted browser data APIs and host-managed settings and storage;
- immutable artifacts, installation lifecycle, revocation, audit, and data-retention controls.

First-party plugins use the same public contracts and security boundaries as third-party plugins.
Official status affects catalog presentation and review but does not bypass permissions, tenant
isolation, sandboxing, or authorization.

## Canonical documents

- [Public Plugin API v1](./public-plugin-api-v1.md) defines permission naming, the initial 30
  permission scopes, their SDK/API mappings, authorization rules, and the end-to-end delivery plan.
- [Official plugins](../../../plugins/README.md) documents the source layout and isolation
  rules for ClassroomIO-maintained plugins.
- [Certificate Studio porting plan](../../../plugins/certificate-studio/PORTING_PLAN.md)
  defines the first complex full-page plugin migration.
- [Official plugin UI and behavior parity](./official-plugin-ui-parity.md) records the donor-to-external
  audit, acceptance rules, remaining gaps, and delivery order for every official plugin.

## Plugin icons and images

A plugin may render any images, icons, fonts, or UI framework assets inside its sandboxed UI.
For a plugin image rendered by the ClassroomIO host (catalog entries, navigation, and declarative
host actions), the manifest declares a packaged artifact-relative icon:

```json
{
  "icon": { "resource": "assets/icon.svg" }
}
```

The host resolves that path only against the approved, immutable artifact for the installed plugin
version. It does not accept arbitrary remote image URLs. SVG, PNG, JPEG, and WebP are supported;
invalid or unavailable assets fall back to the generic plugin icon. Contributions can use the same
`icon` object when the host renders their navigation item or action.

## Non-negotiable boundaries

1. Every ClassroomIO data read, write, event subscription, and privileged host action requires a
   documented public contract and explicit grant.
2. Manifest declarations and hidden UI are not authorization. The server validates installation,
   organization, actor, scope, resource, and current plugin status. Contribution surfaces and bound
   resources are additionally validated for surface-bound operations.
3. Custom plugin UI runs in the plugin sandbox. The browser bridge provides UI-host services,
   surface context, and approved data capabilities. The dashboard host makes authenticated
   requests to `/plugins/installations/:installationId/data/*` and returns only authorized,
   field-filtered results; plugin code receives no ClassroomIO credentials.
4. Persistent plugin documents use the declared, namespaced host storage contract. A plugin-owned
   external service remains outside the core ClassroomIO database and API process.
5. Plugin code does not mount private routes in the ClassroomIO API and receives no ClassroomIO
   cookies, session tokens, or database credentials.
6. Core implementation details may change without breaking a conforming plugin.
7. A capability is not available merely because its scope name exists. It becomes active only after
   its complete hosted route, bridge and SDK contract, authorization, tests, documentation, and
   operational controls ship.

Official plugins may use local links to `@classroomio/*` boundary packages during development. The
published-dependency check rejects `file:`, `link:`, and `portal:` dependencies; the publishing
workflow must resolve those packages from packed or published artifacts.

## Local validation workflow

Set `PLUGIN_ARTIFACTS_PATH` in `apps/api/.env` to the absolute path of the official plugin
repository's `.plugin-artifacts` directory. Then run these commands from `plugins`:

```bash
pnpm run pack
CLASSROOMIO_DEV_TOKEN=<organization-api-key-with-plugin-development-scope> CLASSROOMIO_ORG_ID=<organization-id> pnpm seed
```

The seed command reads `CLASSROOMIO_DEV_TOKEN` and installs only into the requested organization.
The official plugin's normal `npm run dev` remains the Vite UI server; `seed` packages the selected
plugin and explicitly installs or updates it in that organization so the dashboard can be tested
with the packaged artifact.

The published-dependency check is a separate deployment gate:

Run the published-dependency check from the official plugin repository's release workflow.

It intentionally fails until the official plugin repository replaces local boundary-package links
with packed or published versions of the SDK, design package, and certificate kit. The normal
release isolation check continues to validate code boundaries while local links remain enabled for
first-party development.

Historical documents describing `definePlugin`, `defineEntity`, in-process Svelte components,
plugin-owned handlers mounted inside the core API, or a manifest-free architecture have been
removed because they contradict this model.
