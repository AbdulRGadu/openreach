# Openreach for Covera Tech Limited

**AI-assisted outreach engineering | TypeScript · Cloudflare Workers · D1 · Queues · AI Gateway · Zoho OAuth**

[![CI](https://github.com/AbdulRGadu/openreach/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/AbdulRGadu/openreach/actions/workflows/ci.yml)

OpenReach is an AI-assisted, single-workspace application for taking a qualified business lead from research to a reviewable draft, approved delivery and reply handling. It is designed around bounded AI decisions and explicit delivery controls rather than giving a language model unrestricted sending access.

**Evidence and status:** the public source includes a reproducible offline demo, application code, database migrations and automated tests. The December 16, 2026 launch audit verified local behavior with mocked providers, not a live production deployment. The public repository does not currently attest to live send volume, inbox placement or model accuracy in production.

## Try the product in two minutes

With Node.js 24 installed, clone or download this repository, then run:

```sh
git clone https://github.com/AbdulRGadu/openreach.git
cd openreach
node scripts/build-demo.mjs
```

Open `dist/Covera-demo.html` in a browser. The build uses bundled assets and fictional data; no API keys, provider accounts, database, network access or mail delivery are required. Alternatively, open the latest successful [CI run](https://github.com/AbdulRGadu/openreach/actions/workflows/ci.yml), sign in to GitHub if prompted and download the `openreach-offline-demo` artifact if available.

1. Review the demo workspace and dashboard.
2. Under **Autopilot**, run a simulated discovery and drafting pass.
3. Inspect the drafts and see the suggested next action for a fictional reply.
4. Refresh to reset the in-memory simulation. Nothing is sent.

## Engineering case study

### Architecture at a glance

```mermaid
flowchart LR
    U[Owner dashboard] --> W[Worker API and scheduler]
    H[Hunter discovery] <--> W
    W <--> A[AI Gateway: score, draft, classify]
    W <--> D[(D1 workflow state)]
    W --> V[Deterministic quality gate]
    V --> R[Review or explicitly authorized rule]
    R --> Q[Send queue]
    Q --> C[Worker consumer: recheck policy]
    C <--> D
    C --> Z[Zoho Mail]
    Q --> DLQ[Dead-letter queue]
    Z --> N[n8n reply intake]
    N --> W
```

The walkthrough demonstrates these design decisions:

| Decision | Why it matters | Code / evidence |
| --- | --- | --- |
| Structured model output and separate writer selection | Keeps model choices configurable without delegating business policy to a prompt | [AI layer](src/ai) · [prompt examples](docs/PROMPT_EXAMPLES.md) |
| Deterministic validation and bounded repair | Rejects weak or unsupported claims, multiple calls to action and unsuitable drafts before approval | [Quality gate](src/services/draftQuality.ts) · [drafting tests](test/drafting.test.ts) |
| Persisted message state and delivery checks | Keeps a retry from blindly duplicating a message; uncertain provider results require reconciliation | [Sending](src/sending.ts) · [Autopilot tests](test/autopilot.test.ts) |
| Explicit authorisation and failure handling | Holds low-fit leads, unknown industries, paused runs, opted-out contacts and unexpected outcomes rather than sending by default | [Autopilot](src/services/autopilot.ts) · [launch audit](docs/LAUNCH.md) |
| Separate demonstration path | Makes the reviewer experience reproducible without credentials or side effects | [Demo builder](scripts/build-demo.mjs) |

### AI quality and reliability evaluation

**Local verification — December 26, 2026:** Node.js 24.24.0; pnpm 10.11.0; frozen-lockfile installation completed. Type checking passed, all 79 tests passed (0 failed or skipped), the Wrangler 4.111.0 dry build succeeded, and the standalone offline demo plus two HTML examples were generated. The checks were executed in an isolated local clone without provider credentials, using the same underlying commands as CI. The GitHub-hosted check is currently blocked before execution by an account billing lock; this local result is not a green hosted CI badge.

The test suite uses fictional fixtures and mocked model, discovery and mail-provider responses for repeatable application-level checks. This is a coverage report, not a measured model benchmark or a claim of live-provider success.

| Test scenario | Expected behavior under test | Evidence |
| --- | --- | --- |
| Weak copy | Repair against failed quality checks; bounded attempts | [Drafting suite](test/drafting.test.ts) |
| Thin text, multiple CTAs or unsupported prospect claims | Flag as invalid for review | [Drafting suite](test/drafting.test.ts) |
| Wrong niche, declined selection or model failure | Do not queue or send; hold for review | [Autopilot suite](test/autopilot.test.ts) |
| Duplicate, pause, reply or suppression | Recheck state before provider execution | [Autopilot suite](test/autopilot.test.ts) |
| Ambiguous send result | Keep an unknown outcome for reconciliation, not an automatic repeat | [Autopilot suite](test/autopilot.test.ts) |
| Dry run | No mail-provider send and no queued message | [Autopilot suite](test/autopilot.test.ts) |
| Invalid webhook or replay | Require authentication; deduplicate inbound events | [Autopilot suite](test/autopilot.test.ts) |

Reproduce the checks locally with `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm test`, and `pnpm exec wrangler deploy --dry-run` (no remote deployment). See [CI results](https://github.com/AbdulRGadu/openreach/actions/workflows/ci.yml) for actual execution status.

Real-provider latency, cost per acceptable draft, model ranking and inbox delivery remain separate validation work. The [model selection guide](docs/WRITING.md) describes the method for that controlled evaluation. No conversion or operational performance metrics are claimed here.

---


A single-owner outreach workspace on Cloudflare Workers. Discover companies, qualify leads, send initial emails through Zoho and hand replies to the owner. See the [launch audit and checklist](docs/LAUNCH.md) before turning on delivery.

## Demo

Open [the interactive demo](http://127.0.0.1:8788/admin?demo) after starting the app. No login or provider credentials are needed. The public demo uses fictional contacts and simulated activity in memory. Try **Autopilot → Simulate a run → Replies**. Refresh to reset. The [one-page example](http://127.0.0.1:8788/example) shows what to share with a prospect who replies “yes”.

For a portable copy run `pnpm demo:build` or `node scripts/build-demo.mjs`. Open `dist/Covera-demo.html` in a browser. The embedded sample data, icons, font and one-page example work offline. The standalone example is also available in `dist/Covera-example.html`.

## Writing and model selection

Read the [writing framework and model guide](docs/WRITING.md) and [rendered prompts](docs/PROMPT_EXAMPLES.md). Use **Settings → AI models** to test candidates on fictional businesses before saving a default model and optional separate writer. Preview approved scenarios in **Autopilot → First email**. The demo simulates model responses. The private test tool can incur inference charges.

## Delivery modes

- Signed-in workspaces default to dry run. Rehearsing a draft never calls Zoho. The draft remains available and is excluded from sent counts.
- **Autopilot** is off until configured. Choose discovery and drafting to use Hunter and Cloudflare AI without automatically approving messages. This can consume provider credits.
- For live outreach, authorize the specific Covera campaign once. Only freshly discovered, verified business inboxes that pass the fit threshold and exact first-email checks qualify. The owner controls the country, keywords, sender, minimum fit and whether the message mentions automation.
- Manually imported leads, other campaigns, edits, follow-ups and suggested replies require operator action. Replies, opt-outs, duplicate checks, caps and campaign windows are enforced at delivery. Uncertain results wait for reconciliation.
- The signed-in server demo API for legacy installations remains send-disabled. Use the public demo for presentations.

## Run locally

### Requirements

- Node.js 24 (the integration tests use the built-in SQLite and module hooks)
- pnpm 10.11 or later
- A Cloudflare account and AI Gateway token for real scoring and drafting, and a Hunter key for automatic discovery
- A Zoho Mail account only if you plan to test real delivery

### Setup

```sh
git clone https://github.com/AbdulRGadu/openreach.git
cd openreach
pnpm install --frozen-lockfile
```

Copy `.dev.vars.example` to `.dev.vars` and set local credentials. For PowerShell, use `Copy-Item .dev.vars.example .dev.vars`.

At minimum, set a private six-digit `DASHBOARD_PIN` and a long random `API_KEY`. Add `CF_AI_TOKEN` and configure your Cloudflare account and AI Gateway values in `wrangler.jsonc` to use AI scoring and drafting. Zoho secrets and a verified sender are needed only to exercise real delivery. `N8N_WEBHOOK_SECRET` is needed only if you enable the optional reply-ingest workflow. Never commit `.dev.vars` or put secrets in `wrangler.jsonc`.

Apply migrations to Wrangler's local D1 database and start the Worker:

```sh
pnpm db:migrate:local
pnpm dev
```

Open [http://127.0.0.1:8788/admin](http://127.0.0.1:8788/admin), enter the dashboard PIN, and follow the setup wizard. Keep `DRY_RUN` set to `true` in `wrangler.jsonc` while developing. Local D1 and Queue state is stored under Wrangler's local state directory; do not commit that state.

### Useful commands

```sh
pnpm dev                 # Run Wrangler locally on 127.0.0.1:8788
pnpm check               # Type-check TypeScript
pnpm test                # Run the Node test suite
pnpm db:migrate:local    # Apply D1 migrations locally
pnpm db:migrate:remote   # Apply D1 migrations to the configured Cloudflare database
pnpm deploy              # Deploy the Worker and static assets
```

## Configure a deployment

Each deployment needs its own Cloudflare resources, AI Gateway configuration, Zoho OAuth credentials, and verified sender identity. Do not reuse credentials from another installation.

1. Create a Cloudflare D1 database named `outreach-studio-db` (or update the name in `wrangler.jsonc`) with `pnpm exec wrangler d1 create outreach-studio-db`. Copy the returned database ID into `d1_databases[0].database_id`.
2. Create the two Cloudflare Queues referenced by the Worker: `pnpm exec wrangler queues create outreach-send` and `pnpm exec wrangler queues create outreach-send-dlq`.
3. In `wrangler.jsonc`, set your Cloudflare account ID, AI Gateway ID, Zoho data-center URLs and Mail account ID, public Worker URL, timezone, and verified `FROM_EMAIL` / `FROM_NAME`. Keep `DRY_RUN` set to `true` during setup.
4. Add deployment secrets interactively with `pnpm exec wrangler secret put NAME`. Required dashboard and AI secrets are `DASHBOARD_PIN`, `API_KEY`, and `CF_AI_TOKEN`. For Zoho delivery also set `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN`, and `UNSUB_SECRET`. For Autopilot add `HUNTER_API_KEY`. Live Autopilot also requires `N8N_WEBHOOK_SECRET` and a working reply monitor. Never paste secret values into tracked files or command-line arguments.
5. Apply the database migrations and deploy:

   ```sh
   pnpm db:migrate:remote
   pnpm deploy
   ```

6. Open `https://<your-worker>/admin` and complete the wizard with the real business profile and Zoho-verified sender. Send a controlled test while dry-run is enabled. Follow the controlled live test in [the launch checklist](docs/LAUNCH.md). Dry runs cannot validate OAuth or inbox placement.

For Zoho Self Client setup, data-center selection, sender verification, and troubleshooting, see [docs/zoho-oauth-setup.md](docs/zoho-oauth-setup.md). Cloudflare resource setup is managed through Wrangler and the Cloudflare dashboard; `wrangler.jsonc` contains placeholders, not production account values.

## Business profile and campaigns

The first-run wizard and **Settings → Business profile** configure:

- Business name, industry, description, services, and website
- Ideal customer, target industries and roles, geography, and relevant pain points
- Differentiators, the offer, a single-question call to action, and writing tone
- Claims and statements to avoid
- Sender profile, signature, and Zoho-verified From identity

Complete the required profile and sender setup before scoring, drafting, approval, or delivery. Add leads through the dashboard or authenticated API, then assign them to campaigns and review generated drafts. Profile edits guide new messages; saved message snapshots preserve the context used when existing work was drafted.

## API overview

Dashboard and `/api/*` routes require `Authorization: Bearer <DASHBOARD_PIN-or-API_KEY>`. The web dashboard uses the PIN. Use the API key for scripts and integrations, and keep it private. The reply-ingest endpoint is separately protected by `N8N_WEBHOOK_SECRET` in the `x-n8n-webhook-secret` header. `/health` is public and reports Worker/schema readiness.

Common authenticated routes include the following.

| Route | Purpose |
| --- | --- |
| `GET /api/autopilot` | Load the active rule, campaign, configuration checks and last result |
| `PUT /api/autopilot` | Set mode to off, review or live. Live requires explicit authorization |
| `POST /api/autopilot/run` | Execute the saved rule now, including delivery if live |
| `GET /api/onboarding` | Check profile and sender setup status |
| `GET /api/workspace-profile` / `PUT /api/workspace-profile` | Read or update business context |
| `POST /api/demo/seed` / `POST /api/demo/clear` | Load or leave the safe demo |
| `GET /api/leads` / `POST /api/leads` | List or import leads |
| `POST /api/leads/:id/score` / `POST /api/leads/:id/draft` | Score a lead or generate a draft |
| `GET /api/campaigns` / `POST /api/campaigns` | List or create campaigns |
| `GET /api/messages` / `POST /api/messages/:id/approve` | Review messages and approve a draft |
| `GET /api/replies` / `GET /api/suppression` | Review replies or suppression entries |

The health endpoint and static assets are public. Unsubscribe links carry a per-lead signature. Demo mode is enforced on the server, not just hidden in the interface. See `src/index.ts` for the complete route map and request handlers.

## Architecture

- **Cloudflare Worker** serves the API, dashboard assets, scheduled jobs, and queue consumer.
- **D1** stores the workspace profile, leads, campaigns, message snapshots, delivery state, replies, and suppression records. Migrations are in `migrations/`.
- **Cloudflare Queues** stage approved outbound messages and route repeated failures to a dead-letter queue.
- **Cloudflare AI Gateway** uses the default selection for scoring and reply classification, plus an optional separate writer for email generation and scenario selection. Prompt context is built from the workspace profile, campaign brief, and untrusted lead facts.
- **Zoho Mail API** is the only outbound delivery integration. Optional n8n workflows are in `n8n/`.

The app is for a single workspace and does not provide multi-user accounts, role-based access, or tenant isolation. If exposing the dashboard publicly, add an appropriate access layer and protect the deployment secrets and database.

## Safety and privacy

- Start in draft mode and review the examples before authorizing the Covera first email. Pause Autopilot to revoke pending automatic approvals.
- Start with dry-run enabled and conservative caps. Test with an address you control before enabling delivery.
- Demo mode can never approve, queue, or send email.
- Respect applicable email, privacy, and anti-spam laws. Configure a valid business identity and any required physical mailing address, and honor opt-outs promptly. The software is not legal advice and cannot determine whether a contact is appropriate to email.
- Treat lead data as untrusted input. Do not include sensitive personal information that is not needed for legitimate business outreach.
- Keep Cloudflare, Zoho, and n8n credentials in secrets storage. `.dev.vars`, Wrangler state, and local databases are ignored by Git; verify your own deployment and backups before sharing data or logs.

## Troubleshooting

- **Dashboard says unauthorized:** confirm `.dev.vars` contains the same six-digit `DASHBOARD_PIN` you entered, then restart `pnpm dev`.
- **Profile setup blocks scoring or drafting:** open Settings and fill each required business-profile field and configure an active, verified sender for a real business. The demo is exempt from sender setup but remains send-disabled.
- **AI scoring/drafting fails:** confirm `CF_AI_TOKEN`, `CF_ACCOUNT_ID`, `AI_GATEWAY_ID`, and model availability. Check the AI Gateway and Workers AI permissions on the token.
- **Zoho rejects delivery:** verify the OAuth data center, refresh token scopes, `ZOHO_ACCOUNT_ID`, and that `FROM_EMAIL` is enabled under Zoho's **Send Mail As** settings. Keep dry-run enabled while diagnosing. See [Zoho setup](docs/zoho-oauth-setup.md).
- **A legacy draft cannot be sent:** regenerate it under the current business profile, then review and approve the new draft.

## Contributing

Install dependencies with `pnpm install --frozen-lockfile`, run `pnpm check` and `pnpm test`, and keep secrets and real contact data out of pull requests and test fixtures. Tests use fictional example data; do not replace it with personal or customer records.

## License

This repository is public, but it currently has no `LICENSE` file. Until a license is selected and added, others do not have an explicit license to reuse, modify, or redistribute this code. Add a license before describing the project as legally open source.
