# Rent Hub — developer code handoff

Code-only snapshot of **Rent Hub**, a Sydney direct-rental marketplace (landlords/agents list, tenants find, message, book inspections, pay for agent listings and add-ons).

- Web app + API: **Next.js 15 (App Router) + React 19**, Node's built-in `node:sqlite` (no external DB), files stored under `storage/`.
- Mobile app: **Flutter 3.50** (`mobile/`) — Android + iOS, Google Sign-In, in-app Stripe PaymentSheet.
- Marketing site: static HTML/CSS/JS in `site/`.
- Production runs on one Docker host (`deploy/production/`: Compose + Caddy TLS + nightly backup).

Documentation, delivery reports, plans, screenshots and QA evidence are **not** part of this repository — ask the owner for those and for live credentials. Nothing in this repo contains live secrets.

## Layout

| Path | What it is |
|---|---|
| `app/` | Next.js routes (pages + `app/api/**` REST API) |
| `components/` | Web UI (shell, site header/footer, listings, map, share, auth helpers) |
| `lib/` | Server domain logic: `db.js` schema, `auth.js` (JWT/scrypt), `google.js`, `stripe.js`, `mobile-payments.js`, `adapters.js` (SMS/KYC/payments), `email.js`, `facebook.js`, `matching.js`, `pricing.js`, `scheduler.js` |
| `mobile/` | Flutter app: `lib/` (screens, widgets, `api.dart`, `state.dart`, `payments.dart`, `google_auth.dart`), `android/`, `ios/`, `test/`, `assets/` |
| `public/` | Runtime assets for the web app (photos, brand, music, fonts) |
| `data/fixtures/` | Demo seed data (listings, photos, Facebook posts, music metadata) |
| `site/` | Static marketing site (`index.html`, support/privacy/terms, assets) |
| `scripts/` | Ops + QA entrypoints: `seed`, `bootstrap`, `backup`, `verify-api`, `loadtest`, `a11y`, `check-integrations`, `docker-entrypoint.sh`, `qa/payment-gateway.mjs` |
| `qa/scripts/` | Browser/API QA scripts (credentials come from env) |
| `tools/shot.mjs` | Screenshot helper (Playwright) |
| `deploy/production/` | Production Compose stack (`web` + `caddy`), `deploy.sh`, `backup.sh`, systemd timer, `.env.production.example` |
| `.github/workflows/` | CI: web build, mobile analyze/test, Android/iOS release, Docker, site checks |

## Run the web app + API locally

Requirements: **Node 22.5+** (tested on Node 24/26; `node:sqlite` is built in), npm. No database server needed.

```bash
npm ci
cp .env.example .env          # optional locally; sensible defaults apply

# Local demo data only. Passwords are never committed — choose your own and
# export the same values for QA scripts; if omitted, local-only defaults are used.
DEMO_PASSWORD='local-demo-pw' ADMIN_PASSWORD='local-admin-pw' npm run seed

npm run dev                   # http://localhost:3210  (local API base)
```

What seed creates: `data/app.db` (SQLite), `data/secret.key` (JWT secret, auto-generated), demo users/listings/fixtures, and local logins printed at the end of the run (landlord `peter@ltd.demo`, tenant `mia@ltd.demo`, agent `agent@ltd.demo`, admin `admin@ltd.demo`, tenants `liam`/`olivia`, landlords `sarah`/`david`).

Smoke checks:

