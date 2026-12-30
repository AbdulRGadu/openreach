import type { Env } from '../env.ts';
import { isDryRun } from '../env.ts';
import type { LeadRow, MessageRow, ReplyMatchStatus } from '../types.ts';
import { ensureFooter, escapeHtml, detectReplyOptOut, domainOf } from '../util/text.ts';
import { isSuppressed, unsubTokenFor } from '../suppression';
import { internetId, resolveZohoReply, sendMail, ZohoError } from '../zoho';
import { recordEvent } from '../db';
import { nicheFor } from './niches.ts';

export function explicitInterest(text: string): boolean {
  const value = text.trim().replace(/[.!\s]+$/, '').replace(/\s+/g, ' ').toLowerCase();
  return /^(?:yes(?:,? please)?|(?:yes|sure),? (?:please )?send (?:it|the details|more details|more information)(?: over)?|(?:yes,? )?(?:i am|i'm) interested|(?:yes,? )?please (?:send|share) (?:more|more details|more information|the details)|yes,? (?:i'd|i would) like to (?:know|hear|learn) more)$/.test(value);
}

export function automaticSubject(subject: string): boolean {
  return /^(?:\s*(?:automatic reply|auto(?:matic)?[- ]?response|out of (?:the )?office|away from (?:the )?office|undeliverable|delivery (?:status|failure|delayed))\b)/i.test(subject);
}

export function alternateContacts(text: string, lead: LeadRow, ownAddresses: string[]): string[] {
  if (detectReplyOptOut(text) || !/\b(?:contact|reach|email|speak|refer)\b/i.test(text)) return [];
  const candidates = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [];
  const own = new Set([lead.email, ...ownAddresses].map(x => (x || '').toLowerCase()));
  return [...new Set(candidates.map(x => x.toLowerCase()))]
    .filter(x => !own.has(x) && domainOf(x) === lead.domain.toLowerCase()).slice(0,5);
}

