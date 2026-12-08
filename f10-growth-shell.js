/**
 * f10-growth-shell.js — F10 Growth Dashboard shell + orchestration
 * Load via: <script src="https://cdn.jsdelivr.net/gh/fourteen10-advertising/f10-growth-dashboard-components@vX.Y.Z/f10-growth-shell.js"></script>
 *
 * Must load AFTER f10-growth-core.js. Builds the branded chrome (sidebar, header,
 * controls bar, section panels) from a single config manifest and wires all the
 * orchestration (tab switching, collapsible nav, per-tab filter visibility, date
 * range + granularity controls, loading overlay, per-section error handling).
 *
 * Each client supplies the section bodies and a `load(ctx)` function per tab;
 * the shell owns everything else. See README for the full manifest contract.
 *
 *   renderGrowthDashboard(config);
 */

const F10G = { cfg: null, tab: null, granularity: 'week', _filterDefs: {}, _dr: null, _cmp: null };

function renderGrowthDashboard(config){
  F10G.cfg = config;
  const client = config.clientName || 'Client';
  const report = config.reportName || 'Growth Dashboard';
  const controls = config.controls || {};
  F10G.granularity = controls.defaultGranularity || 'week';
  F10G._filterDefs = config.filters || {};
  F10G._drSaved = null;
  const cmpOpts = f10CmpOptions(controls);
  const cmpStart = cmpOpts ? (cmpOpts.find(o => o !== 'custom') || 'auto') : null;
  F10G._cmp = cmpOpts ? { options: cmpOpts, start: cmpStart, mode: cmpStart, s: null, e: null, stage: null } : null;

  /* ── Sidebar nav, grouped ── */
  const groups = [];
  (config.tabs || []).forEach(t => {
    let g = groups.find(x => x.label === (t.group || ''));
    if(!g){ g = { label: t.group || '', items: [] }; groups.push(g); }
    g.items.push(t);
  });
  const navHTML = groups.map((g, gi) => {
    const gid = 'navgrp-' + gi;
    const items = g.items.map(t =>
      `<a href="#" class="nav-link" data-tab="${t.id}"><span class="nav-dot" style="${t.dot ? 'background:' + t.dot : ''}"></span>${t.navLabel || t.title || t.id}</a>`
    ).join('');
    const label = g.label
      ? `<div class="nav-group-label" data-group="${gid}"><span class="nav-group-arrow open">▶</span>${g.label}</div>`
      : '';
    return `${label}<div class="nav-group-items" id="${gid}">${items}</div>`;
  }).join('');

  /* ── Controls: date range, per-filter selects, granularity ── */
  const dateHTML = controls.dateRange === false ? '' : `
    <div class="ctrl" id="ctrl-dates"><label>Date range</label>
      <div class="daterange-dd" id="f10-daterange">
        <input type="hidden" id="f10-start" /><input type="hidden" id="f10-end" />
        <button type="button" class="daterange-trigger" id="f10-dr-trigger" aria-haspopup="true" aria-expanded="false">
          <span id="f10-dr-label">Select dates</span><span class="daterange-caret">▾</span>
        </button>
        <div class="daterange-pop" id="f10-dr-pop" hidden>
          <div class="dr-presets" id="f10-dr-presets"></div>
          <div class="dr-cal">
            <div class="dr-cal-nav">
              <button type="button" class="dr-nav" data-nav="-1" aria-label="Previous month">‹</button>
              <button type="button" class="dr-nav" data-nav="1" aria-label="Next month">›</button>
            </div>
            <div class="dr-months" id="f10-dr-months"></div>${cmpOpts ? f10CmpHTML(cmpOpts) : ''}
            <div class="dr-foot">
              <span class="dr-sel" id="f10-dr-sel"></span>
              <span class="dr-actions">
                <button type="button" class="dr-btn dr-cancel" id="f10-dr-cancel">Cancel</button>
                <button type="button" class="dr-btn dr-apply" id="f10-dr-apply" disabled>Apply</button>
              </span>
            </div>
          </div>
        </div>
      </div>${cmpOpts ? '<span class="f10-cmp-ind" id="f10-cmp-ind" hidden></span>' : ''}
    </div>`;
  const filterHTML = Object.entries(F10G._filterDefs).map(([id, def]) =>
    `<div class="ctrl hidden" id="ctrl-f-${id}"><label>${def.label || id}</label>
       <select id="f-${id}"></select></div>`
  ).join('');
  const granHTML = `
    <div class="ctrl hidden" id="ctrl-gran"><label>Group by</label>
      <div class="seg" id="f10-gran">
        <button data-g="day">Daily</button><button data-g="week">Weekly</button><button data-g="month">Monthly</button>
      </div>
    </div>`;

  /* ── Section panels ── */
  const sectionsHTML = (config.tabs || []).map(t => `
    <div class="section" id="tab-${t.id}">
      <div class="section-header">
        <div class="section-title">${t.title || t.navLabel || t.id}</div>
        ${t.sub ? `<div class="section-sub">${t.sub}</div>` : ''}
      </div>
      ${t.warn ? `<div class="warn-box">${t.warn}</div>` : ''}
      <div class="error-box-slot" id="err-${t.id}"></div>
      ${t.body || ''}
    </div>`).join('');

  document.getElementById('app').innerHTML = `
  <div id="loading"><div class="spinner"></div><div class="loading-text">Querying BigQuery…</div></div>
  <div id="sidebar">
    <div class="sidebar-header">
      <div class="client-name">${client}</div>
      <div class="report-name">${report}</div>
    </div>
    <nav>${navHTML}</nav>
    <div class="sidebar-footer">F10 | Growth Reporting<br/>Powered by BigQuery</div>
  </div>
  <div id="main">
    <div class="page-header">
      <h1 id="page-title">${report}</h1>
      <div class="header-right">
        <span class="last-updated" id="last-updated"></span>
        <button class="refresh-btn" id="refresh-btn">↻ Refresh</button>
      </div>
    </div>
    <div class="controls-bar">${dateHTML}${filterHTML}${granHTML}</div>
    <div id="content">${sectionsHTML}</div>
  </div>`;

  wireShell(config);

  if (window.F10A) {
    F10A.init({ client: client, dashboardType: 'growth' });
    F10A.track('dashboard_loaded', { report: report });
  }
}

