import { availableAiModels, modelPreferences, setActiveAiModel } from './models';
import type { Env } from '../env';
import { HttpError, jsonResponse, normalizeText } from '../http';
import covera from '../../public/covera.json';
import { PROMPT_VERSION, buildDraftMessages, buildScoringMessages } from './prompts';
import { chooseCoveraDraft } from './covera';
import { runJson } from './client';
import { draftJsonSchema, draftResult, scoreJsonSchema, scoreResult } from './schemas';
import { buildPersonalizationPlan } from '../services/personalization';
import { DEFAULT_OUTREACH_SETTINGS } from '../services/outreachSettings';
import { renderDraftEmail } from '../services/emailRenderer';
import { validateDraftQuality } from '../services/draftQuality';
import type { LeadRow } from '../types';

export async function handleAiModelsGet(env: Env): Promise<Response> {
  return jsonResponse({
    ok: true,
    provider: env.AI_PROVIDER || 'cloudflare_ai_gateway',
    models: availableAiModels(env),
    ...(await modelPreferences(env)),
    fallbackModel: env.DEFAULT_AI_MODEL,
    gateway: env.AI_GATEWAY_ID,
    promptVersion: PROMPT_VERSION,
  });
}

export async function handleAiModelPost(body: Record<string, unknown>, env: Env): Promise<Response> {
  const model = normalizeText(body.model, 200);
  if (!model) throw new HttpError(400, 'model is required');
  if (body.writingModel !== undefined && typeof body.writingModel !== 'string')
    throw new HttpError(400, 'Invalid writing model');
  await setActiveAiModel(env, model, body.writingModel?.trim());
  return handleAiModelsGet(env);
}

// Fixed fictional fixtures only. No lead, configuration or queue writes.
export async function handleAiPreview(body: Record<string, unknown>, env: Env) {
  const model = normalizeText(body.model, 200);
  const niche = covera.niches.find((n) => n.label === body.niche);
  if (
    !availableAiModels(env).includes(model) ||
    !niche ||
    !['auto','leads', 'draft', 'score'].includes(String(body.task))
  )
    throw new HttpError(400, 'Choose an available model, industry and test');
  const lead = {
    company: niche.company,
    industry: niche.aliases[0]!,
    country: 'NG',
    domain: 'sample.example',
    company_website: 'https://sample.example',
    role: null,
    first_name: null,
    source: 'directory',
    notes: 'Verified business inbox',
  } as LeadRow;
  const workspace = { ...covera,cta:body.task==='leads'?covera.leadCta:covera.cta, website: '', version: 1, demoMode: true };
  const settings = {
    ...DEFAULT_OUTREACH_SETTINGS,
    senderName: 'Abdul',
    fallbackGreeting: 'Hello',
    cta: workspace.cta,
  };
  const info = { model, promptVersion: PROMPT_VERSION, company: lead.company };
  if (body.task === 'score') {
    const score = await runJson(
      env,
      model,
      buildScoringMessages(lead, workspace),
      scoreJsonSchema,
      scoreResult,
    );
    return jsonResponse({ ...info, score });
  }
  const plan = buildPersonalizationPlan(lead, settings, workspace);
  const draft =
    body.task === 'auto' || body.task==='leads'
      ? await chooseCoveraDraft(env, model, lead, body.task==='leads'?covera.leadProofTemplate:covera.template)
      : await runJson(env, model, buildDraftMessages(plan), draftJsonSchema, draftResult, {
          maxTokens: 1200,
        });
  if (!draft) return jsonResponse({ ...info, hold: true });
  const rendered = renderDraftEmail(draft.body, lead, settings);
  const quality = validateDraftQuality(
    draft.subject,
    rendered,
    lead,
    plan.strategy,
    draft.body,
    settings,
    'strict',
    workspace,
  );
  return jsonResponse({
    ...info,
    subject: draft.subject,
    body: rendered,
    warnings: quality.warnings,
    words: quality.word_count,
  });
}
