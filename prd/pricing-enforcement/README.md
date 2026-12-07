# Pricing Enforcement Plan

## Status

- Phases 1 to 3 (plan model, entitlement table, enforcing the limits) can start now. They do not need the Polar IDs.
- Phase 4 (payments) is built with placeholders and goes live when the Polar IDs arrive.
- A few smaller questions are still open in section 3, each with a default to follow.

## Date

- December 3, 2026

## 1. What was decided

From the boss:

1. Existing Early Adopters **keep their plan and everything they have now**. Nothing about `EARLY_ADOPTER` changes.
2. **No one can pay for Early Adopter any more.** It disappears from the payment modal (and every other purchase path).
3. `EARLY_ADOPTER` **stays in the code** and in the database. We never remove an org from it and never remove the plan.
4. Everyone on the **new pricing** gets the limits shown on the **new pricing page** enforced.
5. Polar product IDs for the new plans will be supplied later. **Work without them for now** (see phase 4).
6. **The free plan (`BASIC`) still exists and does not change.** It is shown on the pricing page, and the "Start for free" sign-up button stays. Free orgs keep today's limits (20 students and so on), except storage, which is now none.
7. **"Monthly active learners" is now "Maximum students".** It is the same thing the code already counts today: seat-holding student memberships (`countActiveStudents` in `packages/db/src/queries/organization/organization.ts`). No activity tracking is needed.
8. **Academies (workspaces) per plan: Starter 1, Growth 3, Scale 5, Enterprise unlimited.**
9. **"Admin seats" is renamed "Team members".** The number counts admins and tutors together, in any mix. A limit of 2 allows 1 admin and 1 tutor, or 2 admins, or 2 tutors.
10. **Early Adopter orgs see the upgrade cards in the payment modal.**
11. **There is no free trial on any plan**, Growth included. Do not build trial handling.

## 2. Where the new pricing lives

