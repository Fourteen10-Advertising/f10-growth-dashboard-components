/**
 * Default-behaviour scenarios. Each one boots a framework build, drives it the
 * way a viewer would, and returns plain strings (rendered HTML, the ctx a tab
 * received, the SQL it sent). test/defaults.test.js runs them against this
 * build and compares with test/fixtures/golden-v0.10.0.json, which
 * tools/make-golden.js produced by running the same scenarios against the
 * v0.10.0 files. None of the scenarios uses an option added after v0.10.0, so
 * any difference means a dashboard pinned to an older tag would change when it
 * moves to this one.
 */
'use strict';
const { boot } = require('./harness');
const pacing = require('../fixtures/pacing-data');

/* A typical manifest: grouped nav, a static and an async filter, a granularity tab. */
function shellConfig(seen) {
  return {
    clientName: 'Client A',
    reportName: 'Growth Dashboard',
    controls: { dateRange: true, defaultDays: 13 },
    filters: {
      segment: { label: 'Segment', options: ['Customer', 'Broker'] },
      campaign: { label: 'Campaign', allLabel: 'All campaigns', options: async () => [{ value: 'c1', label: 'Campaign One' }, 'Campaign "Two"'] },
    },
    tabs: [
      { id: 'overview', group: 'Overview', navLabel: 'Overview', title: 'Overview', sub: 'All channels', filters: ['segment'],
        body: '<div class="kpi-grid" id="ov-kpis"></div>', load: async (ctx) => { seen.push(ctx); } },
      { id: 'trend', group: 'Search', navLabel: 'Trend', title: 'Trend', warn: 'Partial data', filters: ['campaign'], granularity: true,
        body: '<div id="trend-body"></div>', load: async (ctx) => { seen.push(ctx); } },
      { id: 'notes', title: 'Notes', body: '<p>Notes</p>', load: async (ctx) => { seen.push(ctx); } },
    ],
    initialTab: 'overview',
  };
}

async function shellScenario(srcDir) {
  const seen = [];
  const page = boot({ srcDir });
  page.window.__cfg = shellConfig(seen);
  page.run('renderGrowthDashboard(window.__cfg);');
  await page.settle();
  const out = { 'shell.app': page.document.getElementById('app').innerHTML };
  page.click('#sidebar .nav-link[data-tab="trend"]');
  await page.settle();
  page.click('#f10-gran button[data-g="month"]');
  await page.settle();
  page.change('#f-campaign', 'c1');
  await page.settle();
  out['shell.controls-after-trend'] = page.document.querySelector('.controls-bar').innerHTML;
  out['shell.ctx'] = JSON.stringify(seen);
  return out;
}

async function pickerScenario(srcDir) {
  const seen = [];
  const page = boot({ srcDir });
  page.window.__cfg = shellConfig(seen);
  page.run('renderGrowthDashboard(window.__cfg);');
  await page.settle();
  const out = {};
  page.click('#f10-dr-trigger');
  out['picker.open'] = page.document.getElementById('f10-daterange').outerHTML;
  page.click('#f10-dr-months .dr-day[data-d="2026-11-03"]');
  page.click('#f10-dr-months .dr-day[data-d="2026-11-09"]');
  out['picker.staged'] = page.document.getElementById('f10-daterange').outerHTML;
  page.click('#f10-dr-apply');
  await page.settle();
  out['picker.applied'] = page.document.getElementById('f10-daterange').outerHTML;
  page.click('#f10-dr-trigger');
  page.click('#f10-dr-presets .dr-preset:nth-child(5)');
  page.click('#f10-dr-apply');
  await page.settle();
  out['picker.preset'] = page.document.getElementById('f10-daterange').outerHTML;
  out['picker.ctx'] = JSON.stringify(seen);
  return out;
}

/* f10PacingTab configs that use only options that existed in v0.10.0. */
const PACING_CASES = {
  flat: { channels: { gads: 'Google Ads', meta: 'Meta' }, cfg: {
    targetsTable: 'demo-project.client_a_reporting.pacing_targets',
    actuals: { table: 'demo-project.client_a_marts.blended_campaign_daily' },
    platformMap: { gads: 'Google Ads', meta: 'Meta', linkedin: 'LinkedIn' },
    revenueNote: 'Revenue is ad-attributed.',
  } },
  groupSpendOutlook: { channels: {}, cfg: {
    id: 'pace', group: 'Budget', navLabel: 'Budget Pacing', title: 'Budget Pacing', sub: 'By group',
    targetsTable: 'demo-project.client_b_reporting.pacing_targets',
    actuals: { table: 'demo-project.client_b_reporting.rollup_group_daily', dateField: 'date', channelField: 'platform', groupField: 'group_name' },
    byGroup: true, platformMap: { gads: 'gads', meta: 'meta', linkedin: 'linkedin' },
    spendOnly: true, hideInfoBox: true, outlook: { pastMonths: 2, futureMonths: 2 },
  } },
  flatOutlookSmall: { channels: { gads: 'Google Ads', meta: 'Meta' }, cfg: {
    targetsTable: 'demo-project.client_c_reporting.pacing_targets',
    actuals: { table: 'demo-project.client_c_marts.blended_campaign_daily', dateField: 'date_start', channelField: 'channel', spend: 'spend', revenue: 'revenue' },
    platformMap: { gads: 'Google Ads', meta: 'Meta' },
    outlook: { pastMonths: 1, futureMonths: 1, pastWeeks: 1, futureWeeks: 1, runRateDays: 7 },
  } },
  flatCodes: { channels: {}, cfg: {
    targetsTable: 'demo-project.client_e_reporting.pacing_targets',
    actuals: { table: 'demo-project.client_e_reporting.rollup_platform_daily', dateField: 'date', channelField: 'platform' },
    platformMap: { gads: 'gads', meta: 'meta', linkedin: 'linkedin' }, spendOnly: true,
    outlook: { pastMonths: 1, futureMonths: 1, pastWeeks: 1, futureWeeks: 1 },
  } },
  groupRevenue: { channels: {}, cfg: {
    targetsTable: 'demo-project.client_d_reporting.pacing_targets',
    actuals: { table: 'demo-project.client_d_reporting.rollup_group_daily', dateField: 'date', channelField: 'platform', groupField: 'group_name' },
    byGroup: true, platformMap: { gads: 'gads', meta: 'meta' },
  } },
};

async function pacingScenario(srcDir, name) {
  const c = PACING_CASES[name];
  const page = boot({ srcDir, route: pacing.router({ channels: c.channels }) });
  page.window.__pacingCfg = c.cfg;
  page.run(`
    const __tab = f10PacingTab(window.__pacingCfg);
    window.__tabMeta = JSON.stringify(Object.assign({}, __tab, { load: typeof __tab.load }));
    renderGrowthDashboard({ clientName: 'Client', tabs: [__tab] });`);
  await page.settle();
  const id = c.cfg.id || 'pacing';
  return {
    ['pacing.' + name + '.tab']: page.window.__tabMeta,
    ['pacing.' + name + '.body']: page.document.getElementById(id + '-body').innerHTML,
    ['pacing.' + name + '.sql']: JSON.stringify(page.queries),
  };
}

async function runAll(srcDir) {
  const out = {};
  Object.assign(out, await shellScenario(srcDir));
  Object.assign(out, await pickerScenario(srcDir));
  for (const name of Object.keys(PACING_CASES)) Object.assign(out, await pacingScenario(srcDir, name));
  return out;
}

module.exports = { runAll, shellConfig, PACING_CASES };
