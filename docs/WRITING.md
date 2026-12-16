# How Covera writes and sends first emails

**A prospect should recognise a real task in the first few seconds and be able to reply “yes”.** The offer is a one-page example. A positive reply is a commitment for Covera to prepare it. Follow-ups, conversations and fulfilment stay with the owner.

[Read the exact system prompts and fictional inputs](PROMPT_EXAMPLES.md) · [Review the approved scenarios](../public/covera.json) · [Open the launch checklist](LAUNCH.md)

## What the Explee evidence supports

I checked section 5.5 of the local REA report against the saved request and response in `explee-reverse-engineered/bodies2/request-683-{request,response}.bin` and the summary in `web-bundle-evidence.json`. The latter reports 42 parsed scripts, zero parse failures and partial coverage. The separate JavaScript application analysis produced an error. The report understates the available static evidence.

There is one uncached English draft in this capture. The request carries segment, company, domain, contact and role fields. The company description is empty in this sample. The result contains a two-word subject, about 65 words of copy, a specific product reference, a brief offer and one permission question. It also carries language metadata. The capture cannot establish where the product reference came from, the private system prompt, the model, performance across niches, conversion rates or paid sending behaviour.

Openreach borrows that writing structure. It uses original examples and a configured sender identity. It avoids claiming that the sender is a founder, has reviewed a site or knows about a problem. The capture files and contact data stay outside the project.

## What runs for each prospect