function wireShell(config){
  /* Nav links */
  document.querySelectorAll('#sidebar .nav-link').forEach(a => {
    a.addEventListener('click', e => { e.preventDefault(); switchTab(a.dataset.tab); });
  });
  /* Collapsible groups */
  document.querySelectorAll('.nav-group-label').forEach(lbl => {
    lbl.addEventListener('click', () => {
      const items = document.getElementById(lbl.dataset.group);
      const arrow = lbl.querySelector('.nav-group-arrow');
      const open = arrow.classList.contains('open');
      items.style.maxHeight = open ? '0px' : '600px';
      arrow.classList.toggle('open', !open);
    });
    /* start open */
    document.getElementById(lbl.dataset.group).style.maxHeight = '600px';
  });
  /* Refresh */
  document.getElementById('refresh-btn').addEventListener('click', loadActive);
  /* Date range — single dropdown holding a dual-month range calendar and quick
     presets. The two hidden inputs (#f10-start / #f10-end) stay the source of
     truth so getCtx and consumer loaders are unchanged. */
  const controls = config.controls || {};
  if(controls.dateRange !== false){
    initDateRange(controls);
  }
  /* Granularity */
  document.querySelectorAll('#f10-gran button').forEach(b => {
    if(b.dataset.g === F10G.granularity) b.classList.add('active');
    b.addEventListener('click', () => {
      document.querySelectorAll('#f10-gran button').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      F10G.granularity = b.dataset.g;
      if (window.F10A) F10A.track('granularity_changed', { granularity: F10G.granularity });
      loadActive();
    });
  });
  /* Filters: populate options (static or async), wire change */
  Object.entries(F10G._filterDefs).forEach(([id, def]) => {
    const sel = document.getElementById('f-' + id);
    const opts = typeof def.options === 'function' ? def.options() : Promise.resolve(def.options || []);
    Promise.resolve(opts).then(list => {
      const head = def.required ? '' : `<option value="">${def.allLabel || 'All'}</option>`;
      sel.innerHTML = head + (list || []).map(o => {
        const v = (o && typeof o === 'object') ? o.value : o;
        const l = (o && typeof o === 'object') ? o.label : o;
        return `<option value="${String(v).replace(/"/g, '&quot;')}">${l}</option>`;
      }).join('');
      if(def.default != null) sel.value = def.default;
    }).catch(() => { sel.innerHTML = '<option value="">All</option>'; });
    sel.addEventListener('change', () => {
      if (window.F10A) F10A.track('filter_changed', { filter: id, value: sel.value });
      loadActive();
    });
  });

  switchTab(config.initialTab || (config.tabs && config.tabs[0] && config.tabs[0].id));
}

