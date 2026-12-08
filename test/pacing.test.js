/**
 * The pacing tab (f10PacingTab) against synthetic fixtures, including the three
 * extension options: rowFilter, columns and platformLabels.
 *
 * e2e (prd US-041): given a pacing result filter, when the pacing tab loads in a
 * test, then the filtered rows are shown and window.runQuery is unchanged.
 *
 * Run: node --test test/pacing.test.js
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { boot } = require('./helpers/harness');
const pacing = require('./fixtures/pacing-data');

const GROUP_TAB = `{
  targetsTable: 'demo-project.client_a_reporting.pacing_targets',
  actuals: { table: 'demo-project.client_a_reporting.rollup_group_daily', dateField: 'date', channelField: 'platform', groupField: 'group_name' },
  byGroup: true, platformMap: { gads: 'gads', meta: 'meta' }, spendOnly: true,`;

/* Run a page whose inline script builds the dashboard, then read the pacing table. */
async function openPacing(script, opts = {}) {
  const page = boot({ route: pacing.router({ channels: opts.channels }), onQuery: opts.onQuery });
  if (opts.before) opts.before(page);
  page.run(script, 'pacing-page.js');
  await page.settle();
  return page;
}
function table(page, id) {
  const el = page.document.getElementById(id || 'pacing-table');
  return {
    head: [...el.querySelectorAll('thead th')].map((th) => th.childNodes[0].textContent),
    rows: [...el.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent)),
  };
}
const col = (t, i) => t.rows.map((r) => r[i]);

test('renders KPIs, the status table and charts from the actuals and targets tables', async () => {
  const page = await openPacing(`renderGrowthDashboard({ clientName: 'Client A', tabs: [f10PacingTab({
    targetsTable: 'demo-project.client_a_reporting.pacing_targets',
    actuals: { table: 'demo-project.client_a_marts.blended_campaign_daily' },
    platformMap: { gads: 'Google Ads', meta: 'Meta' } })] });`, { channels: { gads: 'Google Ads', meta: 'Meta' } });
  const doc = page.document;
  assert.match(doc.querySelector('#pacing-body .info-box').textContent, /November 2026.*day 17 of 30/);
  assert.deepStrictEqual([...doc.querySelectorAll('#pacing-body .kpi-label')].map((e) => e.textContent), ['MTD Spend', 'MTD Revenue', 'Blended ROAS']);
  const t = table(page);
  assert.deepStrictEqual(t.head.slice(0, 6), ['Platform', 'MTD Spend', 'Spend Target', 'Exp. to date', 'Spend Pace', 'Spend']);
  assert.deepStrictEqual(t.rows[0].slice(0, 6), ['Google Ads', '$2,890', '$4,500', '$2,550', '113%', 'Over']);
  assert.deepStrictEqual(t.rows[1].slice(0, 6), ['Meta', '$1,700', '$3,000', '$1,700', '100%', 'On track']);
  assert.deepStrictEqual(t.rows[2].slice(0, 6), ['Blended', '$4,590', '$7,500', '$4,250', '108%', 'On track']);
  assert.ok(doc.getElementById('pacing-chart-spend'));
  assert.ok(doc.getElementById('pacing-chart-rev'));
  assert.strictEqual(page.queries.length, 2, 'targets + actuals only without outlook');
});

test('byGroup nests groups under each platform total; outlook adds month and week tables', async () => {
  const page = await openPacing(`renderGrowthDashboard({ clientName: 'Client A', tabs: [f10PacingTab(${GROUP_TAB} outlook: true })] });`);
  const t = table(page);
  assert.deepStrictEqual(col(t, 0), ['Google Ads', 'PMax', 'Search', 'Meta', 'Broker', 'Customer', 'Blended']);
  assert.deepStrictEqual(t.rows.find((r) => r[0] === 'Search').slice(1, 6), ['$2,040', '$3,000', '$1,700', '120%', 'Over']);
  assert.strictEqual(t.head.length, 6, 'spendOnly drops the revenue columns');
  assert.deepStrictEqual(col(table(page, 'pacing-outlook-table'), 0), ['Google Ads', 'PMax', 'Search', 'Meta', 'Broker', 'Customer', 'Total']);
  assert.ok(page.document.getElementById('pacing-weekly-table'));
  assert.strictEqual(page.queries.length, 4);
});