function safeLabel(value: string | null | undefined): string {
  const text = (value ?? '').trim();
  return /^[\p{L}\p{N} .&’'()-]{2,70}$/u.test(text) && !/\b(?:ignore|instructions?|prompt|password|click here|unsubscribe|guarantee)\b/i.test(text) ? text : '';
}

/** Only approved service and industry scenarios enter unattended copy; never
 * inject new reply text, free-form lead notes, or a model-generated promise. */
export function coveraInterestReply(lead: LeadRow, outbound: MessageRow, brandFooter = ''): string | null {
  const company = safeLabel(lead.company);
  const originalBody = outbound.body ?? '';
  if (!company || !/\b(?:finds?|find)\s+(?:potential|relevant|new)\s+(?:business\s+)?(?:customers|clients|businesses|companies)\b/i.test(originalBody) ||
      !/reply\s*(?:[“"'‘])?yes/i.test(originalBody)) return null;
  const idea = nicheFor(lead.industry)?.outreach?.find(x => x.subject === outbound.subject?.replace(/^\[Openreach test\]\s*/i, ''));
  if (!idea) return null;
  const first = safeLabel(lead.first_name);
  const intro = first ? `Hi ${first},` : 'Hi there,';
  const suffix = brandFooter ? '' : '\n\nBest regards,\nAlex\nAI Outreach Assistant | Covera Tech';
  return `${intro}\n\nPerfect, thanks for getting back to us. I'm Alex, Covera Tech's AI outreach assistant.\n\nHere's how it could work for ${company}: tell us the types of companies you want as customers, and we can set up the system to find relevant businesses, prepare personalised introductions and follow up on interested replies. ${idea.workflow}\n\nYou can choose when your team takes over or keep human approval in the loop.\n\nWhat types of companies would you ideally like to reach? That way, we can put together a realistic example for your business. If you prefer, we can arrange a short call to walk through the setup.${suffix}`;
}

export type AutoReplyResult = {state:'off'|'review'|'held'|'sent'|'failed'|'unknown'|'duplicate'; reason:string};

export async function recordAlternateContacts(env: Env, lead: LeadRow, inboundId: string, classification: 'out_of_office'|'referral_to_colleague', text: string): Promise<string[]> {
  const candidates = alternateContacts(text,lead,[env.FROM_EMAIL,env.OUTREACH_CC_EMAIL]);
  const review: string[] = [];
  for (const email of candidates) {
    if (await isSuppressed(env.DB,email,domainOf(email))) continue;
    if (await env.DB.prepare('SELECT id FROM leads WHERE email=?1').bind(email).first()) continue;
    const inserted = await env.DB.prepare(`INSERT OR IGNORE INTO reply_alternates (inbound_id,original_lead_id,email,source_type)
      VALUES (?1,?2,?3,?4)`).bind(inboundId,lead.id,email,classification).run();
    if ((inserted.meta.changes ?? 0)>0) review.push(email);
  }
  return review;
}

interface ReplyArgs {
  lead:LeadRow|null;
  outbound:MessageRow|null;
  inboundId:string;
  matchStatus:ReplyMatchStatus;
  fromEmail:string;
  subject:string;
  replyText:string;
  messageId:string|null;
  inReplyTo:string|null;
  classification:string;
  confidence:number;
  workspaceBusiness:string;
  trustedIngress:boolean;
}

export function autoReplyGate(env:Env,a:ReplyArgs): string | null {
  if (env.AUTO_REPLY_MODE !== 'test' && env.AUTO_REPLY_MODE !== 'live') return 'off';
  if (isDryRun(env)) return 'dry_run';
  if (!a.trustedIngress || !a.lead || !a.outbound || a.lead.is_demo) return 'unverified_ingress';
  if (env.AUTO_REPLY_MODE === 'test' && a.fromEmail !== env.AUTO_REPLY_TEST_RECIPIENT?.trim().toLowerCase()) return 'outside_test_allowlist';
  if (a.workspaceBusiness !== 'Covera Tech Limited') return 'unsupported_workspace';
  if (a.matchStatus !== 'matched_by_in_reply_to' || !internetId(a.messageId) ||
      internetId(a.inReplyTo) !== internetId(a.outbound.zoho_message_id) || !internetId(a.outbound.zoho_message_id)) return 'unverified_thread';
  if (a.fromEmail !== a.lead.email || a.fromEmail !== a.outbound.to_email ||
      a.outbound.from_email?.toLowerCase() !== env.FROM_EMAIL?.toLowerCase() ||
      a.fromEmail === env.FROM_EMAIL?.toLowerCase()) return 'recipient_mismatch';
  if (a.classification !== 'positive_interest' || a.confidence < .9 || !explicitInterest(a.replyText) ||
      automaticSubject(a.subject) || detectReplyOptOut(a.replyText)) return 'not_clear_interest';
  if (!a.subject.trim().toLowerCase().startsWith('re:') || a.subject.replace(/^re:\s*/i,'').toLowerCase() !== a.outbound.subject?.toLowerCase()) return 'subject_mismatch';
  if (!coveraInterestReply(a.lead,a.outbound)) return 'unsupported_offer';
  return null;
}

export async function dispatchControlledReply(env: Env, a: ReplyArgs): Promise<AutoReplyResult> {
  const reject = autoReplyGate(env,a);
  if (reject) return {state:reject==='off'?'off':'review',reason:reject};
  const lead=a.lead!, outbound=a.outbound!, from=env.FROM_EMAIL.toLowerCase();
  // Re-check actual provider and suppression before creating the durable claim.
  if (await isSuppressed(env.DB,lead.email,lead.domain)) return {state:'held',reason:'suppressed'};
  const footer=env.AUTO_REPLY_FOOTER_HTML?.trim() ?? '';
  const text=coveraInterestReply(lead,outbound,footer)!;
  let resolved:string|null;
  try {
    resolved=await resolveZohoReply(env,{inboundInternetId:internetId(a.messageId)!,parentInternetId:internetId(outbound.zoho_message_id)!,
      sender:lead.email, mailbox:from,requireDmarc:env.AUTO_REPLY_MODE==='live'});
  } catch { return {state:'held',reason:'provider_lookup_failed'}; }
  if (!resolved) return {state:'held',reason:'native_thread_unverified'};
  let content=ensureFooter(text,footer);
  content+='<p style="font:12px/1.6 Arial;color:#555">To stop these emails, reply “stop”.';
  if (env.PHYSICAL_ADDRESS) content+='<br>'+escapeHtml(env.PHYSICAL_ADDRESS);
  if (env.UNSUB_SECRET && /^https:\/\//.test(env.PUBLIC_BASE_URL)) {
    const url=new URL('/unsubscribe',env.PUBLIC_BASE_URL);
    url.searchParams.set('l',lead.id); url.searchParams.set('t',await unsubTokenFor(env,lead.id));
    content+='<br><a href="'+escapeHtml(url.href)+'">Unsubscribe</a>';
  }
  content+='</p>';
  // Claim once, even concurrent deliveries or different inbound IDs. Fail shut
  // for newer replies, non-positive lead state, suppression or another claim.
  const claim=await env.DB.prepare(`INSERT OR IGNORE INTO reply_dispatches (inbound_id,outbound_id,lead_id,state)
     SELECT ?1,?2,?3,'claimed' WHERE EXISTS(SELECT 1 FROM leads WHERE id=?3 AND email=?4 AND status='replied_positive' AND is_demo=0)
      AND NOT EXISTS(SELECT 1 FROM suppression WHERE (kind='email' AND value=?4) OR (kind='domain' AND value=?5))
      AND NOT EXISTS(SELECT 1 FROM messages r WHERE r.lead_id=?3 AND r.direction='inbound' AND r.id<>?1
          AND r.created_at >= (SELECT sent_at FROM messages WHERE id=?2))
      AND NOT EXISTS(SELECT 1 FROM messages o WHERE o.lead_id=?3 AND o.direction='outbound' AND o.status='sent' AND o.id<>?2
          AND o.sent_at >= (SELECT sent_at FROM messages WHERE id=?2))
      AND EXISTS(SELECT 1 FROM messages WHERE id=?2 AND direction='outbound' AND status='sent' AND to_email=?4)`)
    .bind(a.inboundId,outbound.id,lead.id,lead.email,lead.domain).run();
  if ((claim.meta.changes??0)===0) return {state:'held',reason:'already_claimed_or_newer_activity'};
  const finish= async(state:'sent'|'failed'|'unknown'|'held',code:string|null,providerId:string|null=null)=>{
    await env.DB.prepare("UPDATE reply_dispatches SET state=?1,error_code=?2,provider_message_id=?3,updated_at=datetime('now') WHERE inbound_id=?4 AND state='claimed'")
      .bind(state,code,providerId,a.inboundId).run();
  };
  try {
    if (await isSuppressed(env.DB,lead.email,lead.domain)) { await finish('held','suppressed'); return {state:'held',reason:'suppressed'}; }
    const sent=await sendMail(env,{to:lead.email,from,subject:a.subject,content},resolved);
    if (sent.dryRun) { await finish('held','dry_run');return {state:'held',reason:'dry_run'}; }
    await finish('sent',null,sent.providerMessageId??sent.internetMessageId);
  } catch(e) {
    const state=e instanceof ZohoError && e.status>=400 && e.status<500 && e.kind!=='uncertain' ? 'failed':'unknown';
    await finish(state,state==='failed'?'provider_rejected':'reconcile_sent');
    return {state,reason:state==='failed'?'provider_rejected':'reconcile_sent'};
  }
  await recordEvent(env.DB,lead.id,'automatic_reply_sent',{inbound_id:a.inboundId,outbound_id:outbound.id});
  await env.DB.prepare("UPDATE messages SET suggested_reply=?1,next_action='automatic_reply_sent' WHERE id=?2").bind(text,a.inboundId).run();
  await env.DB.prepare("UPDATE leads SET next_action='wait_for_reply_no_auto_follow_up' WHERE id=?1 AND status='replied_positive'").bind(lead.id).run();
  return {state:'sent',reason:'provider_accepted'};
}