function currentTab(){ return (F10G.cfg.tabs || []).find(t => t.id === F10G.tab); }

/* ── Date-range calendar ──
   A self-contained, dependency-free dual-month range picker. Click a start day
   then an end day; the range highlights between them. Quick presets sit
   alongside. Selections are written to the hidden #f10-start / #f10-end inputs,
   which remain the source of truth read by getCtx. */
const DR_DOW = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const DR_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
const DR_PRESETS = [
  { label: 'Last 7 days',  range: () => [daysAgo(6),  today()] },
  { label: 'Last 30 days', range: () => [daysAgo(29), today()] },
  { label: 'Last 90 days', range: () => [daysAgo(89), today()] },
  { label: 'This month',   range: () => [startOfMonth(today()), today()] },
  { label: 'Last month',   range: () => { const lm = addDays(startOfMonth(today()), -1); return [startOfMonth(lm), endOfMonth(lm)]; } },
];
function drPad2(n){ return String(n).padStart(2, '0'); }

function initDateRange(controls){
  const days = controls.defaultDays != null ? controls.defaultDays : 13;
  const s = daysAgo(days), e = today();
  const ed = new Date(e + 'T00:00:00');
  /* start/end = committed range (mirror of the hidden inputs). selStart/selEnd =
     the staged selection inside the popover, only written back on Apply. */
  F10G._dr = { start: s, end: e, selStart: s, selEnd: e, pending: false, hover: null, viewY: ed.getFullYear(), viewM: ed.getMonth() };
  document.getElementById('f10-start').value = s;
  document.getElementById('f10-end').value = e;

  const trigger = document.getElementById('f10-dr-trigger');
  const pop = document.getElementById('f10-dr-pop');
  const months = document.getElementById('f10-dr-months');
  trigger.addEventListener('click', (ev) => { ev.stopPropagation(); pop.hidden ? drOpen() : drClose(); });
  /* Stop clicks inside the popover from reaching the outside-close handler. This
     is essential: re-rendering the grid detaches the clicked node, so a bubbled
     click would fail the closest() test and wrongly close the popover. */
  pop.addEventListener('click', (ev) => ev.stopPropagation());
  document.addEventListener('click', () => { if(!pop.hidden) drClose(); });
  document.addEventListener('keydown', (ev) => { if(ev.key === 'Escape') drClose(); });
  pop.querySelectorAll('.dr-nav').forEach(b => b.addEventListener('click', () => drShiftMonth(parseInt(b.dataset.nav, 10))));
  months.addEventListener('click', (ev) => { const c = ev.target.closest('.dr-day'); if(c && c.dataset.d) drPickDay(c.dataset.d); });
  months.addEventListener('mouseover', (ev) => { const c = ev.target.closest('.dr-day'); if(c && c.dataset.d && F10G._dr.pending){ F10G._dr.hover = c.dataset.d; drPaint(); } });
  document.getElementById('f10-dr-apply').addEventListener('click', drApply);
  document.getElementById('f10-dr-cancel').addEventListener('click', drClose);
  if(F10G._cmp) f10CmpWire();

  drRenderPresets();
  drRenderTrigger();
}

