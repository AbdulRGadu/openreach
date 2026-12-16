import covera from '../../public/covera.json';
import { isDryRun, type Env } from '../env';
import { HttpError, jsonResponse, normalizeText } from '../http';
import { getLead, handleLeadsPost } from '../leads';
import { draftLead, scoreLead } from '../pipeline';
import { handleMessageApprove } from '../messages';
import { isSuppressed } from '../suppression';
import { dayString } from '../util/time';
import { getWorkspaceProfile, profileIssues } from './workspaceProfile';
import {
  getCampaign,
  getSenderProfile,
  handleCampaignLeadPost,
  handleCampaignPost,
  senderProfileSettings,
} from './campaigns';
import { nicheFor,campaignIdeas } from './niches';
import { matchesCoveraDraft } from '../ai/covera';
import { companyContext, findCompanies, lookupInbox } from './hunter';
import { configured, deliveryChecks, validCampaign } from './deliveryPolicy';
import type { CampaignRow } from '../types';

interface Rule {
  revision: string;
  mode: 'off' | 'review' | 'live';
  campaign_id: string;
  keywords: string;
  country: string;
  threshold: number;
  cursor: number;
  last_run: string | null;
  result: string | null;
}
async function readRule(env: Env) {
  return env.DB.prepare('SELECT * FROM autopilot WHERE id=1').first<Rule>();
}
async function checks(env: Env) {
  const p = await getWorkspaceProfile(env);
  return {
    'Covera business profile':
      !p.demoMode && p.businessName === covera.businessName && !profileIssues(p).length,
    'Hunter API key': configured(env.HUNTER_API_KEY),
    'Cloudflare AI scoring':
      configured(env.CF_AI_TOKEN) && configured(env.CF_ACCOUNT_ID) && configured(env.AI_GATEWAY_ID),
    ...deliveryChecks(env),
  };
}
function requireSetup(ready: Awaited<ReturnType<typeof checks>>, live: boolean) {
  const discovery = ['Covera business profile', 'Hunter API key', 'Cloudflare AI scoring'];
  const missing = Object.entries(ready).filter(
    ([name, value]) => !value && (live || discovery.includes(name)),
  );
  if (missing.length) throw new HttpError(409, 'Set up ' + missing.map(([name]) => name).join(', '));
}
export async function autopilotStatus(env: Env) {
  const rule = await readRule(env);
  const campaign = rule ? await getCampaign(env, rule.campaign_id) : null;
  const setup = await checks(env);
  const ready =
    !!campaign?.sender_profile_id &&
    !!validCampaign(campaign, await getSenderProfile(env, campaign.sender_profile_id)) &&
    setup['Covera business profile'] &&
    setup['Hunter API key'] &&
    setup['Cloudflare AI scoring'];
  // Only disclose rule configuration, never the internal lock and authorization revision.
  return jsonResponse({
    ok: true,
    rule: rule && {
      mode: rule.mode,
      campaign_id: rule.campaign_id,
      keywords: rule.keywords,
      country: rule.country,
      threshold: rule.threshold,
      last_run: rule.last_run,
      result: rule.result,
    },
    campaign,
    ready,
    checks: setup,
    dryRun: isDryRun(env),
  });
}

