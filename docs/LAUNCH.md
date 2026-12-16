# Covera Tech Limited · Openreach launch audit

16 December 2026

**Ready for local demonstrations. Production is not connected.** The audit used the repository, its README, the workflow stories, D1 migrations, Worker, n8n workflows and dashboard. No separate report was present in the workspace. No customer data was imported, no paid search was run and no email was sent.

Read the [writing framework and model evaluation process](WRITING.md) and [rendered prompt examples](PROMPT_EXAMPLES.md) before choosing models.

## Show the product in two minutes

1. Open `dist/Covera-demo.html` offline or, with the local Worker running, open [the demo](http://127.0.0.1:8788/admin?demo). Change the reporting period. Point out current queue size and today's send cap.
2. Open **Autopilot**. Show the business keywords, region, fit threshold and first-email preview. Toggle the sentence explaining that Covera automated this email.
3. Click **Simulate a run**. In **Replies**, open the latest opportunity, read the original and show the [one-page example](http://127.0.0.1:8788/example). Use Print to save a copy.
4. Return to Overview and pause Autopilot. Refresh to reset the fictional workspace. A demo approval only changes browser memory.
5. Use [the private dashboard](http://127.0.0.1:8788/admin) for real setup. The local six-digit PIN is in the ignored `.dev.vars` file. Never show this file in a demo.

## Findings and resolution

| Area | Finding | Outcome |
| --- | --- | --- |
| Startup | Runtime SQL split a quoted semicolon. The dashboard reported a rejected PIN on server errors. | Fixed the parser and sign-in error, tested migration and login. |
| Discovery | Only manual and external imports existed. | Added scheduled Hunter company search and verified role inbox selection, with domain and email exclusions. |
| Approval | The scheduler stopped at drafts. Old auto-send flags could be ambiguous. | A separate, explicitly authorized rule covers only freshly discovered qualifying leads. Every campaign outside this rule retains manual review. |
| Copy | Generic fallback drafts could leak internal drafting instructions. | Removed the instructions. The automatic path accepts only a matching Covera template with no warnings. |
| Delivery | Dry runs counted as Zoho acceptance. Provider ambiguity risked repeats. | Dry runs return to Drafts. Ambiguous results stop in Send queue. Check Zoho Sent before any retry. |
| Limits | A campaign could override the account limit. | The workspace daily cap also applies to campaign traffic. Atomic slot reservations cover daily and domain counts. |
| Replies | There was no useful completion step after a positive reply. | Open the sample, copy the suggested reply, respond in Zoho and mark the conversation handled. Replies stop pending outreach. |
| Presentation | A crowded overview mixed contacts, controls and issues. | Dedicated Leads, Autopilot and delivery views, searchable contacts, grouped settings and responsive navigation. |

## Production checklist in order

**1. Establish the deployment.** Back up any existing D1 database. Provision the D1 database, queue and dead-letter queue listed in `wrangler.jsonc`. Replace the D1 and Cloudflare account IDs, AI Gateway ID and model identifiers with values available in the intended account. Keep `DRY_RUN=true`. Use a dedicated production configuration for any private business data. Protect `/admin` and `/api/*` with an access layer and rate limits. The PIN alone is a short shared credential. Allow signed unsubscribe requests and authenticated reply webhook traffic through.

**2. Configure secrets.** Use `pnpm exec wrangler secret put NAME` for each of `DASHBOARD_PIN`, `API_KEY`, `CF_AI_TOKEN`, `HUNTER_API_KEY`, `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN`, `UNSUB_SECRET` and `N8N_WEBHOOK_SECRET`. Use fresh secrets for production. Set `PUBLIC_BASE_URL` to the deployed HTTPS origin, `PHYSICAL_ADDRESS` to Covera’s actual mailing address and `FROM_EMAIL`, `FROM_NAME`, `ZOHO_ACCOUNT_ID` and the two Zoho origins to the verified account values. Confirm the mailbox and sending domain are configured with the provider. See [Zoho setup](zoho-oauth-setup.md).

**3. Stage and test.** Run `pnpm check`, `pnpm test`, `pnpm exec wrangler deploy --dry-run`, then `pnpm db:migrate:remote` and `pnpm deploy` for the selected account. Verify `/health` and sign in. Review the Covera preset, confirm the authorized sender, and test both models in Settings → AI models and verify that the selected scoring model scores an owned test lead. Configuration checks only detect the presence of values. They cannot verify provider permissions, deliverability or a working inbox.

**4. Verify inbound processing.** Set up the [n8n reply monitor](../n8n/README.md) for a dedicated Zoho inbox. Keep the webhook secret private. Validate that a known reply appears once, an unknown message is available for review, and a “stop” reply suppresses the test address. Confirm ownership of any notification channel and review what data it receives before enabling alerts.

**5. Check discovery in draft mode.** Use a narrow country and keyword selection in Autopilot. Confirm that the audience may be contacted, review the source, purpose and retention rules, and set a provider spend limit. A valid inbox does not establish permission. [Hunter Discover and Domain Search](https://hunter.io/api-documentation/) are separate calls. Company Enrichment can add a lookup when the industry is missing. This implementation pages via offset, so use a plan that supports pagination. [Hunter's credit guide](https://help.hunter.io/en/articles/1970956-hunter-api) describes lookup costs. Run once, inspect fit and wording, and pause before the next scheduled search if needed.

**6. Verify one controlled delivery.** Keep Autopilot off. Check that there are no unreviewed approved, queued or retrying jobs. After a successful rehearsal, set `DRY_RUN=false` in the production deployment only and approve one message to an inbox you own. Verify sender, body, signature, address, receipt, opt-out and reply handling using controlled test inboxes. Confirm the live message ID and Zoho Sent entry. Resolve any failed checks before enabling automatic customer outreach.

**7. Start a limited campaign.** Select the approved sender, country and keywords. Review the industry scenarios and confirm the authorization checkbox, then enable automatic delivery. Initial defaults are Nigeria, a fit threshold of 80/100, one email per recipient domain per week and up to five sends per campaign per day. Searches check up to two companies at 08:00, 10:00, 12:00, 14:00 and 16:00 WAT each weekday. The default campaign delivers from 09:00 until 16:00 WAT. Outside-window jobs wait. Search results may be empty. The deployment's overall daily cap remains an upper bound.

## Operation and rollback

- The signed-in workspace has one discovery rule at a time. Changing it invalidates previous automatic authorizations. A changed template or sender can create a new campaign. Manual leads, prior drafts, low scores and replies never enter this automatic approval route.
- The campaign email offers a concrete example and asks for a “yes” reply. A new live configuration omits the explicit automation sentence unless selected. The demo includes it. Human replies and fulfillment remain with Covera.
- **Pause** revokes pending automatic jobs. Jobs already being delivered may finish. Use **Campaigns → Stop unsent** to stop an entire campaign, including manual drafts. Check the Send queue for manually scheduled or uncertain jobs. Switch production back to dry run for a deployment-wide halt.
- Check the latest Autopilot run, actual replies, bounces, suppression entries, provider usage and queue errors during rollout. Pause on a broken reply monitor, unexpected audience, permission concern, repeated provider failure or unknown outcome. A provider failure after import may leave an item for manual review. Follow-ups always require review.
- Retain a known-good Worker version and a D1 backup. Roll back the Worker with sending disabled, reconcile provider history before restart and retain suppression records.

## Local acceptance evidence

All twelve migrations applied to local D1. Type checking, the Node suite and the Wrangler dry build succeeded. The integration suite uses an in-memory SQLite database and mocked Hunter, Cloudflare AI and Zoho responses. It covers both email variants, dry run, review mode, low fit, duplicate detection, pause, reply blocking, domain suppression, ambiguous delivery, caps, signed unsubscribe and webhook authentication, opt-out and replay. Chrome exercised the desktop and mobile demo, campaign creation, draft approval, pause, local PIN entry and prefilled setup through the sender step. Live APIs, DNS, account permissions, n8n operation and actual delivery remain unverified.