function drOpen(){
  const dr = F10G._dr;
  /* Reset the staged selection to the committed range each open, so the first
     day click always starts a fresh range rather than completing a stale one. */
  dr.selStart = dr.start; dr.selEnd = dr.end; dr.pending = false; dr.hover = null;
  /* Open on the later of the range's start month and the month before its end
     month, so the end month is the right-hand panel when the range spans
     months. A long default window (for example 800 days) then opens on the
     last two months of the range instead of years back at its start. A range
     within one or two months shows all of it. If the committed range is itself
     in the past, it opens at that range's end, and the label shows its year. */
  const s = new Date((dr.start || dr.end || today()) + 'T00:00:00'), e = new Date((dr.end || today()) + 'T00:00:00');
  const m = Math.max(s.getFullYear() * 12 + s.getMonth(), e.getFullYear() * 12 + e.getMonth() - 1);
  dr.viewY = Math.floor(m / 12); dr.viewM = m % 12;
  document.getElementById('f10-dr-pop').hidden = false;
  document.getElementById('f10-dr-trigger').setAttribute('aria-expanded', 'true');
  if (window.F10A) F10A.track('date_picker_opened', {});
  drRenderMonths();
  drRenderFoot();
  if(F10G._cmp) f10CmpOpen();
}
function drClose(){
  const pop = document.getElementById('f10-dr-pop');
  if(!pop) return;
  pop.hidden = true;
  document.getElementById('f10-dr-trigger').setAttribute('aria-expanded', 'false');
}

function drShiftMonth(delta){
  const dr = F10G._dr;
  let m = dr.viewM + delta, y = dr.viewY;
  while(m < 0){ m += 12; y--; }
  while(m > 11){ m -= 12; y++; }
  dr.viewY = y; dr.viewM = m;
  drRenderMonths();
}

/* Day clicks only stage the selection; nothing commits until Apply. */
function drPickDay(d){
  const dr = F10G._dr;
  dr.source = 'manual';
  drStagePick(dr, d);
  /* Repaint highlights in place rather than rebuilding the grid. Rebuilding
     (innerHTML) would replace the day nodes mid-interaction, so a second click
     would land on a node that no longer exists and never fire. */
  drPaint();
  drRenderFoot();
}

/* First click starts a range, second click closes it (in either order). Works
   on any staged selection { selStart, selEnd, pending, hover }: the main range
   and the compare range share it. */
function drStagePick(st, d){
  if(!st.pending){
    st.selStart = d; st.selEnd = null; st.pending = true; st.hover = d;
  } else {
    const anchor = st.selStart;
    st.selStart = d < anchor ? d : anchor;
    st.selEnd = d < anchor ? anchor : d;
    st.pending = false; st.hover = null;
  }
}

function drApply(){
  const dr = F10G._dr;
  if(!dr.selStart) return;
  const s = dr.selStart, e = dr.selEnd || dr.selStart;
  dr.start = s; dr.end = e; dr.pending = false; dr.hover = null;
  document.getElementById('f10-start').value = s;
  document.getElementById('f10-end').value = e;
  if(F10G._cmp) f10CmpCommit();
  drRenderTrigger();
  drClose();
  if (window.F10A) F10A.track('date_range_changed', {
    start: s, end: e,
    source: dr.source || 'manual',
    days: Math.round((new Date(e + 'T00:00:00') - new Date(s + 'T00:00:00')) / 86400000) + 1
  });
  loadActive();
}

function drRenderTrigger(){
  const label = document.getElementById('f10-dr-label');
  const dr = F10G._dr;
  if(label) label.textContent = (dr.start && dr.end) ? fmtRange(dr.start, dr.end) : 'Select dates';
}

/* Selection summary + Apply enablement, reflecting the staged (not committed) range. */
function drRenderFoot(){
  const dr = F10G._dr;
  const sel = document.getElementById('f10-dr-sel');
  const apply = document.getElementById('f10-dr-apply');
  if(apply) apply.disabled = !dr.selStart;
  if(!sel) return;
  if(!dr.selStart) sel.textContent = 'Pick a start and end date';
  else if(!dr.selEnd) sel.textContent = fmtDay(dr.selStart) + ' – pick end date';
  else sel.textContent = fmtRange(dr.selStart, dr.selEnd);
}

