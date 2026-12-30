# n8n workflows

n8n is an optional integration layer for lead intake, reply transport, and daily summaries. Outreach Studio remains the source of truth for profile context, suppression, draft approval, and send state.

## Zoho reply monitoring

1. Store the deployment's `N8N_WEBHOOK_SECRET` in an n8n credential sent as the `x-n8n-webhook-secret` header.
2. Poll only the Zoho inbox used by the verified sender. Replace the sender address in the workflow code and the Worker base URL before activating it.
3. Poll unread messages every few minutes. Exclude the sender's own address, delivery folders, and messages with your `outreach-studio-processed` label. Fetch the plain-text body and `Message-ID`, `In-Reply-To`, and `References` headers.
4. POST each reply to `https://<your-worker>/replies/ingest`. Mark it read and processed only after the Worker returns HTTP 2xx with `ok: true`.
5. Notify the owner for positive replies and `manual_review`; the Worker controls any explicitly enabled eligible automatic reply.

Example payload (use a fictional domain for test values):

```json
{
  "from_email": "prospect@example.com",
  "from_name": "Prospect Name",
  "subject": "Re: A useful next step",
  "body": "Plain-text reply",
  "received_at": "2026-07-16T09:15:00Z",
  "message_id": "<unique-inbound-message-id@example.com>",
  "in_reply_to": "<outbound-message-id@yourdomain.example>",
  "references": "<outbound-message-id@yourdomain.example>",
  "raw_payload": {}
}
```

Use unread-only polling, the processed label, and the stable `message_id` as duplicate guards. The Worker deduplicates message IDs if n8n retries delivery.

## Intake and daily digest

- The Google Sheets intake workflow expects columns such as `email`, `first_name`, `last_name`, `role`, `company`, `website`, `industry`, and `notes`. Configure the Worker URL and API credential before enabling it.
- The daily digest workflow requires an authenticated Outreach Studio API credential and a Telegram chat ID. Set its schedule to the owner’s timezone.
- Keep the reply workflow's IMAP `postProcessAction` set to `nothing` until the Worker confirms ingest. Never let an integration bypass the Worker policy or directly send generated replies.

### Controlled automatic interest replies
The Worker now optionally sends a single contextual response to a direct affirmative reply, not to an automatic or ambiguous response. Leave `AUTO_REPLY_MODE` unset or `off` until testing. Set `test` and the consenting owner's **exact** `AUTO_REPLY_TEST_RECIPIENT` as deployment variables for a controlled rehearsal. Do not put real addresses or secret values in the public repository. The test requires an actual opt-in test lead and sent OpenReach lead-generation message with a matching stored RFC Message-ID. Reply from that mailbox with a simple yes. Check the inbound status, `reply_dispatches` and actual inbox/Sent evidence. The worker matches the incoming message to the original by In-Reply-To, validates the received native Zoho ID against provider headers, and uses Zoho's threaded Reply API. The current token must have both messages.READ and messages.CREATE (or messages.ALL); if it lacks READ, the worker safely holds, not sends.

Only after confirming the rehearsal, a deliberate operator change to `AUTO_REPLY_MODE=live` permits eligible Covera direct-affirmative first replies. It additionally checks Zoho inbound DMARC authentication. Unmatched, ambiguous, duplicate, automated, pricing or commitment messages remain for human review; opt-outs stop outreach. An uncertain send remains reserved; check Zoho Sent before taking action. Alternate contacts in holiday notices/referrals appear in the Replies view for review only, not automatically enrolled or contacted. Do not automatically contact the original sender after a holiday return; review actual correspondence first. For a branded response, `AUTO_REPLY_FOOTER_HTML` may contain the approved Alex signature (do not reuse the administrator's personal signature). See https://www.zoho.com/mail/help/api/post-reply-to-an-email.html and https://www.zoho.com/mail/help/api/get-email-header.html.

For an authenticated dashboard rehearsal, open Replies → Controlled reply test, enter an inbox you control, and explicitly confirm. This saves a two-hour test-only setting, does not change first-touch campaign settings, and never enables live mode. The test setting automatically expires to off. Turn it off after verifying the reply. If an operator later deliberately enables live mode via the Worker variable, first remove the `controlled_reply_test` test override from the authorized D1 config after ensuring the rehearsal is reconciled. The public `/health` response contains the static feature marker `reply_workflow: controlled-v1` for release verification without exposing mail or credentials.
