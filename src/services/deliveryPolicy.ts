import { isCoveraTemplate,isLeadTemplate } from './niches';
import covera from '../../public/covera.json';
import { isDryRun, type Env } from '../env';
import type { CampaignRow, SenderProfileRow } from '../types';

export const configured = (value?: string) => !!value?.trim() && !/^replace[-_]/i.test(value.trim());
export function deliveryChecks(env: Env) {
  return {
    'Zoho Mail credentials': [
      env.ZOHO_CLIENT_ID,
      env.ZOHO_CLIENT_SECRET,
      env.ZOHO_REFRESH_TOKEN,
      env.ZOHO_ACCOUNT_ID,
    ].every(configured),
    'Reply opt-outs and webhook secret':
      configured(env.N8N_WEBHOOK_SECRET) && env.REPLY_BASED_OPT_OUT_ENABLED === 'true',
    'Business address': configured(env.PHYSICAL_ADDRESS),
    'Public unsubscribe link':
      !!env.UNSUB_SECRET &&
      /^https:\/\/[\w.-]+\/?$/.test(env.PUBLIC_BASE_URL) &&
      !env.PUBLIC_BASE_URL.includes('your-outreach-studio'),
    'Live delivery enabled': !isDryRun(env),
  };
}

export function validCampaign(c: CampaignRow, sender: SenderProfileRow) {
  return (
    c.status === 'active' &&
    c.daily_cap <= 5 &&
    c.domain_weekly_cap === 1 &&
    isCoveraTemplate(c.initial_template) &&
    c.quality_policy === 'strict' &&
    c.offer === covera.offer &&
    c.cta === (isLeadTemplate(c.initial_template)?covera.leadCta:covera.cta) &&
    !c.follow_up_enabled &&
    sender.is_verified &&
    sender.is_active &&
    sender.sender_email === sender.reply_email
  );
}