function drRenderPresets(){
  const host = document.getElementById('f10-dr-presets');
  if(!host) return;
  host.innerHTML = '';
  DR_PRESETS.forEach(p => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'dr-preset'; b.textContent = p.label;
    b.addEventListener('click', () => {
      const [s, e] = p.range();
      const dr = F10G._dr;
      dr.selStart = s; dr.selEnd = e; dr.pending = false; dr.hover = null;
      dr.source = 'preset';
      if (window.F10A) F10A.track('date_preset_clicked', { preset: p.label, start: s, end: e });
      const a = new Date(s + 'T00:00:00');
      dr.viewY = a.getFullYear(); dr.viewM = a.getMonth();
      drRenderMonths();
      drRenderFoot();
    });
    host.appendChild(b);
  });
}

function drRenderMonths(){
  const host = document.getElementById('f10-dr-months');
  if(!host) return;
  const dr = F10G._dr;
  let m2 = dr.viewM + 1, y2 = dr.viewY;
  if(m2 > 11){ m2 = 0; y2++; }
  host.innerHTML = drMonthHTML(dr.viewY, dr.viewM) + drMonthHTML(y2, m2);
}

/* Update only the highlight classes on the existing day buttons, leaving the
   DOM nodes intact so in-flight clicks still register. Used for selection and
   hover; a full drRenderMonths rebuild is only for view changes (open/nav/preset). */
function drPaint(hostId = 'f10-dr-months', st = F10G._dr){
  const host = document.getElementById(hostId);
  if(!host) return;
  host.querySelectorAll('.dr-day').forEach(el => {
    if(el.dataset && el.dataset.d) el.className = drDayClass(el.dataset.d, st);
  });
}

function drDayClass(d, st = F10G._dr){
  const dr = st;
  let s, e;
  if(dr.pending){
    const h = dr.hover || dr.selStart;
    s = dr.selStart < h ? dr.selStart : h;
    e = dr.selStart < h ? h : dr.selStart;
  } else { s = dr.selStart; e = dr.selEnd; }
  let cls = 'dr-day';
  if(s && d === s) cls += ' is-start';
  if(e && d === e) cls += ' is-end';
  if(s && e && d > s && d < e) cls += ' in-range';
  if(d === today()) cls += ' is-today';
  return cls;
}

function drMonthHTML(year, month, st = F10G._dr){
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const dim = new Date(year, month + 1, 0).getDate();
  let cells = '';
  for(let i = 0; i < lead; i++) cells += '<span class="dr-day empty"></span>';
  for(let d = 1; d <= dim; d++){
    const ymd = year + '-' + drPad2(month + 1) + '-' + drPad2(d);
    cells += `<button type="button" class="${drDayClass(ymd, st)}" data-d="${ymd}">${d}</button>`;
  }
  const dow = DR_DOW.map(x => `<span class="dr-dow">${x}</span>`).join('');
  return `<div class="dr-month"><div class="dr-month-title">${DR_MONTHS[month]} ${year}</div><div class="dr-grid">${dow}${cells}</div></div>`;
}

/* ── Compare-to control (config.controls.compare) ──
   An opt-in "Compare to" row inside the date picker, so a dashboard can let the
   viewer choose the comparison window without touching the picker's DOM. Choices:
     auto:   no override; each tab uses its own default from ctx.dates
     prev:   the previous period (ctx.dates.ppS / ppE)
     year:   the same period last year (ctx.dates.pyS / pyE)
     custom: a range picked on a one-month calendar
   The choice is staged with the date range and committed by the same Apply, then
   reaches every load(ctx) as ctx.compare = { mode, s, e }. The starting choice is
   the first listed option that is not 'custom' (custom has no dates until the
   viewer picks them); with custom as the only option it starts as 'auto'. */
const F10_CMP_LABELS = { auto: 'Tab default', prev: 'Previous period', year: 'Previous year', custom: 'Custom dates' };