test('e2e: a pacing result filter shows the filtered rows and window.runQuery is unchanged', async () => {
  let runQueryAtStart = null;
  const swapped = [];
  const page = await openPacing(`
    window.FILTER_CALLS = [];
    renderGrowthDashboard({ clientName: 'Client A', tabs: [f10PacingTab(${GROUP_TAB}
      outlook: true,
      rowFilter: (row, ctx) => { window.FILTER_CALLS.push([row.kind, row.platform, row.group, ctx.tab]);
                                 return !(row.platform === 'meta' && row.group === 'Broker'); },
    })] });`, {
    before: (p) => { runQueryAtStart = p.window.runQuery; },
    onQuery: (sql, w) => { if (w.runQuery !== runQueryAtStart) swapped.push(sql); },
  });
  const t = table(page);
  assert.deepStrictEqual(col(t, 0), ['Google Ads', 'PMax', 'Search', 'Meta', 'Customer', 'Blended'], 'the Broker group is gone');
  assert.deepStrictEqual(t.rows.find((r) => r[0] === 'Meta').slice(1, 3), ['$1,360', '$2,400'], 'platform total excludes it');
  assert.deepStrictEqual(t.rows.at(-1).slice(1, 3), ['$4,250', '$6,900'], 'blended total excludes it, actuals and targets');
  assert.ok(!col(table(page, 'pacing-outlook-table'), 0).includes('Broker'), 'month table filtered too');
  assert.ok(!col(table(page, 'pacing-weekly-table'), 0).includes('Broker'), 'week table filtered too');

  assert.strictEqual(page.window.runQuery, runQueryAtStart, 'window.runQuery is the same function after load');
  assert.deepStrictEqual(swapped, [], 'window.runQuery was never replaced while queries ran');
  const calls = page.window.FILTER_CALLS;
  assert.ok(calls.some((c) => c[0] === 'actual') && calls.some((c) => c[0] === 'target'), 'called for actuals and targets');
  assert.ok(calls.every((c) => c[3] === 'pacing'), 'receives the tab ctx');
  assert.deepStrictEqual(Array.from(calls.find((c) => c[0] === 'target' && c[2] === 'Broker').slice(0, 3)), ['target', 'meta', 'Broker'], 'targets use the mart channel value');
});

test('rowFilter can follow a dashboard filter through ctx', async () => {
  const page = await openPacing(`renderGrowthDashboard({ clientName: 'Client A',
    filters: { channel: { label: 'Channel', allLabel: 'All channels', options: [{ value: 'gads', label: 'Google Ads' }, { value: 'meta', label: 'Meta' }] } },
    tabs: [Object.assign(f10PacingTab(${GROUP_TAB}
      rowFilter: (row, ctx) => !ctx.filters.channel || row.platform === ctx.filters.channel,
    }), { filters: ['channel'] })] });`);
  assert.strictEqual(table(page).rows.at(-1)[1], '$4,590');
  page.change('#f-channel', 'meta');
  await page.settle();
  const t = table(page);
  assert.deepStrictEqual(col(t, 0), ['Meta', 'Broker', 'Customer', 'Blended']);
  assert.strictEqual(t.rows.at(-1)[1], '$1,700');
});