The new pricing page is **not on `main`**. It is on branch `feat/homepage-redesign-prototype` (PR #1598, "feat(prototypes): add homepage redesign"). The `classroomio` checkout is on that branch.

- Page: `apps/website/src/routes/pricing/+page.svelte`
- Plan data: `apps/website/src/lib/data/homepage-data.ts` (`CLOUD_PLANS`, `SELF_HOSTED_PLANS`)
- Prototype for reference: `prototypes/homepage-redesign/pricing.html`

The page currently on `main` still shows Basic / Early Adopter / Enterprise from `packages/utils/src/plans/data.ts`.

### New cloud plans

| | Starter | Growth (main plan) | Scale | Enterprise |
| --- | --- | --- | --- | --- |
| Price (monthly / yearly per month) | $78 / $39 | $158 / $79 | $380 / $190 | Custom, annual |
| Billed yearly | $468 | $948 | $2,280 | Contract |
| **Maximum students** | 200 | 1,000 | 5,000 | Above 5,000 |
| **Team members** (admins and tutors combined) | 2 | 5 | 15 | Unlimited |
| **Academies (workspaces)** | 1 | 3 | 5 | Unlimited |
| Courses, video streaming | Unlimited | Unlimited | Unlimited | Unlimited |
| AI tokens / month | 3M | 5M | 10M | Custom |
| Included storage (marked "Proposed") | 25 GB | 250 GB | 1 TB | Custom |
| Custom branding, branded certificates | Yes | Yes | Yes | Yes |
| All quiz question types, multi-language, MCP, video transcription and AI assistant | Yes | Yes | Yes | Yes |
| Custom domain with SSL | No | Yes | Yes | Yes |
| Remove ClassroomIO branding | No | Yes | Yes | Yes |
| REST API, webhooks, Zapier | No | Yes | Yes | Yes |
| Verifiable certificates | No | Yes | Yes | Yes |
| Learning paths with prerequisites | No | Yes | Yes | Yes |
| Organisation-level enrolment | No | Yes | Yes | Yes |
| Advanced certification programmes | No | No | Yes | Yes |
| Higher API rate limits, webhook delivery log | No | No | Yes | Yes |
| Native CRM integration, sandbox environment | No | No | Yes | Yes |
| SSO (OIDC) and SCIM, audit logs and SLA | No | No | No | Yes |
| SCORM / xAPI, custom data residency | No | No | No | Yes |
| Free migration from any platform | No | Yes | Yes | Yes |

Self-hosted tiers (Community free, Self-hosted License $1,999/yr, Enterprise $6,000+/yr) are licence-key based and **out of scope** unless the boss says otherwise.

### Page copy that must change

The page was written before decisions 7 to 9, so fix these on the page (and in `pricing.md`, `llms.txt` and the FAQ):

- Every "monthly active learners" becomes "maximum students": the plan chips, the "Usage" row in the compare table, and the hero line "You pay for active learners, not sign-ups".
- Every "admin seats" becomes "team members": the plan feature lists and the "Admin seats" row in the compare table.
- The "Multiple academies" row in the compare table says "Not included" for Starter, which now matches (Starter has 1 academy). Add the counts (1 / 3 / 5 / Unlimited) so the page states the limit.
- The FAQ still says "The Early Adopter plan is $35 a month..." and "Your domain, logo and colors come with the $35 plan". Rewrite for the new plans.

## 3. Open questions

Resolved questions are in section 1. For everything below, **use the stated default**. It was approved on December 3, 2026 and stands until the boss says otherwise. Question 8 (trial) is closed: there is no trial.

1. **Do pending invites count as team members?** _Default: yes, so an org cannot invite past its limit and then have invites accepted over it._
2. **Does the org owner count?** _Default: yes. The owner is an admin, so on Starter (2 team members) the owner is 1 of the 2._
3. **API rate limits for Growth and Scale.** Starter has no API. _Default: reuse today's Early Adopter limits (60 reads / 20 writes per minute, 5 keys) for Growth and today's Enterprise limits (180 / 60, 25 keys) for Scale._
4. **What happens when an Early Adopter org buys a new plan?** They would lose Early Adopter perks Starter does not have (custom domain, API, 10K students). _Default: show a confirmation that Early Adopter benefits end on switching, and end the old Early Adopter subscription in Polar so they are not billed twice (see phase 4)._
5. **Features that do not exist on `main`:** verifiable certificates, learning paths, advanced certification programmes, native CRM, sandbox, SCIM, audit logs, SCORM/xAPI, webhook delivery log, org-level enrolment. _Default: do not build gates now. Each feature ships with its own plan gate, using the entitlement table from phase 2._ Learning paths have since landed on `main` and are gated: Early Adopter, Growth, Scale and Enterprise can create and edit paths; Free and Starter cannot.
6. **Storage** is enforced. A new upload that would take the org past its plan's storage fails with 403 `STORAGE_LIMIT_REACHED`; orgs already over keep their media. Early Adopter gets 50 GB; Free gets none, so Free uploads fail with 403 `STORAGE_LIMIT_REACHED`.
7. **Over-limit behaviour.** An org already above its limit (for example 5 team members on Starter, or 250 students). _Default: block new additions only, never remove existing people. This is how the student limit already works._
8. **Growth 14-day trial in Polar.** Dropped: no plan has a free trial (decision 11).
9. **Interim modal until the Polar IDs arrive.** If Early Adopter leaves the modal before the new plans can be bought, nobody can pay at all. _Done: the modal already shows the Starter, Growth, Scale and Enterprise cards. Plans without a Polar product ID show **Available soon** until the IDs are filled in._
10. **Timing.** The Early Adopter offer ends `2026-12-04` (`packages/utils/src/plans/early-adopter-offer.ts`). Done: `/api/polar/lock-in` no longer creates checkouts and redirects to `/pricing?checkout=unavailable`. Claims for past purchases still work.

## 4. Architecture decision

Do not just add three enum values and patch call sites. Plan checks are spread across roughly 45 files, and many are shaped like "free vs not free":

- `isFreePlan` and `planName !== BASIC` in the dashboard (teams, domains, video upload, certificates, powered-by, auth settings, and more).
- `planName !== PLAN.BASIC` in `apps/api/src/services/org/domain.ts` and `certificate-plan.ts`.
- "EARLY_ADOPTER or ENTERPRISE" lists in `packages/utils/src/plans/public-api.ts` and `auth-settings.ts`.

If a new `STARTER` plan is simply "not BASIC", it silently gets custom domain, no branding and everything else it must not have. If `GROWTH` is not in the "EA or ENT" lists, it is denied the API it pays for.

So: build **one entitlement table** (the existing `prd/pricing-improvements` PRD proposes exactly this) and make every gate read it.

## 5. Execution plan

Split into separate PRs. **Only one PR may add a migration** (repo rule), so it is PR 1.

### Phase 1: plan model (PR 1, no behaviour change)

- Add `STARTER`, `GROWTH`, `SCALE` to the `plan` pgEnum in `packages/db/src/schema.ts` and the `PLAN` constant in `packages/utils/src/plans/constants.ts`; add `PLAN_NAMES` entries.
- One migration (`ALTER TYPE "PLAN" ADD VALUE`). Check its `when` is later than every migration on `main` (see CLAUDE.md "Database migrations").
- Update Zod enums that list plan names (`packages/utils/src/validation/organization/organization.ts`, `widget.ts`) and DB seeds (`packages/db/src/utils/seed/organizationPlan.ts`, `scripts/seed.ts`) so each new plan has a seeded test org.
- **Keep `EARLY_ADOPTER` and `BASIC` everywhere.** Do not delete them from the enum, constants, seeds or tests.

### Phase 2: entitlement table (PR 2, no behaviour change for existing plans)

- Create `packages/utils/src/plans/entitlements.ts`: per plan, numeric limits (students, team members, academies, AI tokens, API keys and rate limits, templates) and yes/no features (custom domain, remove branding, public API/webhooks/Zapier, verifiable certificates, learning paths, SSO, and so on). Unlimited is `Infinity`, converted to `null` for JSON by `toResourceUsage` in `packages/utils/src/plans/limits.ts`.
- Fill `EARLY_ADOPTER` with a frozen snapshot of today's values (students 10,000, templates 25, 1 academy, 3M tokens, 5 API keys at 60 reads / 20 writes per minute, custom domain, custom branding, certificates, video upload, public API, basic auth settings, unlimited team members). Fill `BASIC` and `ENTERPRISE` from today's code the same way. `BASIC` keeps its current behaviour of not being able to invite team members.
- Add a **snapshot test that fails if any Early Adopter value changes.** This is the guard for the boss's "nothing about Early Adopter changes".
- Migrate the existing gates onto it: `constants.ts` (students, templates, workspaces), `limits.ts`, `public-api.ts`, `auth-settings.ts`, `automation.ts`, `license/plan-features.ts`, `packages/core/src/services/agent/usage.ts` (AI tokens), `certificate-plan.ts`, `org/domain.ts`, `organization/sso.ts`, `account/workspaces.ts`, `webhook/webhook.ts`, and the dashboard `isFreePlan`-style gates (start from `apps/dashboard/src/lib/utils/store/org.ts`). Replace "is free" with "has feature X".
- Done when the old tests still pass unchanged for BASIC, EA and ENTERPRISE.

### Phase 3: new limits and gates (PR 3)

Fill the `STARTER`, `GROWTH`, `SCALE` entries from section 2 and enforce what is not enforced today:

| Limit | Today | Work |
| --- | --- | --- |
| Maximum students | Enforced by `checkStudentCapacity` / `assertStudentCapacityOrThrow` | Read from the table: 200 / 1,000 / 5,000. Same counting as today. Milestone emails (50%, 100%) already exist. |
| Team members | **UI only** (`isFreePlan` in `teams.svelte`); I found no API-side limit | New `assertTeamMemberCapacity` in the team invite, invite-accept and role-change services, counting ADMIN and TUTOR members together (plus pending invites, question 1), with a query in `packages/db/src/queries/`. Lock the org row like `lockOrganizationForStudentCapacity` does so two invites cannot both slip under the limit. Same limit through `/public-api/v1` and the MCP `invite_team_members` / `update_team_member` tools. Rename "admin seats" to "team members" in code, translations and docs. |
| Academies | Enterprise only (`canCreateWorkspaces`, allowance 4) | Starter 1, Growth 3, Scale 5, Enterprise unlimited (raises existing Enterprise from 4). `BASIC` and `EARLY_ADOPTER` stay at 1. Replace `canCreateWorkspaces` ("is Enterprise") with "allowance is more than 1". The allowance counts the first academy. The grace-period job in `account/grace.ts` and the read-only middleware must use the same table and cope with an unlimited allowance. |
| AI tokens | Enforced in `usage.ts` (BASIC 500K, EA 3M, ENT 15M) | Add 3M / 5M / 10M. Keep EA at 3M, ENT as is unless told. |
| REST API, webhooks, Zapier | Gated to EA or ENT | Growth and above; Starter denied. Rate limits per tier in `automation.ts` (question 3). |
| Custom domain, remove branding | Anything not BASIC | Growth and above. |
| Learning paths | Landed on `main` ungated | Gated: Early Adopter, Growth, Scale, Enterprise. Create, edit, add and reorder courses are blocked on Free and Starter (`apps/api/src/services/learning-path/plan.ts`). |
| Verifiable certificates | Not on `main` | Gate when the feature lands (question 5). |

For every limit shown in the dashboard (usage meters in the account payload from `getAccountData`), expose the same fields through the public API organization response and the MCP org tools, per the dashboard/API/MCP parity rule in CLAUDE.md. Add the `apps/api/src/middlewares/v1-mcp-usage.ts` mapping, tests for all three surfaces, and update `apps/docs/content/docs/api/` and the MCP docs.

### Phase 4: payments and Polar (PR 4, built without the IDs)

The Polar IDs are not available yet, so build everything with **empty placeholders** and fill them in when they arrive.

- **Product map.** Add a single map of Polar product ID to `{ plan, interval }` in `packages/utils/src/plans/`, with the six slots (Starter, Growth, Scale, each monthly and yearly) left empty. Keep the two old Early Adopter product IDs in a separate **legacy** list.
- **Plans without an ID cannot be bought.** The subscribe route and the modal must treat an empty ID as "not purchasable" (button disabled), so nothing breaks while IDs are missing. Filling in the IDs is the only change needed to go live.
- **`apps/dashboard/src/routes/api/polar/subscribe/+server.ts`.** Build `SUBSCRIPTION_PRODUCT_IDS` from the new map only. The legacy EA IDs are rejected, so Early Adopter cannot be bought. (Today the set comes from `PLANS[...].CTA.PRODUCT_ID`.)
- **`apps/dashboard/src/routes/api/polar/webhook/+server.ts`.** `getOrgPlanData` hardcodes `planName: PLAN.EARLY_ADOPTER`. Resolve the plan from the subscription's product ID using the new map plus the legacy list, so **renewals, past-due and revocations of existing EA subscriptions keep working**. Unknown product: log and skip, never default to a plan.
- **Plan changes.** `organization_plan` has a unique `subscriptionId` and `getActiveOrganizationPlan` returns the first active row. Check what happens when an org moves between plans (new subscription or an update on the same one) so two rows are never active at once. This includes an Early Adopter org buying a new plan (question 4): the old Early Adopter subscription must end so they are not billed twice. Add a DB-backed test.
- **Pay-first checkout.** `apps/dashboard/src/routes/api/polar/lock-in/+server.ts` stops creating checkouts (return a clear "no longer available" response and redirect the website CTA). **Keep the claim system** (`early-adopter-claim.ts`, `/claim/[token]`, claim emails, `early_adopter_claim` table) so anyone who already paid can still claim their plan.
- Once IDs exist, archive the old EA products in Polar so no direct link works. Verify first that archiving does not affect existing subscriptions.

### Phase 5: dashboard UI (same PR as 4 or PR 5)

- `apps/dashboard/src/lib/features/ui/upgrade-modal.svelte`: show Starter, Growth, Scale and Enterprise from the new plan data; remove Early Adopter and `EarlyAdopterCallout` from the cards. **Early Adopter orgs see the cards too** (decision 10), with the confirmation from question 4. Do not merge this to production before the IDs are filled (question 9).
- Org store (`store/org.ts`), billing page and `upgrade-lock.svelte`: show the correct plan name and "legacy" wording for EA orgs; upgrade locks name the plan that unlocks the feature. Show "students", "team members" and "academies" usage meters.
- Strings go in `apps/dashboard/src/lib/utils/translations/en.json`, then `cd apps/dashboard && pnpm translate` and check `{}` placeholders survived.
- Keep one source of truth: the website new page reads `CLOUD_PLANS` from `homepage-data.ts` while the modal reads `PLANS` from `packages/utils`. Move the new plan data into `packages/utils/src/plans/data.ts` so the website and the modal cannot drift.

### Phase 6: website, docs, copy

- Land the new pricing page (it lives in PR #1598 with the homepage redesign; confirm whether that ships first).
- Apply the copy changes listed at the end of section 2.
- Update `apps/website/src/routes/pricing.md` and any `llms.txt` pricing mentions.
- Docs, help center and READMEs that mention Early Adopter, plan limits, "active learners" or "admin seats". CLAUDE.md requires a fact-check sub agent per commit (`skills/stage-and-commit/SKILL.md`, step 4).

### Phase 7: tests and rollout

- Unit: entitlement table per plan, EA snapshot, product-ID mapping.
- API: one test per gate per plan (allowed and denied), including public API and MCP.
- DB-backed: team-member capacity under concurrency with a mixed admin and tutor count, academy count per plan, plan switch leaves one active plan.
- Manual in Polar sandbox once IDs exist: buy each plan monthly and yearly, upgrade (including from Early Adopter), cancel, past-due.
- Ship order: migration, then API and webhook, then dashboard, then website. Verification commands are in CLAUDE.md ("Verification before commit/PR").

## 6. Suggested split for agents

- PR 1 and PR 2 are sequential and touch shared files; one agent.
- After PR 2: team-member, academy and AI-token limits (PR 3) and payments plus modal (PR 4) touch different files and can run in parallel.
- Website copy (phase 6) can run any time after the plan data move.