```bash
curl -s http://127.0.0.1:3210/api/health
curl -s http://127.0.0.1:3210/api/listings | head -c 300

# Full API contract suite against the local server (120 checks):
BASE_URL=http://127.0.0.1:3210 \
  QA_PASSWORD='local-demo-pw' QA_ADMIN_PASSWORD='local-admin-pw' \
  npm run verify:api

# Acceptance checks (approval workflow, PRD listing lifecycle, content
# classification, tenant requests + messaging, agency fee, inspections, share):
# run from the repo root; payments checks need PAYMENTS_ALLOW_SANDBOX=1 on the server.
BASE_URL=http://127.0.0.1:3210 \
  QA_PASSWORD='local-demo-pw' QA_ADMIN_PASSWORD='local-admin-pw' \
  PAYMENTS_ALLOW_SANDBOX=1 node qa/scripts/approval-and-requests-check.mjs

# Receipts acceptance (sandbox purchase -> PDF receipt, auth boundaries, admin ledger):
BASE_URL=http://127.0.0.1:3210 \
  QA_PASSWORD='local-demo-pw' QA_ADMIN_PASSWORD='local-admin-pw' \
  node qa/scripts/receipts-check.mjs

# Live hardening / security sweep (against a deployed environment):
BASE_URL=https://renthub.arviontech.org \
  QA_PASSWORD=... QA_ADMIN_PASSWORD=... \
  node qa/scripts/live-security-check.mjs
```

Production build locally: `npm run build && npm run start` (same port 3210). For a clean slate: `npm run reset` (deletes the local DB) then seed again.

No `.env` is required for local development: Google/Stripe/email/SMS features stay in their safe no-op/sandbox modes until keys are added (`.env.example` documents every variable).

## Run the mobile app

Requirements: Flutter 3.50+ (Dart 3.12+), Android SDK/emulator; Xcode on macOS for iOS.

```bash
cd mobile
flutter pub get
flutter analyze
flutter test
```

Local API from the **Android emulator** (default base is `http://10.0.2.2:3210`):

```bash
flutter run --dart-define=API_BASE=http://10.0.2.2:3210
```

Physical phone on the same Wi-Fi: `--dart-define=API_BASE=http://<YOUR-LAN-IP>:3210`. Release APK: `flutter build apk --release --dart-define=API_BASE=https://<your-api>`.

Mobile-specific notes:

- **Release signing** needs `mobile/android/key.properties` + a keystore; both are git-ignored and not in this repo — ask the owner for the upload key. Debug builds use the debug keystore.
- `MainActivity` extends `FlutterFragmentActivity` — required by `flutter_stripe`'s PaymentSheet.
- **Google Sign-In** (native) needs an Android OAuth client for package `au.com.ltd.landlords_tenants_direct` + the signing SHA-1 in the same Google Cloud project as the server's `GOOGLE_OAUTH_CLIENT_ID`. The app reads the web client ID from `GET /api/auth/providers`. On a real device with a Google account it opens the Play Services picker; the ID token is verified by `POST /api/auth/google`.
- **In-app payments**: `POST /api/payments/mobile-intent` creates the ledger + card-only Stripe PaymentIntent; the app opens Stripe's PaymentSheet; `POST /api/payments/mobile-confirm` re-fetches the intent from Stripe and applies the benefit idempotently (`payment_intent.succeeded` webhook does the same). The publishable key + catalogue are served by `GET /api/payments/capabilities`; set `STRIPE_SECRET_KEY` and `STRIPE_PUBLISHABLE_KEY` on the server. Prices: agent listing credit $8/4 weeks, Featured badge $8/7 days, Premium Boost $19.99, Agent badge $8/7 days.
- The QA screenshot harness (`lib/qa.dart`, routes `/qa/...`) and `DemoAccount` shortcuts read build-time defines: `--dart-define=DEMO_PASSWORD=... --dart-define=ADMIN_PASSWORD=...`.
- `test/api_connectivity_test.dart` hits a live API only when run with `--dart-define=RUN_INTEGRATION=true --dart-define=API_BASE=... --dart-define=DEMO_PASSWORD=...`; otherwise it is skipped.
- iOS is behind Android: the last signed IPA was 1.1.1 (live-API rebuild + iOS OAuth client + Stripe merchant setup still to do).

## Environment variables

See `.env.example` for the full annotated list. Most-used:

