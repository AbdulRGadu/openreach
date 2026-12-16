'use strict';
const preview = new URLSearchParams(location.search).has('demo');
const preset = fetch('/covera.json').then((r) => r.json());
const icon = (name) => {
  const wrap = document.createElement('span');
  wrap.innerHTML = `<svg class="icon" aria-hidden="true"><use href="/assets/icons.svg#${name}"/></svg>`;
  return wrap.firstChild;
};
const action = (label, glyph, onclick, cls = '') =>
  el('button', { class: cls, onclick }, glyph ? icon(glyph) : null, label);
const pages = {
  pipeline: 'Overview',
  leads: 'Leads',
  campaigns: 'Campaigns',
  auto: 'Autopilot',
  drafts: 'Drafts',
  replies: 'Replies',
  queue: 'Send queue',
  sent: 'Sent',
  suppression: 'Do not contact',
  settings: 'Settings',
  add: 'Add leads',
};
function initStudio() {
  document.querySelectorAll('[data-icon]').forEach((i) => i.replaceWith(icon(i.dataset.icon)));
  $('#menu').onclick = () =>
    $('#menu').setAttribute('aria-expanded', document.body.classList.toggle('menu-open'));
  $('#shade').onclick = () => $('#menu').click();
  $('#account').onclick = () => switchTab('settings');
  $('#quick-search').onclick = async () => {
    await switchTab('leads');
    $('#f-q').focus();
  };
  $('#see-all').onclick = () => switchTab('campaigns');
  if (preview) {
    $('#logout span').textContent = 'Sign in';
    $('#demo-badge').textContent = 'Demo · No delivery';
    $('#demo-badge').classList.remove('hidden');
    $('#workspace-demo-seed').hidden = true;
    $('#workspace-demo-clear').textContent = 'Exit demo';
  }
  window.addEventListener('popstate', () => switchTab(location.hash.slice(1) || 'pipeline'));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('#modal-wrap').classList.contains('hidden')) closeLayer('modal');
      else if (!$('#drawer-wrap').classList.contains('hidden')) closeLayer('drawer');
      else if (document.body.classList.contains('menu-open')) $('#menu').click();
    }
  });
  document.querySelectorAll('input[placeholder],textarea[placeholder]').forEach((input) => {
    if (!input.labels?.length && !input.hasAttribute('aria-label'))
      input.setAttribute('aria-label', input.placeholder);
  });
  for (const select of document.querySelectorAll('select')) {
    if (!select.labels.length && !select.hasAttribute('aria-label'))
      select.setAttribute('aria-label', select.options[0]?.text || select.id.replaceAll('-', ' '));
  }
  // Keep the configuration sections directly accessible without one long form.
  const settings = $('#tab-settings');
  const sections = [...settings.children];
  const nav = el('div', { class: 'toolbar' });
  sections.forEach((section, i) => {
    const tab = action(section.querySelector('h2')?.textContent || 'Preferences', null, () => {
      sections.forEach((s) => (s.hidden = s !== section));
      [...nav.children].forEach((b) => b.setAttribute('aria-pressed', b === tab));
    });
    nav.append(tab);
  });
  settings.prepend(nav);
  nav.firstChild.click();
  for (const block of ['modal', 'drawer']) {
    const layer = $('#' + block + '-wrap');
    const panel = layer.querySelector('.' + block);
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.tabIndex = -1;
    let origin;
    new MutationObserver(() => {
      const visible = !layer.classList.contains('hidden');
      $('#app').inert = visible;
      if (visible) {
        origin = document.activeElement;
        panel.focus();
      } else origin?.focus();
    }).observe(layer, { attributes: true, attributeFilter: ['class'] });
  }
}
function workspaceName(name) {
  if (!name) return;
  $('#company').textContent = name;
  $('#account').textContent = name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  $('.monogram').textContent = name[0];
}
function pageHeader(tab) {
  $('#page-title').textContent = pages[tab];
  document.title = pages[tab] + ' · Openreach';
  const buttons = [];
  if (tab === 'pipeline' || tab === 'leads') {
    buttons.push(action('Add leads', 'user-round-plus', () => switchTab('add')));
    if (tab === 'pipeline')
      buttons.push(
        action(
          'New campaign',
          'plus',
          async () => {
            await switchTab('campaigns');
            fillCampaignForm();
          },
          'primary',
        ),
      );
    else buttons.push(action('Find leads', 'search', () => switchTab('auto'), 'primary'));
  }
  if (tab === 'add') buttons.push(action('Back to leads', null, () => switchTab('leads')));
  $('#actions').replaceChildren(...buttons);
  document.querySelectorAll('#tabs button').forEach((b) => {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
}
function renderCounts(s) {
  $('#count-drafts').textContent = s.draftsAwaiting || '';
  $('#count-replies').textContent = s.repliesNeedingAction || '';
  $('#count-queue').textContent = s.queue.total || '';
  $('#count-replies').title = 'Replies needing action';
  $('#count-drafts').title = 'Drafts awaiting review';
  const meter = el('progress', {
    value: s.sendsToday,
    max: s.dailyCap || 1,
    'aria-label': 'Daily send capacity',
  });
  $('#stats').replaceChildren(
    el(
      'div',
      { class: 'row' },
      el('span', { class: 'grow' }, 'Daily sends'),
      el('strong', {}, s.sendsToday + ' / ' + s.dailyCap),
    ),
    meter,
  );
}
function dashboard(stats, campaigns, automation) {
  renderCounts(stats);
  $('#mode').textContent = preview ? '' : automation.dryRun ? 'Dry run · No delivery' : 'Live delivery';
  const draw = () => drawActivity(stats);
  $('#period').onchange = draw;
  draw();
  drawPilot(automation);
  const attention = stats.attention || [];
  $('#overview-attention').replaceChildren(
    ...(attention.length
      ? [
          el(
            'div',
            { class: 'card' },
            el('h2', {}, 'Needs attention'),
            ...attention.slice(0, 4).map((item) =>
              el(
                'div',
                { class: 'row issue' },
                el('b', {}, item.lead_company || item.lead_email),
                el('span', { class: 'grow muted' }, item.status_reason || item.status.replaceAll('_', ' ')),
                action('Review', 'arrow-right', () =>
                  item.status === 'needs_review' ? openDraft(item.id) : switchTab('queue'),
                ),
              ),
            ),
          ),
        ]
      : []),
  );
  const table = el(
    'table',
    {},
    el(
      'thead',
      {},
      el('tr', {}, ...['Campaign', 'Status', 'Leads', 'Sent', 'Replies', ''].map((t) => el('th', {}, t))),
    ),
  );
  const body = el('tbody');
  campaigns.slice(0, 5).forEach((c, i) => {
    const open = () => openCampaign(c.id).catch((e) => toast(e.message, true));
    body.append(
      el(
        'tr',
        { onclick: open },
        el(
          'td',
          {},
          el(
            'button',
            { class: 'campaign-link' },
            el(
              'span',
              { class: 'tile tile-' + i },
              icon(['workflow', 'globe', 'truck', 'building-2', 'briefcase-business'][i]),
            ),
            c.name,
          ),
        ),
        el('td', {}, chip(c.status, 'st-')),
        ...[c.audience_count, c.sent_count, c.replied_count].map((n) => el('td', {}, n || 0)),
        el('td', {}, icon('chevron-right')),
      ),
    );
  });
  table.append(body);
  $('#recent').replaceChildren(
    campaigns.length
      ? table
      : el('div', { class: 'empty' }, 'No campaigns yet. Start with Autopilot or create a campaign above.'),
  );
}
const dateKey = (days = 0) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
const shortDate = (key) =>
  new Date(key + 'T12:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
const series = [
  ['sent', 'Emails sent', '#315bf6'],
  ['replies', 'Replies', '#069f88'],
];
const hiddenSeries = new Set();
function drawActivity(stats) {
  const length = Number($('#period').value);
  const rows = Array.from({ length }, (_, i) => {
    const day = dateKey(length - i - 1);
    return stats.activity.find((a) => a.day === day) || { day, sent: 0, replies: 0, leads: 0 };
  });
  const sum = (key) => rows.reduce((n, row) => n + row[key], 0);
  const metrics = [
    ['New leads', sum('leads'), 'users', 'leads'],
    ['Emails sent', sum('sent'), 'send', 'sent'],
    ['Replies', sum('replies'), 'messages-square', 'replies'],
    ['In queue', stats.queue.total, 'clock-3', 'queue'],
  ];
  $('#overview-summary').replaceChildren(
    ...metrics.map(([name, n, glyph, tab]) =>
      el(
        'button',
        {
          class: 'metric',
          onclick: () => switchTab(tab),
          title: name === 'In queue' ? 'Current queue' : 'Last ' + length + ' days',
        },
        el('span', {}, icon(glyph), name),
        el('strong', {}, n.toLocaleString('en-US')),
      ),
    ),
  );
  $('#legend').replaceChildren(
    ...series.map(([k, label, color]) =>
      el(
        'button',
        {
          'aria-pressed': !hiddenSeries.has(k) + '',
          onclick: () => {
            if (hiddenSeries.has(k)) hiddenSeries.delete(k);
            else if (!hiddenSeries.size) hiddenSeries.add(k);
            drawActivity(stats);
          },
        },
        el('i', { style: 'background:' + color }),
        label,
      ),
    ),
  );
  const container = $('#chart');
  const visible = series.filter(([key]) => !hiddenSeries.has(key));
  const max = Math.max(4, ...rows.flatMap((r) => visible.map(([key]) => r[key])));
  const step = Math.ceil(max / 4);
  const x = (i) => (i * 600) / (length - 1),
    y = (v) => 180 - (180 * v) / (step * 4);
  const chart = el('div', {
    class: 'plot',
    tabindex: '0',
    role: 'group',
    'aria-label': 'Daily activity in UTC. Use left and right arrows for daily values.',
  });
  let shapes = '';
  for (const [key, , color] of visible) {
    const points = rows.map((r, i) => [x(i), y(r[key])]);
    const path = points.reduce((d, [a, b], i) => {
      if (!i) return `M0 ${b}`;
      const [px, py] = points[i - 1],
        dx = (a - px) * 0.38;
      return `${d} C${px + dx} ${py} ${a - dx} ${b} ${a} ${b}`;
    }, '');
    shapes += `<defs><linearGradient id="${key}-fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".16"/><stop offset="1" stop-color="${color}" stop-opacity=".01"/></linearGradient></defs>
    <path d="${path}V180H0Z" fill="url(#${key}-fill)"/><path d="${path}" stroke="${color}" stroke-width="2.5" fill="none" vector-effect="non-scaling-stroke"/>`;
  }
  chart.innerHTML = `<svg viewBox="0 0 600 180" preserveAspectRatio="none" aria-hidden="true">${shapes}</svg>`;
  for (let i = 0; i < 5; i++)
    chart.append(
      el('span', { class: 'hline', style: 'top:' + i * 25 + '%' }, el('span', {}, (4 - i) * step)),
    );
  const ticks = Math.min(6, Math.max(2, Math.floor(container.clientWidth / 66)));
  for (let i = 0; i <= ticks; i++) {
    const idx = Math.round((i * (length - 1)) / ticks);
    chart.append(
      el(
        'span',
        {
          class: 'tick',
          style: `left:${x(idx) / 6}%;transform:translateX(${i === 0 ? 0 : i === ticks ? -100 : -50}%)`,
        },
        shortDate(rows[idx].day),
      ),
    );
  }
  const marker = el('div', { class: 'marker', hidden: true, 'aria-live': 'polite' });
  let index = length - 1;
  function inspect(idx) {
    index = Math.min(length - 1, Math.max(0, idx));
    const row = rows[index];
    marker.hidden = false;
    marker.style.left = x(index) / 6 + '%';
    marker.replaceChildren(
      el(
        'div',
        { class: 'tip', style: index > length / 2 ? 'right:8px' : 'left:8px' },
        el('b', {}, shortDate(row.day)),
        ...visible.map(([k, label]) => el('div', {}, label + ' · ' + row[k])),
      ),
      ...visible.map(([k, , c]) => el('i', { style: `background:${c};top:${y(row[k]) / 1.8}%` })),
    );
  }
  chart.onpointermove = (e) =>
    inspect(
      Math.round(((e.clientX - chart.getBoundingClientRect().left) * (length - 1)) / chart.clientWidth),
    );
  chart.onpointerleave = chart.onblur = () => (marker.hidden = true);
  chart.onfocus = () => inspect(index);
  chart.onkeydown = (e) => {
    if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      inspect(index + (e.key === 'ArrowLeft' ? -1 : 1));
    }
  };
  chart.append(marker);
  container.replaceChildren(chart);
  if (!sum('sent') && !sum('replies'))
    chart.append(el('div', { class: 'chart-empty' }, 'No email activity in this period'));
}
function drawPilot({ rule, campaign, ready, dryRun, checks }) {
  const mode = rule?.mode || 'off';
  const on =
    mode !== 'off' &&
    ready &&
    (mode !== 'live' || Object.values(checks).every(Boolean)) &&
    !rule?.result?.startsWith('Stopped');
  const stateLabel = on ? (mode === 'live' ? 'Running' : 'Review only') : mode === 'off' ? 'Off' : 'Blocked';
  const wave = el('div', { class: 'wave', 'aria-hidden': 'true' });
  wave.innerHTML =
    '<svg viewBox="0 0 400 126" preserveAspectRatio="none">' +
    Array.from(
      { length: 31 },
      (_, i) =>
        `<path d="M-15 ${53 + i * 2} C90 ${144 - i * 4} 109 ${-45 + i * 5} 205 ${59 + i * 0.6} S330 ${12 - i * 2} 423 ${64 + i * 1.9}" stroke="hsl(${193 + i * 1.4} 100% ${75 - i * 0.65}%)" opacity="${0.85 - i * 0.013}" stroke-width="1.2" fill="none"/>`,
    ).join('') +
    '</svg>';
  $('#pilot').replaceChildren(
    el(
      'div',
      { class: 'row' },
      icon('zap'),
      el('h2', { class: 'grow' }, 'Autopilot'),
      el('span', { class: on ? 'running' : 'inactive' }, stateLabel),
    ),
    el(
      'p',
      {},
      on
        ? mode === 'live'
          ? 'Finding leads and sending first emails.'
          : 'Finding leads and preparing drafts.'
        : 'Find leads and prepare outreach on a schedule.',
    ),
    wave,
    el(
      'div',
      { class: 'pilot-info' },
      on
        ? `${campaign.daily_cap} emails / day · ${campaign.send_window.replace('-', ' – ')}`
        : 'Delivery requires a verified sender',
    ),
    el(
      'div',
      { class: 'row' },
      action(
        mode === 'off' ? 'Set up Autopilot' : 'Manage Autopilot',
        'sliders-horizontal',
        () => switchTab('auto'),
        'grow',
      ),
      on ? action('Pause', 'pause', () => pausePilot()) : null,
    ),
  );
}
async function pausePilot() {
  try {
    await api('/autopilot', { method: 'PUT', body: { mode: 'off' } });
    toast('Autopilot stopped. Existing automatic jobs are no longer authorized.');
    await loadOverview();
    if (state.tab === 'auto') await loadAutomation();
  } catch (e) {
    toast(e.message, true);
  }
}
async function loadAutomation() {
  const [a, { profiles }, copy] = await Promise.all([api('/autopilot'), api('/sender-profiles'), preset]);
  const r = a.rule;
  const root = $('#auto-content');
  const field = (label, node) => el('label', {}, label, node);
  const keywords = el('input', {
    value: r?.keywords || 'logistics, real estate, consulting',
    required: true,
    maxlength: 160,
  });
  const country = el('input', {
    value: r?.country || 'NG',
    required: true,
    pattern: '[A-Za-z]{2}',
    maxlength: 2,
  });
  const threshold = el('input', {
    type: 'number',
    min: 70,
    max: 100,
    value: r?.threshold || 80,
    required: true,
  });
  const sender = el(
    'select',
    { required: true },
    ...profiles
      .filter((p) => p.is_active && p.is_verified)
      .map((p) => el('option', { value: p.id }, p.sender_email)),
  );
  if (a.campaign) sender.value = a.campaign.sender_profile_id;
  const mode = el(
    'select',
    {},
    el('option', { value: 'review' }, 'Find leads and create drafts'),
    el('option', { value: 'live' }, 'Find leads and send first emails'),
  );
  mode.value = r?.mode === 'live' ? 'live' : 'review';
  const goal = el('select',{id:'auto-goal'},
    el('option',{value:'leads'},'Find new business clients'),
    el('option',{value:'website'},'Handle website enquiries'));
  const savedTemplate = a.campaign?.initial_template;
  goal.value = !savedTemplate || [copy.leadTemplate,copy.leadProofTemplate].includes(savedTemplate) ? 'leads':'website';
  const proof = el('input', {
    type: 'checkbox',
    checked: !savedTemplate || [copy.leadProofTemplate,copy.proofTemplate].includes(savedTemplate),
  });
  const auth = el('input', { type: 'checkbox' });
  const consent = el(
    'label',
    { class: 'authorization' },
    auth,
    'I authorize these industry-specific first emails for eligible businesses in this market. I’ve checked the sender, reply handling, opt-out link and permission to contact them.',
  );
  mode.onchange = () => {
    auth.required = mode.value === 'live';
    consent.hidden = !auth.required;
    auth.checked = false;
  };
  mode.onchange();
  const feedback = el('p', { role: 'status', class: 'feedback' });
  const submit = el(
    'button',
    { class: 'primary', type: 'submit' },
    r?.mode && r.mode !== 'off' ? 'Save changes' : 'Start Autopilot',
  );
  const form = el(
    'form',
    { class: 'card stack' },
    el('h2', {}, 'Find new leads'),
    el(
      'p',
      { class: 'muted' },
      preview
        ? 'This demo simulates discovery and delivery. Refresh to reset.'
        : 'Each weekday run checks up to two companies through Hunter and scores verified business inboxes. Searches and missing industry lookups can use Hunter credits.',
    ),
    field('What should we offer?',goal),
    field('Business keywords, separated by commas', keywords),
    el('div', { class: 'grid two' }, field('Country code', country), field('Minimum fit score', threshold)),
    field('Verified sender', sender),
    field('Automation', mode),
    el('label', { class: 'authorization' }, proof, 'Mention that Covera automated this email'),
    consent,
    el('div', { class: 'row' }, submit),
    feedback,
  );
  form.onsubmit = async (e) => {
    e.preventDefault();
    submit.disabled = true;
    try {
      await api('/autopilot', {
        method: 'PUT',
        body: {
          country: country.value,
          threshold: +threshold.value,
          keywords: keywords.value,
          senderProfileId: sender.value,
          mode: mode.value,
          goal:goal.value,
          showProof: proof.checked,
          authorize: auth.checked,
        },
      });
      await loadAutomation();
      toast('Autopilot saved. Run a search now or wait for the next scheduled run.');
    } catch (e) {
      feedback.textContent = e.message;
      feedback.className = 'feedback bad';
    } finally {
      submit.disabled = false;
    }
  };
  const status = el(
    'div',
    { class: 'card stack' },
    el('h2', {}, preview ? 'Demo setup' : 'Launch checklist'),
    ...Object.entries(a.checks).map(([key, value]) =>
      el(
        'div',
        { class: 'row ' + (value ? 'good' : 'muted') },
        icon(value ? 'circle-check' : 'circle-dashed'),
        key,
      ),
    ),
    el(
      'small',
      { class: 'muted' },
      preview
        ? 'These are fictional leads and sample messages.'
        : 'These checks confirm configuration only. Verify delivery and replies with a mailbox you control.',
    ),
    action('Sender settings', 'settings', async () => {
      await switchTab('settings');
      $('#tab-settings .toolbar button:last-child').click();
    }),
  );
  let examples=[];
  const choice=el('select',{id:'auto-example'});
  const sampleLink=el('a',{target:'_blank',rel:'noopener'},'Preview the one-page example');
  const mail = el(
    'div',
    { class: 'card stack' },
    el('h2', {}, 'First email'),
    field('Preview a scenario', choice),
    el('strong'),
    el('p', { class: 'letter' }),
  );
  choice.onchange = sender.onchange = () => {
    const p = profiles.find((p) => p.id === sender.value);
    const { n, idea } = examples[Number(choice.value)];
    const template=goal.value==='leads'?(proof.checked?copy.leadProofTemplate:copy.leadTemplate):(proof.checked?copy.proofTemplate:copy.template);
    const example = sampleEmail(copy, idea, n.company, template, p);
    mail.querySelector('strong').textContent = example.subject;
    mail.querySelector('p').textContent = example.body;
  };
  goal.onchange=()=>{
    examples=copy.niches.flatMap(n=>(goal.value==='leads'?n.outreach||[]:n.ideas).map(idea=>({n,idea})));
    choice.replaceChildren(...examples.map(({n,idea},i)=>el('option',{value:String(i)},n.label+' · '+idea.subject)));
    sampleLink.href=goal.value==='leads'?'/lead-example':'/example';
    sender.onchange();
    auth.checked=false;
  };
  goal.onchange();
  proof.onchange = () => {
    sender.onchange();
    auth.checked = false;
  };
  form.oninput = (e) => {
    if (e.target !== auth) auth.checked = false;
  };
  mail.append(
    el(
      'small',
      { class: 'muted' },
      'Preview only. AI selects a scenario for each eligible industry. Unmatched leads stay for review. Delivery adds your footer and opt-out instructions.',
    ),
    sampleLink,
  );
  const current = r && r.mode !== 'off';
  const launchReady = a.ready && (!current || r.mode !== 'live' || Object.values(a.checks).every(Boolean));
  const run = action(
    preview ? 'Simulate a run' : 'Run now',
    'play',
    async () => {
      if (
        !preview &&
        r.mode === 'live' &&
        !confirm('Run live discovery and authorize matching first emails now?')
      )
        return;
      run.disabled = true;
      run.textContent = 'Searching…';
      try {
        const result = await api('/autopilot/run', { method: 'POST' });
        await loadAutomation();
        await refreshStats();
        toast(result.result, result.result.startsWith('Stopped'));
      } catch (e) {
        toast(e.message, true);
      } finally {
        run.disabled = false;
        run.textContent = 'Run now';
      }
    },
    'primary',
  );
  form.addEventListener('input', () => {
    if (!current) return;
    run.disabled = true;
    feedback.textContent =
      'Save changes before running this search. Scheduled runs still use your saved settings.';
  });
  root.replaceChildren(
    el(
      'div',
      { class: 'card row' },
      el(
        'div',
        { class: 'grow' },
        el(
          'b',
          {},
          current
            ? launchReady
              ? r.mode === 'live'
                ? 'Automatic delivery'
                : 'Drafts only'
              : 'Campaign or delivery setup blocked'
            : 'Autopilot is off',
        ),
        el(
          'div',
          { class: 'muted' },
          r?.result
            ? fmtDate(r.last_run) + ' · ' + r.result
            : 'Weekdays at 08:00, 10:00, 12:00, 14:00 and 16:00 WAT',
        ),
      ),
      current ? action('Pause', 'pause', pausePilot) : null,
      current ? run : null,
    ),
    el(
      'div',
      { class: 'columns' },
      el('div', {}, form, status),
      el(
        'div',
        {},
        mail,
        el(
          'p',
          { class: 'muted' },
          'Only new matches can send automatically. Existing drafts, edited copy and follow-ups stay in review. Saving changes invalidates pending automatic jobs.',
        ),
      ),
    ),
  );
}

function savedEmail(text = '') {
  if (!text?.startsWith('<div')) return el('pre', {}, text || '');
  const policy =
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">';
  return el('iframe', {
    sandbox: '',
    srcdoc: policy + text,
    title: 'Sent message',
    class: 'signature-frame sent-body',
  });
}

function sampleEmail(copy, idea, company, template, sender) {
  const body = template.replace('{{workflow}}', idea.workflow).replace('{{company_name}}', () => company);
  return {
    subject: idea.subject,
    body:
      (sender?.fallback_greeting || 'Hello') +
      ',\n\n' +
      body +
      '\n\n' +
      (sender?.signoff || 'Best regards') +
      ',' +
      (sender?.sender_name ? '\n' + sender.sender_name : ''),
  };
}

async function modelControls(data) {
  const options = () => data.models.map((model) => el('option', { value: model }, model));
  $('#ai-model').replaceChildren(...options());
  $('#ai-model').value = data.activeModel;
  $('#ai-writing').replaceChildren(el('option', { value: '' }, 'Use scoring model'), ...options());
  $('#ai-writing').value = data.writingModel || '';
  $('#ai-model-meta').textContent = [data.gateway, data.promptVersion, 'Applies to future requests'].join(
    ' · ',
  );
  $('#ai-test-note').textContent = preview
    ? 'Simulated results only. The demo uses fictional examples.'
    : 'Uses the models selected above on a fictional Covera lead. Gateway charges may apply. Nothing is saved or sent by email.';
  const copy = await preset;
  $('#ai-niche').replaceChildren(...copy.niches.map((n) => el('option', { value: n.label }, n.label)));
  const output = $('#ai-output');
  output.replaceChildren();
  let revision = 0;
  for (const control of ['#ai-model', '#ai-writing', '#ai-niche', '#ai-task']) {
    $(control).onchange = () => {
      revision++;
      output.replaceChildren();
      $('#ai-model-feedback').textContent = '';
    };
  }
  const button = $('#ai-test');
  button.onclick = async () => {
    const task = $('#ai-task').value;
    const model = task === 'score' ? $('#ai-model').value : $('#ai-writing').value || $('#ai-model').value;
    const current = ++revision;
    button.disabled = true;
    output.textContent = 'Testing ' + model + '…';
    try {
      const result = await api('/admin/ai/preview', {
        method: 'POST',
        body: { model, task, niche: $('#ai-niche').value },
      });
      if (revision !== current) return;
      output.replaceChildren(
        el('small', { class: 'muted' }, [result.company, result.model, result.promptVersion].join(' · ')),
      );
      if (result.hold) output.append('Held for review. No suitable scenario was selected.');
      else if (result.score)
        output.append(
          el('strong', {}, result.score.fit_score + ' / 100'),
          el('p', {}, result.score.fit_reason),
        );
      else
        output.append(
          el('strong', {}, result.subject),
          el('p', { class: 'letter' }, result.body),
          el(
            'small',
            { class: result.warnings.length ? 'warning' : 'good' },
            result.words +
              ' words · ' +
              (result.warnings.join(' ') || (preview ? 'Simulated email' : 'Passed writing checks')),
          ),
        );
    } catch (err) {
      if (revision === current) output.textContent = 'Test failed. ' + err.message;
    } finally {
      button.disabled = false;
    }
  };
}