function f10CmpOptions(controls){
  const c = controls.compare;
  if(!c || controls.dateRange === false) return null;
  const list = Array.isArray(c.options) ? c.options : ['prev', 'year', 'custom'];
  const opts = list.filter((o, i) => F10_CMP_LABELS[o] && list.indexOf(o) === i);
  return opts.length ? opts : null;
}

function f10CmpHTML(opts){
  const btns = opts.map(o => `<button type="button" data-cmp="${o}">${F10_CMP_LABELS[o]}</button>`).join('');
  const cal = opts.includes('custom') ? `
              <div class="f10-cmp-cal" id="f10-cmp-cal" hidden>
                <div class="f10-cmp-nav">
                  <button type="button" class="f10-cmp-nav-btn" data-nav="-1" aria-label="Previous month">‹</button>
                  <button type="button" class="f10-cmp-nav-btn" data-nav="1" aria-label="Next month">›</button>
                </div>
                <div id="f10-cmp-month"></div>
              </div>` : '';
  return `
            <div class="f10-cmp" id="f10-cmp">
              <div class="f10-cmp-row"><span class="f10-cmp-label">Compare to</span><div class="seg" id="f10-cmp-modes">${btns}</div><span class="dr-sel" id="f10-cmp-sel"></span></div>${cal}
            </div>`;
}

function f10CmpWire(){
  document.querySelectorAll('#f10-cmp-modes button').forEach(b => b.addEventListener('click', () => {
    F10G._cmp.stage.mode = b.dataset.cmp;
    f10CmpRender();
  }));
  const month = document.getElementById('f10-cmp-month');
  if(!month) return;
  document.querySelectorAll('#f10-cmp-cal .f10-cmp-nav-btn').forEach(b => b.addEventListener('click', () => {
    const st = F10G._cmp.stage;
    let m = st.viewM + parseInt(b.dataset.nav, 10), y = st.viewY;
    while(m < 0){ m += 12; y--; }
    while(m > 11){ m -= 12; y++; }
    st.viewY = y; st.viewM = m;
    f10CmpRender();
  }));
  month.addEventListener('click', (ev) => {
    const c = ev.target.closest('.dr-day');
    if(!c || !c.dataset.d) return;
    drStagePick(F10G._cmp.stage, c.dataset.d);
    drPaint('f10-cmp-month', F10G._cmp.stage);
    f10CmpRenderSel();
  });
  month.addEventListener('mouseover', (ev) => {
    const c = ev.target.closest('.dr-day'), st = F10G._cmp.stage;
    if(c && c.dataset.d && st.pending){ st.hover = c.dataset.d; drPaint('f10-cmp-month', st); }
  });
  f10CmpRenderIndicator();
}

/* Each open stages the committed choice, like the main range. The calendar opens
   on the committed custom range, else on the month before the selected start. */
function f10CmpOpen(){
  const c = F10G._cmp;
  const anchor = c.s || f10CmpShiftMonth(F10G._dr.start || today(), -1);
  const a = new Date(anchor + 'T00:00:00');
  c.stage = { mode: c.mode, selStart: c.s, selEnd: c.e, pending: false, hover: null, viewY: a.getFullYear(), viewM: a.getMonth() };
  f10CmpRender();
}
function f10CmpShiftMonth(d, k){ const dt = new Date(d + 'T00:00:00'); dt.setDate(1); dt.setMonth(dt.getMonth() + k); return dt.getFullYear() + '-' + drPad2(dt.getMonth() + 1) + '-01'; }

function f10CmpRender(){
  const st = F10G._cmp.stage;
  document.querySelectorAll('#f10-cmp-modes button').forEach(b => b.classList.toggle('active', b.dataset.cmp === st.mode));
  const cal = document.getElementById('f10-cmp-cal');
  if(cal){
    cal.hidden = st.mode !== 'custom';
    document.getElementById('f10-cmp-month').innerHTML = drMonthHTML(st.viewY, st.viewM, st);
  }
  f10CmpRenderSel();
}
function f10CmpRenderSel(){
  const st = F10G._cmp.stage, el = document.getElementById('f10-cmp-sel');
  if(!el) return;
  const dr = F10G._dr, ref = dr.selEnd || dr.selStart || dr.end;     // the main range being staged
  if(st.mode !== 'custom') el.textContent = '';
  else if(!st.selStart) el.textContent = 'Pick a start and end date';
  else if(!st.selEnd) el.textContent = f10CmpDay(st.selStart, ref) + ' – pick end date';
  else el.textContent = f10CmpRange(st.selStart, st.selEnd, ref);
}

