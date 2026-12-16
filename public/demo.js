'use strict';
// This adapter lives in memory only. No mutations are forwarded to the Worker.
let sandbox;
async function demoRequest(path, { method = 'GET', body = {} } = {}) {
  if (!sandbox) sandbox = buildDemo(await preset);
  return structuredClone(sandbox(path, method, body));
}
function buildDemo(copy) {
  const stamp = () => new Date().toISOString();
  const id = () => crypto.randomUUID();
  const sender = {
    id: 'demo',
    name: 'Covera Tech',
    sender_email: 'hello@covera.example',
    reply_email: 'hello@covera.example',
    display_name: copy.businessName,
    sender_name: 'Abdul',
    greeting: 'Hi',
    fallback_greeting: 'Hello',
    signoff: 'Best regards',
    is_active: 1,
    is_verified: 1,
    quality_policy: 'strict',
  };
  const profiles = [sender],
    settings = {
      senderEmail: sender.sender_email,
      senderName: sender.sender_name,
      senderDisplayName: copy.businessName,
      greeting: 'Hi',
      fallbackGreeting: 'Hello',
      signoff: 'Best regards',
    };
  const campaigns = [
    'New business clients',
    'Business websites',
    'Logistics automation',
    'Property enquiries',
  ].map((name, i) => ({
    id: 'campaign' + i,
    name,
    status: i === 3 ? 'paused' : 'active',
    sender_profile_id: 'demo',
    sender_profile_name: sender.name,
    send_days: '1,2,3,4,5',
    send_window: '09:00-16:00',
    timezone: 'Africa/Lagos',
    daily_cap: 5,
    domain_weekly_cap: 1,
    quality_policy: 'strict',
    initial_template: i===0 ? copy.leadProofTemplate : copy.proofTemplate,
    cta: i===0?copy.leadCta:copy.cta,
    offer: copy.offer,
  }));
  let rule = {
    mode: 'live',
    campaign_id: campaigns[0].id,
    keywords: 'logistics, real estate, consulting',
    country: 'NG',
    threshold: 80,
    last_run: stamp(),
    result: '2 companies checked · 2 new leads · 1 approved',
  };
  const leads = [],
    messages = [],
    suppression = [],
    replies = [];
  const brands = [
    'Oakline',
    'Marula',
    'Iroko',
    'Westbay',
    'Eden',
    'Cedar',
    'Redwood',
    'Pinecrest',
    'Cobalt',
    'Beryl',
    'Greenfield',
    'Luma',
    'Aster',
    'Brightway',
    'Rainwood',
    'Silverleaf',
    'Brookfield',
    'Palma',
    'Seabird',
    'Northgate',
    'Stonebridge',
    'Acorn',
    'Oceanview',
    'Goldleaf',
    'Harbour',
    'Maple',
    'Onyx',
    'Sundale',
    'Peak',
    'Dovetail',
  ];
  const sectors = [
    'Realty',
    'Consulting',
    'Freight',
    'Estates',
    'Homes',
    'Partners',
    'Express',
    'Properties',
    'Interiors',
    'Advisory',
    'Logistics',
    'Group',
  ];
  let seq = 0;
  function addLead(input = {}, date = stamp()) {
    const i = seq++,
      sector = sectors[Math.floor(i / brands.length) % sectors.length];
    const company = input.company || brands[i % brands.length] + ' ' + sector;
    const email = input.email || 'hello@' + company.toLowerCase().replace(/\s/g, '') + i + '.example';
    const lead = {
      id: id(),
      company,
      email,
      domain: email.split('@')[1],
      campaign_id: campaigns[[0, 1, 2, 0, 1, 2, 3, 0, 1, 0][i % 10]].id,
      role: 'Business enquiries',
      industry: [
        'Real estate',
        'Consulting',
        'Freight',
        'Real estate',
        'Real estate',
        'Consulting',
        'Logistics',
        'Real estate',
        'Professional services',
        'Professional services',
        'Logistics',
        'Consulting',
      ][sectors.indexOf(sector)],
      segment: 'professional_services',
      source: 'directory',
      fit_score: 81 + (i % 17),
      fit_reason: 'Handles customer enquiries and requests for quotes.',
      status: 'scored',
      country: 'Nigeria',
      updated_at: date,
      created_at: date,
      ...input,
    };
    leads.unshift(lead);
    return lead;
  }
  function message(l, status = 'draft', date = stamp()) {
    const niche = copy.niches.find((n) => n.aliases.includes(l.industry?.toLowerCase())) || copy.niches[2];
    const template=campaigns.find(c=>c.id===l.campaign_id)?.initial_template||copy.template;
    const prospecting=[copy.leadTemplate,copy.leadProofTemplate].includes(template);
    const m = {
      id: id(),
      lead_id: l.id,
      campaign_id: l.campaign_id,
      lead_company: l.company,
      lead_email: l.email,
      lead_segment: l.segment,
      lead_industry: l.industry,
      ...sampleEmail(
        copy,
        (prospecting?niche.outreach:niche.ideas)?.[0]||niche.outreach?.[0]||niche.ideas[0],
        l.company || 'your company',
        template,
        sender,
      ),
      ai_model: 'Simulation',
      prompt_version: 'Demo',
      direction: 'outbound',
      status,
      draft_quality_status: 'passed',
      sendability_status: 'sendable',
      profile_snapshot: '{}',
      validation_warnings: '[]',
      recommended_offer: copy.offer,
      recommended_cta: prospecting?copy.leadCta:copy.cta,
      updated_at: date,
      created_at: date,
      to_email: l.email,
      from_email: sender.sender_email,
      sent_at: status === 'sent' ? date : null,
      scheduled_at: status === 'queued' ? new Date(Date.now() + messages.length * 60000).toISOString() : null,
    };
    l.status = status === 'draft' ? 'drafted' : status;
    messages.unshift(m);
    return m;
  }
  function reply(l, m) {
    const content = m.recommended_cta===copy.leadCta?'Yes, please send the example. How would you choose which companies to contact for us?':[
      'Yes, please send the example. Can it assign enquiries to different team members?',
      'That sounds useful. Could you show us how it works for quotes?',
      'We’d like to see an example for our bookings.',
    ][replies.length % 3];
    replies.unshift({
      id: id(),
      lead_id: l.id,
      lead_company: l.company,
      from_email: l.email,
      body: content,
      summary: content,
      original_body: m.body,
      original_subject: m.subject,
      classification: 'positive_interest',
      match_status: 'matched',
      next_action: 'send_example',
      suggested_reply: 'Thanks for getting back to me. I’ll put together an example for ' + l.company + '.',
      created_at: m.created_at,
    });
    l.status = 'replied_positive';
    l.last_reply_classification = 'positive_interest';
  }
  const volumes = [
    4, 8, 5, 6, 9, 5, 8, 9, 5, 4, 6, 10, 5, 8, 7, 4, 5, 8, 6, 10, 7, 8, 4, 6, 9, 8, 12, 7, 10, 8,
  ];
  volumes.forEach((n, i) => {
    const date = dateKey(29 - i) + 'T09:00:00Z';
    for (let j = 0; j < n; j++) {
      const l = addLead({}, date),
        m = message(l, 'sent', date);
      if (j < [0, 1, 0, 2, 1, 3, 1, 1, 0, 1, 2, 1, 3, 2][(i + 12) % 14]) reply(l, m);
    }
    for (let j = 0; j < i % 3; j++) addLead({}, date);
  });
  for (let i = 0; i < 7; i++) message(addLead(), i < 3 ? 'draft' : 'queued');
  replies.filter((r) => r.created_at.slice(0, 10) < dateKey(3)).forEach((r) => (r.next_action = 'no_action'));
  const summary = () => {
    const activity = volumes.map((_, i) => {
      const day = dateKey(29 - i),
        count = (a, key) => a.filter((m) => m[key]?.startsWith(day)).length;
      return {
        day,
        sent: count(messages, 'sent_at'),
        leads: count(leads, 'created_at'),
        replies: count(replies, 'created_at'),
      };
    });
    return {
      dailyCap: 20,
      sendsToday: activity.at(-1).sent,
      draftsAwaiting: messages.filter((m) => m.status === 'draft').length,
      queue: { total: messages.filter((m) => m.status === 'queued').length },
      repliesNeedingAction: replies.filter(
        (r) => r.next_action === 'send_example' && r.created_at.slice(0, 10) >= dateKey(3),
      ).length,
      activity,
    };
  };
  const models = {
    models: ['Demo', 'Demo Mini'],
    activeModel: 'Demo Mini',
    writingModel: 'Demo',
    gateway: 'Offline simulation',
    promptVersion: 'Demo',
  };
  return (path, method, b) => {
    const url = new URL(path, location.origin),
      q = (k) => url.searchParams.get(k);
    const [, resource, key, op] = url.pathname.split('/');
    if (resource === 'overview' || resource === 'stats') return summary();
    if (resource === 'autopilot') {
      if (method === 'PUT') {
        rule = { ...rule, ...b };
        if (b.mode !== 'off')
          Object.assign(campaigns.find((c) => c.id === rule.campaign_id),{
              initial_template: b.goal==='leads'?(b.showProof?copy.leadProofTemplate:copy.leadTemplate):(b.showProof?copy.proofTemplate:copy.template),
              cta:b.goal==='leads'?copy.leadCta:copy.cta,
              name:b.goal==='leads'?'New business clients':'Website enquiries'
          });
      }
      if (key === 'run') {
        const l = addLead({ campaign_id: rule.campaign_id, fit_score: 94,company: brands[seq%brands.length]+' Freight', industry:'Logistics',segment:'logistics' });
        if (l.fit_score >= rule.threshold) {
          const m = message(l, rule.mode === 'live' ? 'sent' : 'draft');
          if (m.status === 'sent') reply(l, m);
          rule.result =
            l.company +
            ' · ' +
            (m.status === 'sent'
              ? 'Email and reply simulated. Open Replies to read it.'
              : 'Open Drafts to review the email.');
        } else rule.result = l.company + ' · Below minimum fit';
        rule.last_run = stamp();
        return rule;
      }
      return {
        rule,
        campaign: campaigns.find((c) => c.id === rule.campaign_id),
        ready: true,
        dryRun: true,
        checks: {
          'Simulated lead search': true,
          'Sample business profile': true,
          'Outbound delivery disabled': true,
        },
      };
    }
    if (resource === 'leads') {
      if (key) {
        const lead = leads.find((l) => l.id === key);
        if (op === 'score') {
          lead.status = 'scored';
          lead.fit_score = 91;
        }
        if (op === 'draft') {
          const old = messages.find((m) => m.lead_id === key && m.status === 'draft');
          return { message: old || message(lead) };
        }
        if (b.notes) lead.notes = b.notes;
        if (b.action) {
          lead.status = b.action === 'reactivate' ? 'new' : b.action;
          replies
            .filter((r) => r.lead_id === key)
            .forEach((r) => (r.next_action = b.action === 'resolve_replies' ? 'no_action' : b.action));
        }
        return {
          lead,
          messages: messages.filter((m) => m.lead_id === key),
          events: [{ event: 'Created', created_at: lead.created_at }],
        };
      }
      if (b.leads)
        return {
          results: b.leads.map((l) => {
            if (leads.some((item) => item.email === l.email)) return { result: 'duplicate_email' };
            const item = addLead({
              ...l,
              first_name: l.firstName,
              last_name: l.lastName,
              status: 'new',
              fit_score: null,
              campaign_id: null,
            });
            return { id: item.id, result: 'inserted' };
          }),
        };
      const result = leads.filter(
        (l) =>
          (!q('status') || l.status === q('status')) &&
          (!q('segment') || l.segment === q('segment')) &&
          (!q('q') ||
            [l.company, l.email, l.first_name, l.last_name]
              .join(' ')
              .toLowerCase()
              .includes(q('q').toLowerCase())),
      );
      return { total: result.length, leads: result.slice(+q('offset'), +q('offset') + +q('limit')) };
    }
    if (resource === 'pipeline') {
      const items = leads.filter((l) => l.status === 'new').slice(0, 5);
      items.forEach((l) => {
        l.fit_score = 90;
        message(l);
      });
      return { scored: items.length, drafted: items.length, errors: [] };
    }
    if (resource === 'messages') {
      const m = messages.find((m) => m.id === key);
      if (method === 'PATCH') Object.assign(m, b);
      if (op === 'approve') m.status = 'queued';
      if (op === 'cancel') m.status = 'rejected';
      if (op === 'needs-review') m.status = 'needs_review';
      if (op === 'reschedule') m.scheduled_at = b.scheduledAt;
      if (b.messageIds) {
        const queued = messages.filter((m) => b.messageIds.includes(m.id));
        queued.forEach((m) => {
          m.status = 'queued';
          m.scheduled_at = b.scheduledAt;
        });
        return { queued, blocked: [] };
      }
      return {
        message: m,
        queued: !!op,
        messages: messages.filter((m) =>
          q('status') === 'review' ? ['draft', 'needs_review'].includes(m.status) : q('status') === m.status,
        ),
      };
    }
    if (resource === 'campaigns') {
      let campaign = campaigns.find((c) => c.id === key);
      if (op === 'leads') leads.filter((l) => b.leadIds.includes(l.id)).forEach((l) => (l.campaign_id = key));
      if (op === 'stop-unsent') {
        const rows = messages.filter((m) => m.campaign_id === key && ['draft', 'queued'].includes(m.status));
        rows.forEach((m) => (m.status = 'rejected'));
        return { stopped: rows.length };
      }
      if (op === 'clone' || (!key && method === 'POST')) {
        campaign = {
          ...(campaign || campaigns[0]),
          id: id(),
          status: 'draft',
          name: op === 'clone' ? campaign.name + ' copy' : b.name,
        };
        campaigns.unshift(campaign);
      }
      if (!op && method !== 'GET')
        Object.entries(b).forEach(
          ([k, v]) => (campaign[k.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase())] = v),
        );
      for (const c of campaigns) {
        const audience = leads.filter((l) => l.campaign_id === c.id);
        c.audience_count = audience.length;
        c.sent_count = messages.filter((m) => m.campaign_id === c.id && m.status === 'sent').length;
        c.replied_count = audience.filter((l) => l.last_reply_classification).length;
        c.queued_count = messages.filter((m) => m.campaign_id === c.id && m.status === 'queued').length;
      }
      return {
        campaigns,
        campaign,
        profile: sender,
        audience: leads
          .filter((l) => l.campaign_id === key)
          .map((l) => ({ ...l, campaign_status: l.status === 'scored' ? 'eligible' : l.status })),
        events: [],
      };
    }
    if (resource === 'replies')
      return {
        replies: replies.filter((r) => !q('classification') || r.classification === q('classification')),
      };
    if (resource === 'suppression') {
      if (method === 'POST') suppression.unshift({ id: id(), ...b, created_at: stamp() });
      if (method === 'DELETE')
        suppression.splice(
          suppression.findIndex((x) => x.id === key),
          1,
        );
      return { suppression };
    }
    if (resource === 'workspace-profile') {
      if (method === 'PUT') Object.assign(copy, b);
      return { profile: { ...copy, demoMode: true }, issues: [] };
    }
    if (resource === 'sender-profiles') {
      if (method !== 'GET') throw Error('Sender identities can only be changed in a signed-in workspace.');
      return { profiles };
    }
    if (resource === 'admin') {
      if (key === 'replies') return { attempts: [] };
      if (key === 'ai') {
        if (op === 'model') {
          models.activeModel = b.model;
          models.writingModel = b.writingModel;
        }
        if (op === 'preview') {
          const niche = copy.niches.find((n) => n.label === b.niche);
          const info = { company: niche.company, model: b.model, promptVersion: 'Simulation' };
          if (b.task === 'score')
            return {
              ...info,
              score: {
                fit_score: 85,
                fit_reason: 'Fictional business with a relevant customer enquiry workflow.',
              },
            };
          const idea=b.task==='leads'?niche.outreach?.[0]:b.task==='draft'?(niche.ideas[1]||niche.outreach?.[1]):niche.ideas[0];
          if(!idea)return {...info,hold:true};
          const draft = sampleEmail(
            copy,
            idea,
            niche.company,
            b.task==='leads'?copy.leadProofTemplate:copy.template,
            sender,
          );
          return { ...info, ...draft, words: draft.body.split(/\s+/).length, warnings: [] };
        }
        return models;
      }
      if (method === 'POST') Object.assign(settings, b);
      return { settings };
    }
    if (resource === 'demo') {
      location.assign('/admin');
      return {};
    }
    throw Error('This action requires a signed-in workspace.');
  };
}
