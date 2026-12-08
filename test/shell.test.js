/**
 * The shell (renderGrowthDashboard): chrome, tab switching, per-tab controls,
 * filters, refresh, loading and error handling, against a fixture manifest.
 *
 * Run: node --test test/shell.test.js
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { boot } = require('./helpers/harness');
const { shellConfig } = require('./helpers/scenarios');

async function render(mutate) {
  const seen = [];
  const page = boot();
  const cfg = shellConfig(seen);
  if (mutate) mutate(cfg, seen);
  page.window.__cfg = cfg;
  page.run('renderGrowthDashboard(window.__cfg);');
  await page.settle();
  return { page, seen, doc: page.document };
}
const visible = (doc, sel) => !doc.querySelector(sel).classList.contains('hidden');

test('builds the sidebar, header, controls and one panel per tab', async () => {
  const { doc } = await render();
  assert.strictEqual(doc.querySelector('.client-name').textContent, 'Client A');
  assert.deepStrictEqual([...doc.querySelectorAll('.nav-group-label')].map((e) => e.textContent.replace('▶', '')), ['Overview', 'Search']);
  assert.deepStrictEqual([...doc.querySelectorAll('#sidebar .nav-link')].map((a) => a.dataset.tab), ['overview', 'trend', 'notes']);
  assert.deepStrictEqual([...doc.querySelectorAll('#content .section')].map((s) => s.id), ['tab-overview', 'tab-trend', 'tab-notes']);
  ['err-overview', 'err-trend', 'err-notes', 'ov-kpis', 'refresh-btn', 'f-segment', 'f-campaign', 'f10-start', 'f10-end'].forEach((id) => assert.ok(doc.getElementById(id), id));
  assert.match(doc.querySelector('#tab-trend .warn-box').textContent, /Partial data/);
});

test('opens the initial tab and passes load a ctx with dates, filters and granularity', async () => {
  const { doc, seen } = await render();
  assert.ok(doc.getElementById('tab-overview').classList.contains('active'));
  assert.strictEqual(doc.getElementById('page-title').textContent, 'Overview');
  assert.strictEqual(seen.length, 1);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(seen[0])), {
    tab: 'overview',
    dates: { s: '2026-11-05', e: '2026-11-18', days: 14, pyS: '2025-11-05', pyE: '2025-11-18', ppS: '2026-10-22', ppE: '2026-11-04' },
    filters: { segment: '', campaign: '' },
    granularity: 'week',
  });
  assert.strictEqual('compare' in seen[0], false, 'no compare key unless controls.compare is set');
  assert.match(doc.getElementById('last-updated').textContent, /^Updated /);
});

test('switching tabs shows only that tab\'s filters and granularity, then loads it', async () => {
  const { page, doc, seen } = await render();
  assert.ok(visible(doc, '#ctrl-f-segment'));
  assert.ok(!visible(doc, '#ctrl-f-campaign'));
  assert.ok(!visible(doc, '#ctrl-gran'));
  page.click('#sidebar .nav-link[data-tab="trend"]');
  await page.settle();
  assert.ok(doc.getElementById('tab-trend').classList.contains('active'));
  assert.ok(!doc.getElementById('tab-overview').classList.contains('active'));
  assert.ok(doc.querySelector('.nav-link[data-tab="trend"]').classList.contains('active'));
  assert.ok(!visible(doc, '#ctrl-f-segment'));
  assert.ok(visible(doc, '#ctrl-f-campaign'));
  assert.ok(visible(doc, '#ctrl-gran'));
  assert.strictEqual(seen.at(-1).tab, 'trend');
});

test('filter options populate (static and async) and a change reloads with the value', async () => {
  const { page, doc, seen } = await render();
  assert.deepStrictEqual([...doc.querySelectorAll('#f-segment option')].map((o) => o.value), ['', 'Customer', 'Broker']);
  assert.deepStrictEqual([...doc.querySelectorAll('#f-campaign option')].map((o) => [o.value, o.textContent]),
    [['', 'All campaigns'], ['c1', 'Campaign One'], ['Campaign "Two"', 'Campaign "Two"']]);
  const before = seen.length;
  page.change('#f-segment', 'Broker');
  await page.settle();
  assert.strictEqual(seen.length, before + 1);
  assert.strictEqual(seen.at(-1).filters.segment, 'Broker');
});

test('granularity buttons set ctx.granularity and reload', async () => {
  const { page, seen } = await render((cfg) => { cfg.controls.defaultGranularity = 'day'; cfg.initialTab = 'trend'; });
  assert.strictEqual(seen.at(-1).granularity, 'day');
  page.click('#f10-gran button[data-g="month"]');
  await page.settle();
  assert.strictEqual(seen.at(-1).granularity, 'month');
  assert.ok(page.document.querySelector('#f10-gran button[data-g="month"]').classList.contains('active'));
});

test('the Refresh button reloads the active tab', async () => {
  const { page, seen } = await render();
  page.click('#refresh-btn');
  await page.settle();
  assert.strictEqual(seen.length, 2);
  assert.strictEqual(seen[1].tab, 'overview');
});

test('a load that throws shows a tidy error in that tab and clears the loading overlay', async () => {
  const { page, doc } = await render((cfg) => { cfg.tabs[2].load = async () => { throw new Error('boom'); }; });
  const origError = page.window.console.error;
  page.window.console.error = () => {};
  page.click('#sidebar .nav-link[data-tab="notes"]');
  await page.settle();
  assert.strictEqual(doc.querySelector('#err-notes .error-box').textContent, 'Query error: boom');
  assert.ok(!doc.getElementById('loading').classList.contains('show'));
  page.click('#sidebar .nav-link[data-tab="overview"]');
  await page.settle();
  page.click('#sidebar .nav-link[data-tab="notes"]');
  await page.settle();
  page.window.console.error = origError;
  assert.ok(doc.querySelector('#err-notes .error-box'), 'error shown again on the failing tab only');
  assert.strictEqual(doc.getElementById('err-overview').innerHTML, '');
});

test('a tab with dateRange false hides the date control on that tab and gets dates null', async () => {
  const { page, doc, seen } = await render((cfg) => {
    cfg.controls.compare = true;
    cfg.tabs[2].dateRange = false;            // 'notes'
  });
  const dateCtrl = () => doc.getElementById('ctrl-dates');
  assert.ok(!dateCtrl().classList.contains('hidden'));
  assert.strictEqual(seen.at(-1).dates.s, '2026-11-05');
  page.click('#sidebar .nav-link[data-tab="notes"]');
  await page.settle();
  assert.ok(dateCtrl().classList.contains('hidden'));
  assert.strictEqual(seen.at(-1).tab, 'notes');
  assert.strictEqual(seen.at(-1).dates, null);
  assert.strictEqual('compare' in seen.at(-1), false, 'no compare without dates');
  page.click('#sidebar .nav-link[data-tab="trend"]');
  await page.settle();
  assert.ok(!dateCtrl().classList.contains('hidden'));
  assert.strictEqual(seen.at(-1).dates.s, '2026-11-05', 'the committed range comes back');
  assert.strictEqual(seen.at(-1).compare.mode, 'prev');
});

test('without any per-tab dateRange the shell never touches the date control\'s classes', async () => {
  const { page, doc } = await render();
  const dateCtrl = doc.getElementById('ctrl-dates');
  assert.strictEqual(dateCtrl.className, 'ctrl');
  dateCtrl.classList.add('hidden');           // a page that hid it itself keeps that state
  page.click('#sidebar .nav-link[data-tab="trend"]');
  await page.settle();
  assert.strictEqual(dateCtrl.className, 'ctrl hidden');
});

test('controls.dateRange false leaves out the picker and passes dates null', async () => {
  const { doc, seen } = await render((cfg) => { cfg.controls = { dateRange: false }; });
  assert.strictEqual(doc.getElementById('f10-daterange'), null);
  assert.strictEqual(seen[0].dates, null);
});