| Variable | Purpose |
|---|---|
| `JWT_SECRET` | Session signing secret (auto-generated into `data/secret.key` when unset) |
| `APP_URL` | Public origin (share links, OAuth redirect, Stripe redirects) |
| `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET` | Payments (webhook: `/api/webhooks/stripe`, events `checkout.session.*`, `payment_intent.succeeded`, `payment_intent.payment_failed`) |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` | Web + native Google Sign-In (same web client) |
| `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO` | Transactional email (password reset etc.) |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | SMS notices (no-op when unset) |
| `FB_GROUP_ID`, `FB_GROUP_TOKEN`, `FB_PAGE_ID`, `FB_PAGE_TOKEN`, `IG_*`, `SYNC_ADAPTER` | Facebook group sync / posting (fixtures demo mode by default) |
| `DIDIT_CLIENT_ID`, `DIDIT_CLIENT_SECRET` | KYC provider (sandbox admin-review queue when unset) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | First production admin (`scripts/bootstrap.mjs`); never seeded in production |

`instrumentation.js` boots the background scheduler + Facebook sync when the Node server starts (production). SQLite schema is created on first open in `lib/db.js`; there is no migration tool.

## QA / test entrypoints

Credentials are read from the environment only (`QA_PASSWORD` for tenant/landlord/agent, `QA_ADMIN_PASSWORD` for admin):

```bash
BASE_URL=http://127.0.0.1:3210 QA_PASSWORD=... QA_ADMIN_PASSWORD=... npm run verify:api
BASE_URL=http://127.0.0.1:3210 QA_PASSWORD=... QA_ADMIN_PASSWORD=... node qa/scripts/live-security-check.mjs
BASE_URL=http://127.0.0.1:3210 QA_PASSWORD=... QA_ADMIN_PASSWORD=... node qa/scripts/live-security-deep.mjs
node qa/scripts/api-check.mjs      # local API contract checks
node qa/scripts/security-check.mjs # authz / security probes
node qa/scripts/e2e.mjs            # browser end-to-end (Playwright)
```

`scripts/loadtest.mjs` (BASE_URL, DURATION, CONCURRENCY) and `scripts/a11y.mjs` are handy for performance/accessibility checks. `qa/scripts/capture.mjs` and `tools/shot.mjs` take screenshots.

## Production / deployment

- **Current production**: `deploy/production/` — `docker compose --env-file .env.production up -d --build` runs `web` (Next.js, port 3000) + `caddy` (TLS, ports 80/443); SQLite + uploads live in named volumes; `backup.sh` + systemd timer write a verified nightly backup. `deploy.sh` is the deploy helper; `rent-hub*.service` / `.timer` are the systemd units.
- **Quick self-host**: root `Dockerfile` + `docker-compose.yml` (single container, port 3210 mapped from 3000, `.env.production` file, volumes for data/uploads).
- CI: `.github/workflows/web.yml` (build), `mobile.yml` (analyze/test), `android-release.yml` / `ios-release.yml` (signed builds via `RENT_HUB_API_BASE` variable + signing secrets), `docker.yml` (image smoke test), `site-*.yml` (marketing-site checks). Signing keys and store credentials are not in the repo.

## Recent changes — QA feedback round (17 Dec 2026)

- **Listing approvals**: every new listing starts `pending_review` and stays hidden until an admin approves it from **Admin → Listings** (approve / reject with a reason / Rejected view / take-down). Rejected listings can be edited and resubmitted; restore/renew cannot bypass review. Owner preview works for pending/rejected listings.
- **Admin console**: Listings approvals, Tenant requests moderation (hide/show, fulfilled/closed/reopen/delete) and Payments/transactions (revenue totals + recent payments) views added alongside the existing panels.
- **Agency fee**: agency-style wording on a landlord account is blocked before publishing (`409 AGENT_SUSPECTED`) and the wizard offers the $8 agent listing or a manual review. Admin agent review can Allow / **Reclassify as agent ($8)** / Remove; reclassified listings stay hidden and approval is blocked (`409 AGENT_FEE_UNPAID`) until the seller pays with a $8 credit via `POST /api/listings/:id/use-credit`.
- **Tenant requests**: new PRD fields (bathrooms, budget minimum, move-in date, occupants, preferred contact) plus edit / mark fulfilled / reopen / hide / delete on web and API; admin moderation; matching alerts now use a 10 km radius around the requested suburb. Verified (KYC-approved) landlords and admins can **message a tenant from the request** ("Message this tenant" → existing chat, duplicate clicks reuse the conversation); tenants and agents are blocked server-side, unverified landlords get `KYC_REQUIRED`.
- **Web payments**: Featured, Boost and Agent badge now use hosted **Stripe Checkout** (`/api/listings/:id/feature`, `/boost`, `/api/account/agent-badge`) and the webhook settles the ledger idempotently via `applyPaidCheckout`; the dashboard shows expiry countdown + one-click Renew and an Agent badge card for agents. Mobile PaymentSheet is unchanged. Dev sandbox still settles explicitly when Stripe is absent / `PAYMENTS_ALLOW_SANDBOX=1`; production without Stripe returns `503 PAYMENTS_NOT_CONFIGURED`.
- **Other fixes**: home shows the newest live listings (featured first); full Sydney suburb dropdown on listing/tenant forms; `/api/ready` is no longer public (admin session or `Authorization: Bearer READY_TOKEN`, anon → 401); nearest-station distance uses geocoded street coordinates (`lib/geocode.js` + `scripts/geocode-listings.mjs` backfill) and no longer prints "0 m away"; listing cards are fully clickable; same listing + same Sydney day second inspection by the same tenant → `409 SAME_DAY_BOOKING`; browse gains a "Distance from suburb" radius filter alongside minimum rent; logged-out visitors no longer call `/api/auth/me`; "Post what I need" entry points on home/header/tenant requests rail plus safe `next` redirects through login/register/Google; FB sync queue rents formatted in dollars and bathroom-optional parsing; cheap-listing auto-report fix; listing amenities/contact/agency details; agent licence/ABN at registration.
- **Mobile**: Flutter screens updated for tenant requests (new fields, edit/delete/fulfil/hide, message tenant), "Post what I need" entry points and pending-review listing handling. **The 1.2.0 APK on the website is unchanged — rebuild/release the APK to ship these mobile changes.**
- **Tests**: `npm run verify:api` (108 checks), `qa/scripts/approval-and-requests-check.mjs` (48 checks), `flutter analyze`/`flutter test` (15 passed, 1 skipped), live security sweep (50 checks) all passing.

## PRD alignment round (17 Dec 2026)

QA reviewed the live app against the PRD. Full mapping lives in the owner's PRD alignment document; the code changes are:

- **Listing statuses match PRD 4.3**: `pending_review` → `active` → `deposit_taken` → `rented` → `expired` / `rejected` (+ internal `archived`). `lib/listing-status.js` holds the vocabulary, labels, public-visibility predicate and SQL; `lib/db.js` migrates existing rows (`leased` → `rented`/`expired`, `archived` with past expiry → `expired`, `leased_*` columns → `rented_*`). `lib/scheduler.js` expires Active listings at `expires_at` and Deposit Taken / Rented listings after their grace windows (`DEPOSIT_TAKEN_GRACE_HOURS`, `RENTED_GRACE_HOURS`, default 24h); `ensureFresh()` runs the sweep on read paths.
- **Lifecycle APIs**: `POST /api/listings/:id/deposit` (status `deposit_taken` + grace), `POST /api/listings/:id/lease` (status `rented` + grace; also used by mobile "Mark as Rented"), `POST /api/listings/:id/renew` (Active or Expired; agents need/consume a new $8 credit, landlords free), `PATCH /api/listings/:id` (owner: Active/Deposit Taken/Rented/Archived/Resubmit; admin: any PRD status; `"leased"` accepted as legacy alias for `"rented"`). Deposit-taken/rented listings stay in the public feed and on their detail page during grace; expired/rejected/pending/archived are private.
- **Seller dashboard + admin console**: PRD status filters and counts, grace countdowns, Mark Deposit Taken / Mark Rented / Reopen as Active / Renew, and Approve / Reject with reason / Take down for live and pending listings; admin stats expose deposit/rented/expired counts.
- **Payment receipts (PRD FR-14)**: `lib/receipt.js` is a dependency-free PDF 1.4 writer + HMAC-SHA256 signed receipt-token helper (`receipt:<paymentId>:<exp>`, 7-day TTL, secret mirrors `lib/auth.js`). `GET /api/payments/:id/receipt` returns a single-page A4 searchable PDF (receipt no `RH-<id>`, billed-to, Sydney date, description, amount AUD, payment method, reference, Paid/Refunded). Access: owner session/Bearer, admin, or the per-payment signed `?t=` link (so mobile external browsers can download). `/api/me/payments` and `/api/admin/payments` add `receiptUrl`/`paidAt`/`paymentId`; web `/dashboard/billing` (tenants included for lease holding fees) and admin Payments ledger show "Receipt PDF" links; mobile has a new `BillingScreen` (Profile → Billing & receipts).
- **Pre-moderation classification**: `lib/content-classify.js` blocks obvious service-provider advertisements and non-rental items on create/edit (`422 NOT_A_RENTAL_LISTING`) only when no rental signal is present; agency wording still goes through the `409 AGENT_SUSPECTED` pay-or-review gate (`lib/agent-detect.js`).
- **Configurable PRD defaults** (`.env.example`): `DEPOSIT_TAKEN_GRACE_HOURS`, `RENTED_GRACE_HOURS`, `TENANT_POST_TTL_DAYS`, `LANDLORD_LISTING_DAYS`, `AGENT_LISTING_PRICE_CENTS`, `AGENT_LISTING_DAYS`.
- **Mobile**: PRD status tabs (Active / Pending / Rented / Expired), badges, grace countdowns, Mark Deposit Taken / Mark as Rented / Reopen as Active / Renew, Deposit Taken/Rented cards and detail badges, requests parity and the new Billing & receipts screen. Android **1.2.1 (versionCode 12)** is published (GitHub release `v1.2.1`, website updated).
- **Seed/demo**: one Deposit Taken, one Rented and one Expired listing alongside the Active feed rows so every PRD status is visible immediately.
- **Tests**: `verify:api` 120, `approval-and-requests-check` 70, `receipts-check` 38 (+1 skipped in sandbox), `api-check` 49 (repeatable), browser smoke 16, live security 50, Flutter analyze clean + 15 tests.

## Good places to start (upgrade pointers)

Payments live-mode + Stripe webhook registration for hosted Checkout; iOS 1.2 parity + store releases; push notifications (FCM) and email/SMS digests; online applications + bond/holding fee + e-sign; agent/landlord CRM with recurring plans; off-site backup + scheduled restore drill; automated test gates in CI; Phase 4 paid service-provider advertising (admin ad review queue + home ad slot already exist); tenant-request public reporting; PRD open questions still needing client confirmation (agent price $5 vs $8, deposit-taken grace 24h vs 3–4 days, advertising placement).

## Notes for experiments

- Use a branch + PR. Do not point experiments at the production database; run locally or a separate environment.
- The live environment currently runs Stripe in **test mode**; in-app purchases are test-card only until live keys are added.
- Live product: <https://renthub.arviontech.org> · marketing site: <https://renthub.de5.net>.
- Ask the owner for reviewer/demo credentials, provider accounts, signing keys and any production access; never commit secrets.

Maintained by **Sushant Poudel** ([@sushant-me](https://github.com/sushant-me)) — contact for access, credentials and provider accounts.
