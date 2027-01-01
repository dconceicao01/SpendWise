# SpendWise — AI project handoff

## Start here

SpendWise is a multilingual personal and shared budgeting application. It tracks **virtual amounts for guidance only**. It does not hold or move money, provide financial advice, or initiate payments. It can read a person's own bank account, read-only, and nothing it reads counts until confirmed (`docs/bank-connection.md`).

- Repository: https://github.com/dconceicao01/SpendWise
- Integration branch: `develop`. Production branch: `main`.
- Snapshot inspected: `develop` at `534a5703f8440f122ddfbe4f14596057ed70f9b0` (merge of PR #78). Recheck the branch and open PRs before making changes.
- Web staging: https://spendwise-web-staging.vercel.app
- API staging: https://spendwise-api-staging.vercel.app
- Supabase staging: separate project in Paris (EU). Use synthetic data only. The project was replaced on 28 December 2026, because the login that owned the previous one was lost; see `docs/move-supabase-project.md`. All migrations up to `20261224234500_personal_debts.sql` are applied there.
- Product backlog: [Slack MVP list](https://dcorggrupo.slack.com/lists/T0CLPGK1GG0/F0CKQ0T30A1). Access requires the user's connected Slack account.

The product owner communicates in European Portuguese. Respond in Portuguese unless asked otherwise. Keep the product UI bilingual (PT/EN), including new labels, validation, accessibility text and empty/error states. Ask the owner before major product, architectural, privacy, security, provider or functional decisions. Routine implementation and testing can proceed autonomously. Give concise progress updates and release-note-style summaries.

## Project links and tools

### Project dashboards

| Tool | Link | Use |
|---|---|---|
| GitHub repository | [SpendWise](https://github.com/dconceicao01/SpendWise) | Source of truth, branches, issues and code |
| GitHub develop | [develop](https://github.com/dconceicao01/SpendWise/tree/develop) | Integration branch |
| GitHub pull requests | [PRs](https://github.com/dconceicao01/SpendWise/pulls) | Review and human approval |
| GitHub Actions | [CI and workflows](https://github.com/dconceicao01/SpendWise/actions) | CI, smoke checks and backup workflows |
| GitHub environments | [Environments](https://github.com/dconceicao01/SpendWise/settings/environments) | Restricted staging/production configuration |
| Slack backlog | [SpendWise MVP list](https://dcorggrupo.slack.com/lists/T0CLPGK1GG0/F0CKQ0T30A1) | Product tasks and agent ownership |
| Slack workspace | [dcorggrupo](https://dcorggrupo.slack.com/) | Team communication |
| Vercel team | [dcorg](https://vercel.com/dcorg) | Deployment management |
| Vercel web | [spendwise-web](https://vercel.com/dcorg/spendwise-web) | Web deployments and settings |
| Vercel API | [spendwise-api](https://vercel.com/dcorg/spendwise-api) | API deployments and settings |
| Vercel API logs | [Runtime logs](https://vercel.com/dcorg/spendwise-api/logs) | Request diagnosis |
| Supabase staging | [spendwise-staging](https://supabase.com/dashboard/project/eehqrjkjurpmvodnrkfh) | Auth, SQL, migrations and logs |
| Supabase staging logs | [Logs Explorer](https://supabase.com/dashboard/project/eehqrjkjurpmvodnrkfh/logs/explorer) | Database and API diagnostics |
| Expo / EAS | [Expo dashboard](https://expo.dev/) | Mobile builds and project management; sign in to see the project |
| Web staging | [SpendWise web](https://spendwise-web-staging.vercel.app) | Manual acceptance testing |
| API staging | [SpendWise API](https://spendwise-api-staging.vercel.app) | Backend endpoint |

### Supporting tools

| Tool | Link | Use |
|---|---|---|
| Brevo | [Brevo account](https://app.brevo.com/) | Transactional SMTP for Supabase Auth when configured |
| Docker | [Docker Desktop](https://www.docker.com/products/docker-desktop/) | Local Supabase and backend container builds |
| Supabase CLI | [CLI documentation](https://supabase.com/docs/reference/cli/introduction) | Local development and versioned migrations |
| Expo EAS | [EAS Build](https://docs.expo.dev/build/introduction/) | Android/iOS builds |
| Playwright | [Playwright](https://playwright.dev/) | Browser and accessibility tests |
| Ollama | [Ollama](https://ollama.com/) | Optional local model server. The owner previously supplied `http://127.0.0.1:11434/v1`; availability depends on the machine. Local models are not automatically connected to Codex agents. |
| Lovable | [Lovable](https://lovable.dev/) | Optional prototyping only; not the source of truth or backend host |
| Cloudflare R2 | [R2 dashboard](https://dash.cloudflare.com/?to=/:account/r2) | Planned EU backup storage; confirm configuration before relying on it |

All private dashboards require appropriate access. Never put passwords, API keys, OTPs, database connection strings or access tokens in this handoff. Obtain credentials through the authorized provider or secret manager. A link does not grant access.

## Repository map and stack

| Location | Purpose |
|---|---|
| `frontend/` | Universal Expo / React Native / TypeScript app for web, Android and iOS, using Expo Router, i18next/react-i18next and Supabase Auth. Platform-specific adaptations are expected. Node 24, pnpm 12.20.0 as pinned in package.json. |
| `backend/` | Java 21, Spring Boot 4.2.x, Maven Wrapper, Spring Security resource server, REST/OpenAPI. See pom.xml for actual versions. Docker image for deployment. |
| `Database/` | Supabase CLI configuration, versioned SQL migrations and pgTAP tests. PostgreSQL with RLS and restricted RPCs. |
| `.github/workflows/` | CI, staging smoke checks and backup automation. Review individual workflow activation and environment settings. |
| `docs/` | Architecture, ADRs, privacy/security, operational runbooks, mobile builds, trips, MFA, staging and workflow documentation. |
| `scripts/` | Operational checks and supporting scripts. |

Read `README.md`, `docs/architecture.md`, `docs/workflow.md`, `docs/privacy-security.md`, `docs/trips.md`, `docs/mfa.md`, `docs/staging-smoke.md`, `docs/mobile-builds.md`, `docs/disaster-recovery.md` and `docs/production-readiness.md` on the current branch. Documentation is in Portuguese. The repository is the source of truth for implementation; verify claims against code and deployed environments.

## Architecture and security

1. Supabase Auth handles registration, login, password recovery, sessions, Google sign-in and optional TOTP MFA. Apple login was deliberately removed. Email delivery uses Brevo SMTP when configured. OAuth and email redirects must match the environment and app routes.
2. The app sends its access JWT to Spring over HTTPS. Spring validates signature via JWKS and issuer, expiry and authenticated audience. It forwards the original JWT to Supabase Data API with the publishable key. Authorization is enforced by domain checks, RLS and narrowly scoped RPCs.
3. Use `auth.uid()` / validated JWT subject for identity. Never trust a user ID supplied by the client as proof of identity. Never expose a secret/service-role key to the app. A server-only Supabase secret is used only for the restricted Auth Admin account-deletion flow and to store what a bank reports (`docs/bank-connection.md`).
4. On mobile, session storage uses Expo SecureStore; web uses sessionStorage. Protect against XSS and keep CSP and dependency controls intact. Never log tokens, OTPs, profile data or budget payloads.
5. Verified TOTP factors require AAL2 for protected data/RPCs. Accounts without a verified factor can use AAL1. Do not disable RLS or MFA to work around errors. Privileged functions need fixed search_path, explicit grants, identity and authorization checks, and negative tests.
6. Privacy by design, data minimization, exports, correction and deletion are product requirements. Shared history is pseudonymized on account deletion; transfer ownership first where required. Documentation is engineering guidance, not legal certification. Legal bases, notices, retention, subprocessors, transfers and production readiness require human review.

## Product rules and implemented areas

### Budgets and periods

- Individual or shared budgets, one fixed currency per budget. Shared income feeds a common pool. Roles are OWNER, CONTRIBUTOR and VIEWER. Owners manage settings/membership; contributors can record permitted movements; viewers read.
- Users define categories and percentages totaling 100%. Activating a new allocation creates an immutable version. Income uses the version active **when recorded**, even for a past effective date, and stores allocation snapshots. Historical records retain their original allocations.
- Periods use a user-selected start anchor and weekly, 14-day, monthly, 2/3/6-month or annual frequency. End date is optional and editable. Daily jobs materialize periods and then recurring income. Positive and negative balances never roll forward. Annual statistics aggregate by effective movement date.
- Budgets can be edited, archived and restored with permissions. Shared budget archiving is OWNER-only and preserves history. Currency stays fixed. Category changes preserve historical identity.
- Invitations are single-use, time-limited, hashed, and rate-limited. Never expose other members' private profile data.

### Movements and dashboard

- One-off and recurring virtual income; schedules are user-configured. Short months can use the last day or skip the month. Loss of write permission pauses schedules. Occurrences without a matching period remain pending.
- Recurring expenses (rent, bills) follow the same rules, with a category and label. Dates that pass while paused are not recorded. They need migration `20261224220500_recurring_expenses.sql`; where it is not applied, the app hides the option.
- Expenses require a category and a reusable label. Labels are scoped to a budget/category; older expenses use an unclassified label until corrected. An optional invoice workflow records requested/not requested and supplier NIPC when requested. This is tracking, not fiscal filing.
- In shared budgets an expense is paid from the shared pot or by a member and split between members. Balances, suggested payments and recorded settlements are described in `docs/shared-balances.md`. They need migration `20261224223000_budget_settlements.sql`; where it is not applied, the API reports the feature as unavailable and the app hides it.
- Debts are a private list of money lent and borrowed, separate from budgets and statistics, grouped by person (a name, never an account), described in `docs/personal-debts.md`. They need migrations `20261224234500_personal_debts.sql` and `20261228200000_debt_people.sql`; where one is not applied, the API reports the feature as unavailable and the app hides it.
- Bank connections (`features/bank`, `api/bank`) read the person's own accounts through Enable Banking and suggest entries in a private list. Only accounts in `private.bank_access` can use them. They need migration `20261230120000_bank_connections.sql` and server keys; without either, the app hides the feature. See `docs/bank-connection.md`.
- Corrections are auditable adjustments in the original period, preserving the original record and effective date.
- Home shows only what is left to spend, what is owed on each side, the three categories that need most attention and the latest movements. Statistics open with the period against the one before it, up to the same day while it is going on, then the last six periods (tapping one selects it), the categories that changed most, spending by category and label, the three biggest expenses and the annual summary. Expenses recorded by a schedule count as fixed costs and stay out of the daily average. They need migration `20261229220000_budget_statistics_overview.sql`, applied before the API is deployed. Use charts with clear periods and accessible text equivalents. Detail screens preserve the selected budget and navigation context.
- The menu is the same on phones and computers: Home, Activity, Add, Statistics and More. Everything is recorded with Add; Activity is only the list. Less used screens (settling up, debts, members, savings, recurring payments, invoices, categories, balance corrections) are listed in More, and the budget is changed from its name at the top. Screens are not routes: `lib/use-browser-history` records them in the browser history so Back, Forward and refresh work.
- UI uses mobile bottom navigation and responsive web layouts. Keep primary actions explicit, errors near fields, long lists paginated or progressively loaded, and explanatory text in the profile FAQ where appropriate. Avoid duplicating dashboard back buttons. Keep feature parity across web and mobile.
- The home screen widgets (`frontend/modules/spendwise-widget`, `frontend/src/features/widget`, and `frontend/targets/widget` for iPhone) show only what the app last wrote for the current period. They never call the API and must look the same on both; see `docs/mobile-builds.md`.

### Savings goals

- Goals may be personal/shared. New goals require an automatic percentage (0.01–100%); total active percentages per budget cannot exceed 100%. Target amount is optional. Older goals without percentages remain valid.
- Manual reservations are checked against the positive unspent amount of the chosen period. Automatic reservations are calculated after period close, using the configured percentage and respecting any target. Reservations accumulate goal progress without creating expenses or transferring real money.
- The goals screen shows confirmed progress and an estimate for the current period; estimates can change before close. Goal detail includes paginated reservation history.
- PR #78 improved goal lifecycle and period calculations. Validate the actual migration and behavior in staging before declaring the feature complete.

### Trips and advanced statistics

- PR #77 added independent trip groups, single-use invitations, members, expenses, payer and user-defined shares, settlements and trip-specific statistics. Shares must reconcile with the total. Owner/author correction rules apply.
- A participant may explicitly link a personal budget, or a shared budget may be linked once. Currency, category and expense label must match. Personal budgets receive the participant share; shared budgets receive the total once. Missing periods leave sync pending. Corrections create auditable adjustments in the original period without duplicates; synced expense dates cannot be changed.
- Period comparisons and category trends (PR #76) are now part of the statistics screen described above. The owner requested testing without a premium paywall for now. Do not introduce paid entitlements without approval.

## Latest incident and deployment state

The last reported issue was opening Trips in the mobile app:

1. The staging migration `20261221084626_trip_groups_and_budget_sync.sql` had not been applied. It was applied to the connected staging Supabase project, and the migration history version was aligned with the repository. Trip tables and RPC grants were verified.
2. The error persisted. Vercel request logs showed POST `/api/v1/trips/operations` returning 403, and Supabase edge logs showed the RPC returning 403. The account existed in Auth but had no row in `public.profiles`. The trip RPC requires an existing profile in addition to identity and MFA checks.
3. One missing staging profile was created from its already supplied valid full-name metadata with the existing default currency EUR. A follow-up count confirmed no missing profile. No authorization checks were relaxed.
4. **Still to verify:** the owner must retry using the actual authenticated session. No end-to-end authenticated success was observed after the repair. If it still fails, inspect fresh Vercel and Supabase request logs and check AAL2, profile presence, pending deletion and RPC error mapping.
5. **Permanent fix, on staging since 28 December 2026:** migration `20261224103900_trip_profile_provisioning.sql` creates a missing profile on the caller's first trip operation, using the name already held by Auth, after the identity, MFA and pending-deletion checks. It covers new and existing accounts, never overwrites a saved profile and never invents a name: accounts without one are still refused until the app's name screen is completed. pgTAP coverage is in `trip_profile_provisioning_test.sql`. The migration is applied to staging since 28 December 2026 and must still be applied to production when that environment exists.

The latest successful Android preview APK was built from the merged develop snapshot before the staging repair. [Download the previous ARM64 preview](https://expo.dev/artifacts/eas/7R0226644bWxBMWzEsE82aickmPzH-lbi5J85WqMnDw.apk). This is a historical artifact; verify availability and commit before distributing. Database-only repair does not require a new APK. Android previews target ARM64 only; use the universal profile for compatibility testing. iOS is supported by the shared code, but publishing/build validation must be checked separately.

## Workspace hygiene

Inspect `git status` and fetch the remote before starting. Use a clean worktree or branch from `origin/develop` for new work. Preserve existing user changes and never commit local attachments, environment files or credentials.

## Development and validation

Prerequisites include Node 24, pinned pnpm, Java 21, Docker and the repository's Supabase CLI tooling. Use the actual README and workflow files for current instructions. Example commands from the repository root:

```sh
cd frontend
pnpm install --frozen-lockfile
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm exec playwright install --with-deps chromium
pnpm test:e2e
pnpm build:web
```

```sh
cd Database
pnpm install --frozen-lockfile
pnpm exec supabase start --workdir .
pnpm exec supabase db reset --workdir .
pnpm exec supabase db test --workdir .
```

`db reset` is for the isolated **local** database only. Never run it against staging or production. Local Supabase requires Docker. Backend tests run with `./mvnw verify` (Windows: `.\\mvnw.cmd verify`) from `backend/`; CI also exercises local Supabase integration. Inspect `.github/workflows/ci.yml` for the required environment variables and exact integration flags.

For Android preview, from `frontend/` run `eas build --platform android --profile preview` after authenticating to the authorized Expo account and setting the correct preview environment. This uploads frontend source to EAS, so obtain authorization for the specific upload when needed. The preview generates an ARM64 APK; production generates an AAB. Do not embed server secrets in `EXPO_PUBLIC_*`.

### Branches and releases

- Create short-lived `feature/`, `fix/`, `docs/` or `codex/` branches from `develop`; open PRs back to `develop`. Human approval is required. Do not push directly to protected branches.
- CI validates frontend formatting, lint, types, unit/component tests, Playwright/accessibility, web build, dependency audit, backend tests, local Supabase migrations/pgTAP and Docker build.
- Reviewer checks authorization, RLS, migrations, privacy, secrets and rollback. QA independently validates acceptance criteria in staging. Report failed checks and link the PR.
- Gitflow release branches `release/X.Y.Z` originate from develop when scope is frozen, then PR to main, tag `vX.Y.Z`, and merge fixes back. Hotfixes start from main.
- CI passing does not apply migrations to remote Supabase. Apply approved versioned migrations to the correct environment, verify migration history and permissions, then validate authenticated flows. Vercel web and API are separate projects. Preview aliases may be outside the CORS allowlist; use the canonical staging URL.
- Keep secrets in provider-managed environment settings. API variables include `SUPABASE_ISSUER_URI`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SPENDWISE_CORS_ALLOWED_ORIGINS`, `SPENDWISE_INVITATION_BASE_URL` and, only where required, server-only `SUPABASE_SECRET_KEY`, `ENABLE_BANKING_APPLICATION_ID` and `ENABLE_BANKING_PRIVATE_KEY`. Frontend public config uses `EXPO_PUBLIC_*` values. Check examples and runtime config in the repo.
- Staging is a small personal pilot (up to five people), not production. Supabase Free and Vercel Hobby are limited; do not activate paid billing without approval. Production hosting and separate data/credentials still require approval.

## Open work and future ideas

1. Confirm with the owner that Trips works on staging. Verify the staging migration process so merged schema changes cannot be missed.
2. Confirm current CI, open PRs and deployed versions before picking the next task. At inspection PR #75 (staging authentication deep-link tests) was open; #76, #77 and #78 were merged. Recheck rather than assuming these statuses remain current.
3. Run staging acceptance for savings, trips, synchronization, MFA, web/mobile navigation and statistics using synthetic accounts. Validate positive and negative authorization cases.
4. Verify backup configuration and conduct an isolated full database + Auth restore. Approved targets are RPO ≤24h, RTO ≤8h, seven-day encrypted retention in EU storage within free quotas. The runbook says successful backup and full restore were not yet demonstrated. Configure operational alerts before relying on these targets.
5. Future ideas require backlog review and owner approval: receipt/invoice OCR for expense entry, further premium analytics, a bounded in-app assistant for help and (with consent/authorization) statistics, and a privacy-restricted administrative portal for operational reporting. Keep basic help available to everyone. Opening bank connections to other people, real payments, payment-provider redirects and tax assistance are future ideas requiring separate regulatory/security review. Do not treat them as implemented.

## Suggested first actions for the next AI

1. Read the repo documentation and inspect `git status`, current `develop`, open PRs and CI. Preserve local changes.
2. Verify the last staging issue with the owner. If asked to fix it, implement the smallest durable profile-provisioning change and test locally before a PR.
3. Check migration versions against staging and validate the app with synthetic test accounts. Do not copy production data or reveal credentials.
4. Work from the approved Slack backlog and ask before structural decisions. Provide links, test results, deployment status and explicit remaining blockers.