/* A compare window shows no year while it is in the same year as the main range
   (ref, YYYY-MM-DD) and a year on each date when it is not: "1 Dec 2025". This is
   unchanged from v0.11.0, so it formats the days without fmtDay's year. */
function f10CmpDay(d, ref){ return fmtDay(d, { year: false }) + (d.slice(0, 4) !== String(ref).slice(0, 4) ? ' ' + d.slice(0, 4) : ''); }
function f10CmpRange(s, e, ref){
  const y = String(ref).slice(0, 4);
  return (s.slice(0, 4) === y && e.slice(0, 4) === y) ? fmtDay(s, { year: false }) + ' – ' + fmtDay(e, { year: false }) : fmtDay(s, { year: false }) + ' ' + s.slice(0, 4) + ' – ' + fmtDay(e, { year: false }) + ' ' + e.slice(0, 4);
}

/* Called by drApply. A custom choice with no dates picked keeps the previous choice. */
function f10CmpCommit(){
  const c = F10G._cmp, st = c.stage;
  if(!st) return;
  if(st.mode === 'custom' && !st.selStart) return;
  const before = c.mode + c.s + c.e;
  c.mode = st.mode;
  if(st.mode === 'custom'){ c.s = st.selStart; c.e = st.selEnd || st.selStart; }
  f10CmpRenderIndicator();
  if(before !== c.mode + c.s + c.e && window.F10A) F10A.track('compare_changed', { mode: c.mode, start: c.s, end: c.e });
}

/* Shown under the date trigger whenever the choice differs from the starting one. */
function f10CmpRenderIndicator(){
  const c = F10G._cmp, el = document.getElementById('f10-cmp-ind');
  if(!el) return;
  const on = c.mode !== c.start;
  el.hidden = !on;
  el.textContent = !on ? '' : 'vs ' + (c.mode === 'custom' ? f10CmpRange(c.s, c.e, F10G._dr.end) : F10_CMP_LABELS[c.mode].toLowerCase());
}

/* The committed choice resolved against the selected range, for ctx.compare. */
function f10CmpResolve(dates){
  const c = F10G._cmp;
  if(c.mode === 'custom') return { mode: 'custom', s: c.s, e: c.e };
  if(c.mode === 'prev') return { mode: 'prev', s: dates.ppS, e: dates.ppE };
  if(c.mode === 'year') return { mode: 'year', s: dates.pyS, e: dates.pyE };
  return { mode: 'auto', s: null, e: null };
}

/* ── Per-tab default range (tab.defaultRange) ──
   Opening a tab that has defaultRange({ s, e, today }) => { s, e } commits that
   range (label included) before the tab loads. The picker stays usable on the tab.
   Leaving for a tab without one restores the range committed before, so a
   default never leaks into other tabs. Moving between two such tabs applies the
   new tab's default and still restores the original range at the end. */
function f10TabRange(prev, tab){
  const dr = F10G._dr;
  if(!dr || prev === tab) return;
  const has = t => !!(t && typeof t.defaultRange === 'function' && t.dateRange !== false);
  if(has(tab)){
    if(!F10G._drSaved) F10G._drSaved = { s: dr.start, e: dr.end };
    let r = null;
    try { r = tab.defaultRange({ s: F10G._drSaved.s, e: F10G._drSaved.e, today: today() }); } catch(err){ console.error(err); }
    // Must return { s, e } synchronously; a Promise (or anything invalid) is ignored.
    if(r && typeof r.then !== 'function' && sqlDate(r.s) && sqlDate(r.e) && r.s <= r.e) f10SetRange(r.s, r.e);
  } else if(F10G._drSaved){
    f10SetRange(F10G._drSaved.s, F10G._drSaved.e);
    F10G._drSaved = null;
  }
}
function f10SetRange(s, e){
  const dr = F10G._dr;
  dr.start = s; dr.end = e; dr.selStart = s; dr.selEnd = e; dr.pending = false; dr.hover = null;
  document.getElementById('f10-start').value = s;
  document.getElementById('f10-end').value = e;
  drRenderTrigger();
  if(F10G._cmp) f10CmpRenderIndicator();
}

