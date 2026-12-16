import {campaignIdeas,isLeadTemplate} from '../services/niches.ts';
import { z } from 'zod';
import covera from '../../public/covera.json';
import type { Env } from '../env';
import type { LeadRow, MessageRow } from '../types';
import type { OutreachSettings } from '../services/outreachSettings';
import { renderDraftEmail } from '../services/emailRenderer';
import { runJson } from './client';
import { PROMPT_VERSION, buildSelectionMessages } from './prompts';

type Prospect = Pick<LeadRow, 'company' | 'industry' | 'role' | 'country' | 'first_name' | 'notes'>;
type Niche = (typeof covera.niches)[number];


function safeCompany(value: string | null): value is string {
  return (
    !!value &&
    /^[\p{L}\p{N} .&’'()-]{2,70}$/u.test(value) &&
    !/\.\w{2,}|\b(?:ignore|instructions?|prompt|system message|password|click here|unsubscribe|urgent|guaranteed)\b/i.test(
      value,
    )
  );
}

function compose(idea: Niche['ideas'][number], company: string, template: string) {
  return {
    subject: idea.subject,
    body: template.replace('{{workflow}}', idea.workflow).replace('{{company_name}}', () => company),
  };
}

// The model chooses a coherent subject + workflow pair or abstains. No generated
// prose, notes, research, URL or model explanation enters unattended email.
export async function chooseCoveraDraft(env: Env, model: string, prospect: Prospect, template: string) {
  const choices=campaignIdeas(prospect.industry,template);
  if(!choices.length || !safeCompany(prospect.company)) return null;
  const options = choices.map((idea) => idea.subject);
  const allowed = [...options, 'hold'];
  const schema = z
    .object({ subject: z.string().refine((s) => allowed.includes(s), 'Choose an exact subject or hold') })
    .strict();
  const result = await runJson(
    env,
    model,
    buildSelectionMessages(prospect,choices,isLeadTemplate(template)),
    {
      type: 'object',
      additionalProperties: false,
      properties: { subject: { type: 'string', enum: allowed } },
      required: ['subject'],
    },
    schema,
    { maxTokens: 300 },
  );
  const idea = choices.find((x) => x.subject === result.subject);
  return idea ? compose(idea, prospect.company, template) : null;
}

export function matchesCoveraDraft(
  message: Pick<MessageRow, 'subject' | 'body' | 'prompt_version'>,
  lead: Prospect,
  template: string | null,
  settings: OutreachSettings,
) {
  const idea = campaignIdeas(lead.industry,template).find((x) => x.subject === message.subject);
  if (
    !idea ||
    !template ||
    message.prompt_version !== PROMPT_VERSION ||
    !safeCompany(lead.company)
  )
    return false;
  const candidate = compose(idea, lead.company, template);
  return message.body === renderDraftEmail(candidate.body, lead, settings);
}