1. **Find an eligible business.** Search by country and keywords. Exclude prior domains, suppressed addresses and unverified or personal inboxes. If the directory lacks an industry, check the company category and description via [Hunter Company Enrichment](https://hunter.io/api-documentation/). This can add one lookup per qualifying domain. A missing record, different domain, conflicting returned country, unsupported industry or two competing supported categories leaves the business for manual review. A provider failure stops that run. Keywords and business names alone cannot authorise an industry.
2. **Score the fit.** The scoring model receives the workspace profile and lead data. The prompt allocates up to 40 points for industry, 30 for service fit, 20 for geography and 10 for the contact. The model estimates these values. The Worker separately enforces the saved total threshold, initially 80. The profile initially targets logistics, real estate and professional services. Adjust the business profile and discovery keywords together before expanding. Support for an industry in the library does not guarantee a qualifying score.
3. **Write within the selected mode.** In Autopilot the writer receives exactly the two subject and workflow pairs for the industry and can select one or hold. The Worker assembles the greeting, company, optional automation sentence, offer, question and signature. Both Autopilot review and live mode use this same process. For a manual lead without a fixed campaign template, the writer generates an original subject and body using available facts, role and offer. Those drafts require approval. A custom campaign template takes precedence over original generation.
4. **Check the copy.** For Covera, use a two-to-five-word subject, 55–100 words including the signature, one question and the exact offer and CTA. For known industries the body needs an industry term. Check for unsupported claims, hype, placeholders, links and sender errors. These checks cannot prove the truth of original prose. Review the source before approving it. A malformed structured result gets one correction attempt. Autopilot holds a failed selection, without generic substitutions. Original generation has one additional copy repair pass. Manual repair of a stored draft can make up to two repair passes.
5. **Authorise and deliver.** Only a fresh discovery under an explicitly authorised live rule is eligible. The Worker matches the entire subject and body against the approved library before approval and at delivery. It also verifies the prompt version, recipient, sender, rule, time window, caps, suppression and replies. Changing the model affects future requests. It does not regenerate queued mail. Pause Autopilot before changing policy. A changed workflow, sender or prompt version can park queued messages for review.
6. **Handle responses.** Inbound replies stop outbound delivery. Stop requests trigger suppression. The classifier suggests a next action. Review replies in Zoho and record completion in Openreach.

## What niche-specific means

| Business | Customer action | Useful handoff |
| --- | --- | --- |
| Logistics | Request a freight quote or pickup | Route and load size to pricing, or collection window to dispatch |
| Real estate | Request a viewing or property match | Listing reference and preferred time to the agent |
| Professional services | Ask for a proposal or consultation | Scope and deadline to the person preparing the proposal |
| Education | Ask about admission or a course | Entry year or start date to admissions |
| Healthcare | Request a time or check visiting hours | Time preference to reception without medical details |
| Online retail | Ask about stock or a bulk order | Product and size to a stock alert, or quantity to sales |
| Software | Request a demo or integration guidance | Use case or tool to a product specialist |
| Payments | Ask about onboarding or checkout | Sales channel or platform to the appropriate team |

### Sample first email

**Freight quote requests**

> Hello,
>
> I'm reaching out from Covera Tech Limited.
>
> When someone asks for a shipping quote, a website form could collect the pickup location, destination and load size. Your pricing team would get those details in one message.
>
> We build websites and automate follow-up. I can put together a one-page example for Harbour Freight.
>
> Would you like to see it? Just reply “yes” and I’ll send it over.
>
> Best regards,  
> Abdul

The company is fictional. Delivery adds the configured footer, address and opt-out instructions. Mentioning that the email was automated is optional and off for a new live setup.

## Switch models without rewriting the prompts

1. Configure the account, named gateway and `CF_AI_TOKEN` using [Cloudflare’s setup guide](https://developers.cloudflare.com/ai-gateway/get-started/). The Worker uses [chat completions](https://developers.cloudflare.com/ai-gateway/usage/rest-api/) and the `cf-aig-gateway-id` header. Restrict access to the settings and preview endpoints. Review gateway logging, retention, spend and retries before processing real lead data.
2. Check actual model availability in the intended account. Set `DEFAULT_AI_MODEL` and comma-separated `AVAILABLE_AI_MODELS`. The deployed names are candidates, and access is unverified. Switching between configured IDs in Settings takes effect via D1 without redeploying. Adding IDs requires a configuration update. An optional `dynamic/<route>` ID delegates upstream changes to [Cloudflare Dynamic Routing](https://developers.cloudflare.com/ai-gateway/features/routing/dynamic-routing/usage/). The stored ID then identifies the route. Consult gateway logs to identify the underlying model.
3. Keep provider keys inside the gateway. Check [Cloudflare billing and provider credential precedence](https://developers.cloudflare.com/ai-gateway/features/unified-billing/). For third-party models, `AI_BYOK_ONLY=true` requests provider credentials and prevents fallback to prepaid credits. The default is false. Workers AI billing is managed separately. Rotate the Worker secret through Wrangler when changing the Cloudflare token.
4. Start with strict JSON Schema. For a candidate supporting JSON object mode instead, put its exact ID in `AI_JSON_OBJECT_MODELS`. The Worker then includes the schema in the system prompt and validates the response locally. Avoid routes whose models cannot all accept the same request shape. There is no silent retry on a more expensive model at the application level. Gateway routes and retry policies can add calls.
5. Open **Settings → AI models**. Select the scoring and reply model, then the writer. Use **Test before switching** on the unsaved selections. Run lead scoring, Autopilot selection and original drafting on the same fictional companies for each candidate. The private dashboard uses real inference, which can cost money. The public demo simulates these tests. The preview never adds leads, saves settings or queues mail. **Save models** only after reviewing results.
6. Check cost per acceptable draft. Divide total inference charges, including corrections, by the number of usable drafts. Count wrong niches, invented facts, invalid JSON, generic text, missed opt-outs and holds separately. Compare at least the three target industries, repeat the runs and inspect the first original drafts yourself. Verify reply classification separately with controlled inboxes. Use the cheaper candidate only when its results are acceptable. Revert by saving the prior choices.

## Maintenance and release

- [Prompt builders](../src/ai/prompts.ts) define the shared instructions, task prompts and version. [Selection and exact matching](../src/ai/covera.ts) control automatic copy. [Quality checks](../src/services/draftQuality.ts) apply to the rendered email. Model credentials are never part of these prompts.
- When expanding a niche, add exact directory aliases, specific vocabulary, a fictional company and reviewed scenarios to [the library](../public/covera.json). Update the tests, bump the prompt version and review all variations with both disclosure settings. Pause live sending before deploying a library change. Existing installations using the older fixed template must save and authorise a fresh rule.
- Run `pnpm prompts:export`, `pnpm demo:build`, `pnpm check`, `pnpm test` and `pnpm exec wrangler deploy --dry-run`. Automated tests mock AI, Hunter and Zoho. Passing them confirms application behaviour, not provider permissions, model quality or inbox delivery. Complete the [production checklist](LAUNCH.md) before live outreach.