function switchTab(tabId){
  if(!tabId) return;
  const prevTab = currentTab();
  F10G.tab = tabId;
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('#sidebar .nav-link').forEach(a => a.classList.remove('active'));
  const panel = document.getElementById('tab-' + tabId);
  const link = document.querySelector(`#sidebar .nav-link[data-tab="${tabId}"]`);
  if(panel) panel.classList.add('active');
  if(link) link.classList.add('active');

  const tab = currentTab();
  document.getElementById('page-title').textContent = (tab && (tab.navLabel || tab.title)) || tabId;
  if (window.F10A) F10A.track('tab_viewed', { tab: tabId, tab_label: (tab && (tab.navLabel || tab.title)) || tabId });

  /* Per-tab filter + granularity visibility */
  const wanted = (tab && tab.filters) || [];
  Object.keys(F10G._filterDefs).forEach(id => {
    const el = document.getElementById('ctrl-f-' + id);
    if(el) el.classList.toggle('hidden', !wanted.includes(id));
  });
  const gran = document.getElementById('ctrl-gran');
  if(gran) gran.classList.toggle('hidden', !(tab && tab.granularity));
  /* Per-tab dateRange:false hides the date control on that tab (getCtx then passes
     dates null). Only managed when some tab uses it, so other dashboards are untouched. */
  if((F10G.cfg.tabs || []).some(t => t.dateRange === false)){
    const dates = document.getElementById('ctrl-dates');
    if(dates) dates.classList.toggle('hidden', !!(tab && tab.dateRange === false));
  }
  f10TabRange(prevTab, tab);

  loadActive();
}

function getCtx(){
  const filters = {};
  Object.keys(F10G._filterDefs).forEach(id => {
    const el = document.getElementById('f-' + id);
    filters[id] = el ? el.value : '';
  });
  let dates = null;
  const startEl = document.getElementById('f10-start'), endEl = document.getElementById('f10-end');
  const tab = currentTab();
  if(startEl && endEl && !(tab && tab.dateRange === false)){
    const s = sqlDate(startEl.value), e = sqlDate(endEl.value);
    if(!s || !e) throw new Error('Invalid date range');
    dates = computePeriods(s, e);
  }
  const ctx = { tab: F10G.tab, dates, filters, granularity: F10G.granularity };
  if(F10G._cmp && dates) ctx.compare = f10CmpResolve(dates);
  return ctx;
}

function setLoading(on){
  document.getElementById('loading').classList.toggle('show', on);
  const btn = document.getElementById('refresh-btn'); if(btn) btn.disabled = on;
}
function showError(tabId, msg){ const el = document.getElementById('err-' + tabId); if(el) el.innerHTML = `<div class="error-box">${msg}</div>`; }
function clearError(tabId){ const el = document.getElementById('err-' + tabId); if(el) el.innerHTML = ''; }

async function loadActive(){
  const tab = currentTab();
  if(!tab || typeof tab.load !== 'function') return;
  clearError(tab.id);
  setLoading(true);
  try {
    const ctx = getCtx();
    await tab.load(ctx);
    const lu = document.getElementById('last-updated');
    if(lu) lu.textContent = 'Updated ' + new Date().toLocaleTimeString('en-AU');
    if (window.F10A) F10A.track('data_loaded', { tab: tab.id, granularity: F10G.granularity });
  } catch (e) {
    showError(tab.id, 'Query error: ' + (e && e.message ? e.message : e));
    if (window.F10A) F10A.track('data_error', { tab: tab.id, message: (e && e.message) ? e.message : String(e) });
    console.error(e);
  } finally {
    setLoading(false);
  }
}