export async function setAutopilot(env: Env, body: Record<string, unknown>) {
  const mode = body.mode;
  if (mode === 'off') {
    await env.DB.batch([
      env.DB.prepare(
        "UPDATE autopilot SET mode='off',revision=?1,updated_at=datetime('now') WHERE id=1",
      ).bind(crypto.randomUUID()),
      env.DB
        .prepare(`UPDATE messages SET status='needs_review',sendability_status='needs_review',scheduled_at=NULL,
        status_reason='Autopilot paused. Regenerate before sending.',next_action='manual_review',updated_at=datetime('now')
        WHERE status IN ('approved','queued') AND id IN (SELECT message_id FROM automatic_outreach)`),
    ]);
    return autopilotStatus(env);
  }
  if (mode !== 'review' && mode !== 'live') throw new HttpError(400, 'Choose review or live mode');
  if (mode === 'live' && body.authorize !== true) throw new HttpError(400, 'Authorize this campaign first');
  requireSetup(await checks(env), mode === 'live');
  const country = normalizeText(body.country, 4).toUpperCase();
  const keywords = normalizeText(body.keywords, 160);
  const threshold = Number(body.threshold);
  if (
    !/^[A-Z]{2}$/.test(country) ||
    !/[a-z]/i.test(keywords) ||
    !Number.isInteger(threshold) ||
    threshold < 70 ||
    threshold > 100
  )
    throw new HttpError(400, 'Use a two-letter country code, keywords and a fit score from 70 to 100');
  const sender = await getSenderProfile(env, normalizeText(body.senderProfileId, 80));
  if (!sender.is_active || !sender.is_verified) throw new HttpError(409, 'Select a verified sender');
  if (body.goal !== undefined && !['leads','website'].includes(String(body.goal))) throw new HttpError(400,'Choose a campaign goal');
  const leads=body.goal==='leads';
  const template = leads
   ? (body.showProof===true?covera.leadProofTemplate:covera.leadTemplate)
   : (body.showProof === true ? covera.proofTemplate : covera.template);
  const previous = await readRule(env);
  let campaign = previous && (await getCampaign(env, previous.campaign_id));
  if (
    !campaign ||
    campaign.initial_template !== template ||
    campaign.sender_profile_id !== sender.id ||
    !validCampaign(campaign, sender)
  ) {
    const res = await handleCampaignPost(
      {
        name: leads?'New business clients · Covera':'Website enquiries · Covera',
        objective: leads?'Show how automated prospecting could lead to a qualified reply.':'Show how a website could handle customer enquiries.' ,
        status: 'active',
        senderProfileId: sender.id,
        timezone: 'Africa/Lagos',
        dailyCap: 5,
        domainWeeklyCap: 1,
        sendDays: '1,2,3,4,5',
        sendWindow: '09:00-16:00',
        qualityPolicy: 'strict',
        followUpEnabled: false,
        initialTemplate: template,
        offer: covera.offer,
        cta: leads?covera.leadCta:covera.cta,
      },
      env,
    );
    campaign = (await res.json<{ campaign: CampaignRow }>()).campaign;
  }
  const cursor = previous?.country === country && previous.keywords === keywords ? previous.cursor : 0;
  await env.DB.prepare(
    `INSERT OR REPLACE INTO autopilot
    (id,campaign_id,revision,mode,keywords,country,threshold,cursor)
    VALUES (1,?1,?2,?3,?4,?5,?6,?7)`,
  )
    .bind(campaign.id, crypto.randomUUID(), mode, keywords, country, threshold, cursor)
    .run();
  return autopilotStatus(env);
}