test('rowFilter still works when a page wrapper calls load() without ctx', async () => {
  const page = await openPacing(`
    window.SEEN_CTX = [];
    const inner = f10PacingTab(${GROUP_TAB}
      rowFilter: (row, ctx) => { window.SEEN_CTX.push(ctx); return !ctx.filters.channel || row.platform === ctx.filters.channel; },
    });
    renderGrowthDashboard({ clientName: 'Client A', tabs: [Object.assign({}, inner, { load: () => inner.load() })] });`);
  const t = table(page);
  assert.deepStrictEqual(col(t, 0), ['Google Ads', 'PMax', 'Search', 'Meta', 'Broker', 'Customer', 'Blended']);
  assert.strictEqual(page.document.querySelector('#err-pacing').innerHTML, '', 'no error shown');
  assert.ok(page.window.SEEN_CTX.length > 0);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(page.window.SEEN_CTX[0])), { filters: {} });
});

test('columns add status-table columns computed from a documented row', async () => {
  const page = await openPacing(`renderGrowthDashboard({ clientName: 'Client A', tabs: [f10PacingTab(${GROUP_TAB}
    columns: [
      { label: 'Left to spend', num: true, value: (r) => fmtAUDFull(r.spend.target - r.spend.actual) },
      { label: 'Row', value: (r) => [r.kind, r.platform, r.group, f10PaceFmt(r.spend.pace)].join('/') },
    ],
  })] });`);
  const t = table(page);
  assert.deepStrictEqual(t.head.slice(-2), ['Left to spend', 'Row']);
  const byLabel = Object.fromEntries(t.rows.map((r) => [r[0], r.slice(-2)]));
  assert.deepStrictEqual(byLabel['Search'], ['$960', 'group/gads/Search/120%']);
  assert.deepStrictEqual(byLabel['Google Ads'], ['$1,610', 'platform/gads//113%']);
  assert.deepStrictEqual(byLabel['Blended'], ['$2,910', 'total///108%']);
  assert.ok(page.document.querySelector('#pacing-table th:last-child').classList.contains('sortable'));
  assert.ok(page.document.querySelector('#pacing-table thead th:nth-last-child(2)').classList.contains('num'));
});

test('platformLabels names platform rows in the status, month and week tables', async () => {
  let page = await openPacing(`renderGrowthDashboard({ clientName: 'Client A', tabs: [f10PacingTab({
    targetsTable: 'demo-project.client_a_reporting.pacing_targets',
    actuals: { table: 'demo-project.client_a_reporting.rollup_platform_daily', dateField: 'date', channelField: 'platform' },
    platformMap: { gads: 'gads', meta: 'meta' }, spendOnly: true,
    outlook: { pastMonths: 1, futureMonths: 1, pastWeeks: 1, futureWeeks: 1 },
    platformLabels: { gads: 'Google Ads', meta: 'Meta' } })] });`);
  assert.deepStrictEqual(col(table(page), 0), ['Google Ads', 'Meta', 'Blended']);
  assert.deepStrictEqual(col(table(page, 'pacing-outlook-table'), 0), ['Google Ads', 'Meta', 'Total']);
  assert.deepStrictEqual(col(table(page, 'pacing-weekly-table'), 0), ['Google Ads', 'Meta', 'Total']);

  page = await openPacing(`renderGrowthDashboard({ clientName: 'Client A', tabs: [f10PacingTab(${GROUP_TAB}
    platformLabels: { gads: 'Search engine' } })] });`);
  assert.deepStrictEqual(col(table(page), 0), ['Search engine', 'PMax', 'Search', 'Meta', 'Broker', 'Customer', 'Blended']);
});

test('no actuals shows the no-data message', async () => {
  const page = boot({ route: (sql) => (/target_spend/.test(sql) ? pacing.TARGETS : []) });
  page.run(`renderGrowthDashboard({ clientName: 'C', tabs: [f10PacingTab({ targetsTable: 'p.d.t', actuals: { table: 'p.d.a' } })] });`);
  await page.settle();
  assert.strictEqual(page.document.getElementById('pacing-body').textContent.trim(), 'No performance data available.');
});