// Only newly discovered, verified business inboxes are eligible in the current run.
// A revision change invalidates outstanding automatic jobs, including across pauses.
export async function runAutopilot(env: Env) {
  const rule = await readRule(env);
  if (!rule || rule.mode === 'off') return 'Autopilot is off';
  const lock = await env.DB.prepare(
    `UPDATE autopilot SET lock_until=unixepoch()+600
    WHERE id=1 AND revision=?1 AND lock_until<unixepoch()`,
  )
    .bind(rule.revision)
    .run();
  if (!lock.meta.changes) return 'Search already running';
  let result = 'Search incomplete';
  let cursor = rule.cursor;
  let stage = 'campaign settings';
  let imported = 0,
    held = 0,
    drafted = 0,
    approved = 0;
  try {
    requireSetup(await checks(env), rule.mode === 'live');
    const campaign = await getCampaign(env, rule.campaign_id);
    const sender = await getSenderProfile(env, campaign.sender_profile_id!);
    const today = dayString(campaign.timezone);
    if (
      !validCampaign(campaign, sender) ||
      (campaign.start_date && today < campaign.start_date) ||
      (campaign.end_date && today > campaign.end_date)
    )
      throw new Error('Campaign paused, changed or outside its dates');
    if (rule.mode === 'live') {
      const pending = await env.DB.prepare(
        `SELECT count(*) AS n FROM messages
        WHERE campaign_id=?1 AND status IN ('approved','queued','sending','send_unknown')`,
      )
        .bind(campaign.id)
        .first<{ n: number }>();
      if ((pending?.n ?? 0) >= campaign.daily_cap) {
        result = 'Waiting for the existing queue to clear';
        return result;
      }
    }
    stage = 'Hunter discovery';
    const companies = await findCompanies(env.HUNTER_API_KEY!, rule.country, rule.keywords, cursor);
    for (const company of companies) {
      if ((await readRule(env))?.revision !== rule.revision) return 'Settings changed. Search stopped.';
      stage = 'Hunter lookup';
      const domain = normalizeText(company.domain, 190).toLowerCase();
      const name = normalizeText(company.organization, 80);
      if (
        !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) ||
        !/^[\p{L}\p{N} .&’'()-]{2,70}$/u.test(name) ||
        (name.includes('.') && /\.\w{2,}/.test(name)) ||
        sender.sender_email.endsWith('@' + domain)
      )
        continue;
      if (await env.DB.prepare('SELECT 1 FROM leads WHERE domain=?1 LIMIT 1').bind(domain).first()) continue;
      if (await isSuppressed(env.DB, '', domain)) continue;
      const { email, industry: listedIndustry } = await lookupInbox(env.HUNTER_API_KEY!, domain);
      if (!email || (await isSuppressed(env.DB, email, domain))) continue;
      let industry = normalizeText(listedIndustry, 120);
      let description = '';
      if (!industry) {
        stage = 'Hunter company details';
        const context = await companyContext(env.HUNTER_API_KEY!, domain, rule.country);
        const supported = context.industries.filter((value) => nicheFor(value));
        const targets = new Set(supported.map((value) => nicheFor(value)?.label));
        if (targets.size === 1) industry = supported[0]!;
        description = context.description;
      }
      stage = 'lead import';
      const response = await handleLeadsPost(
        {
          leads: [
            {
              email,
              company: name,
              companyWebsite: 'https://' + domain,
              country: rule.country,
              industry,
              source: 'directory',
              notes: ['Hunter · verified business inbox', description].filter(Boolean).join('\n'),
            },
          ],
        },
        env,
      );
      const id = (await response.json<{ results: { id?: string }[] }>()).results[0]?.id;
      if (!id) continue;
      imported++;
      await handleCampaignLeadPost(campaign.id, { leadIds: [id] }, env);
      if (!campaignIdeas(industry,campaign.initial_template).length) {
        await env.DB.prepare(
          `UPDATE leads SET status='manual_review',next_action='manual_review',
          fit_reason='No matching industry scenario for this campaign. Check company details before drafting.'
          WHERE id=?1 AND status='new'`,
        )
          .bind(id)
          .run();
        held++;
        continue;
      }
      stage = 'AI scoring';
      const lead = await scoreLead(env, await getLead(env, id));
      if ((lead.fit_score ?? 0) < rule.threshold) continue;
      stage = 'draft quality';
      const draft = await draftLead(env, lead);
      drafted++;
      if (draft.status === 'needs_review') held++;
      if (
        rule.mode !== 'live' ||
        draft.campaign_id !== campaign.id ||
        draft.status !== 'draft' ||
        draft.validation_warnings !== '[]' ||
        !matchesCoveraDraft(draft, lead, campaign.initial_template, senderProfileSettings(sender, campaign))
      )
        continue;
      stage = 'automatic approval';
      await handleMessageApprove(draft.id, env, {
        revision: rule.revision,
        body: draft.body!,
        subject: draft.subject!,
      });
      approved++;
    }
    cursor = companies.length < 2 || cursor >= 10000 ? 0 : cursor + companies.length;
    result = `${companies.length} companies checked · ${imported} new leads · ${drafted} drafts · ${held} held · ${approved} approved`;
  } catch (err) {
    const details =
      err instanceof HttpError || (err instanceof Error && /^Hunter HTTP \d+$/.test(err.message))
        ? ' · ' + err.message
        : '';
    result = 'Stopped at ' + stage + details + ' · ' + imported + ' imported · ' + approved + ' approved';
  } finally {
    await env.DB.prepare(
      `UPDATE autopilot SET last_run=datetime('now'),result=?1,cursor=?2,lock_until=0
      WHERE id=1 AND revision=?3`,
    )
      .bind(result, cursor, rule.revision)
      .run();
  }
  return result;
}
