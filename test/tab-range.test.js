/**
 * Per-tab default range (tab.defaultRange): opening the tab commits its range,
 * the picker stays usable there, and leaving restores the range committed before.
 *
 * Run: node --test test/tab-range.test.js
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { boot } = require('./helpers/harness');

/* A page whose month-to-date tab ends on the latest data day (16 Nov), not today (18 Nov). */
async function render(extra) {
  const page = boot();
  page.run(`
    window.SEEN = [];
    const LATEST = '2026-11-16';
    const rec = async (ctx) => { window.SEEN.push(ctx); };
    renderGrowthDashboard(Object.assign({
      clientName: 'Client A',
      controls: { compare: true },
      tabs: [
        { id: 'overview', body: '', load: rec },
        { id: 'pacing', body: '', load: rec, defaultRange: ({ e }) => { const end = LATEST || e; return { s: startOfMonth(end), e: end }; } },
        { id: 'lastmonth', body: '', load: rec, defaultRange: ({ today }) => { const lm = addDays(startOfMonth(today), -1); return { s: startOfMonth(lm), e: endOfMonth(lm) }; } },
        { id: 'broken', body: '', load: rec, defaultRange: () => { throw new Error('bad'); } },
        { id: 'invalid', body: '', load: rec, defaultRange: () => ({ s: '2026-11-20', e: '2026-11-01' }) },
        { id: 'async', body: '', load: rec, defaultRange: async () => ({ s: '2026-11-01', e: '2026-11-16' }) },
      ],
    }, ${extra || '{}'}));`, 'tab-range-page.js');
  await page.settle();
  const doc = page.document;
  const go = async (id) => { page.click(`#sidebar .nav-link[data-tab="${id}"]`); await page.settle(); };
  const last = () => page.window.SEEN.at(-1);
  const range = () => [doc.getElementById('f10-start').value, doc.getElementById('f10-end').value, doc.getElementById('f10-dr-label').textContent];
  const pick = async (a, b) => {
    page.click('#f10-dr-trigger');
    while (!doc.querySelector(`#f10-dr-months .dr-day[data-d="${a}"]`)) page.click('#f10-dr-pop .dr-nav[data-nav="-1"]');
    page.click(`#f10-dr-months .dr-day[data-d="${a}"]`);
    page.click(`#f10-dr-months .dr-day[data-d="${b}"]`);
    page.click('#f10-dr-apply');
    await page.settle();
  };
  return { page, doc, go, last, range, pick };
}

test('opening the tab commits its default range; leaving restores the previous range', async () => {
  const { go, last, range } = await render();
  assert.deepStrictEqual(range(), ['2026-11-05', '2026-11-18', '5 Nov – 18 Nov 2026']);
  await go('pacing');
  assert.deepStrictEqual(range(), ['2026-11-01', '2026-11-16', '1 Nov – 16 Nov 2026']);
  assert.strictEqual(last().tab, 'pacing');
  assert.strictEqual(last().dates.s, '2026-11-01');
  assert.strictEqual(last().dates.e, '2026-11-16');
  assert.deepStrictEqual([last().compare.s, last().compare.e], ['2026-10-16', '2026-10-31'], 'compare follows the default range');
  await go('overview');
  assert.deepStrictEqual(range(), ['2026-11-05', '2026-11-18', '5 Nov – 18 Nov 2026']);
  assert.strictEqual(last().dates.s, '2026-11-05');
});

test('the picker stays usable on the tab; leaving still restores the range from before the tab', async () => {
  const { go, last, range, pick } = await render();
  await pick('2026-11-02', '2026-11-09');                  // viewer's own range on another tab
  await go('pacing');
  assert.deepStrictEqual(range().slice(0, 2), ['2026-11-01', '2026-11-16']);
  await pick('2026-10-01', '2026-10-31');                  // review a past month on the tab
  assert.strictEqual(last().tab, 'pacing');
  assert.deepStrictEqual([last().dates.s, last().dates.e], ['2026-10-01', '2026-10-31']);
  assert.strictEqual(range()[2], '1 Oct – 31 Oct 2026');
  await go('overview');
  assert.deepStrictEqual(range(), ['2026-11-02', '2026-11-09', '2 Nov – 9 Nov 2026']);
  assert.deepStrictEqual([last().dates.s, last().dates.e], ['2026-11-02', '2026-11-09']);
  await go('pacing');
  assert.deepStrictEqual(range().slice(0, 2), ['2026-11-01', '2026-11-16'], 'the default applies again on the next visit');
});

test('clicking the open tab again keeps the viewer\'s range', async () => {
  const { go, range, pick } = await render();
  await go('pacing');
  await pick('2026-10-01', '2026-10-31');
  await go('pacing');
  assert.deepStrictEqual(range().slice(0, 2), ['2026-10-01', '2026-10-31']);
});

test('moving between two default-range tabs applies each default and restores the original at the end', async () => {
  const { go, range } = await render();
  await go('pacing');
  await go('lastmonth');
  assert.deepStrictEqual(range(), ['2026-10-01', '2026-10-31', '1 Oct – 31 Oct 2026']);
  await go('overview');
  assert.deepStrictEqual(range().slice(0, 2), ['2026-11-05', '2026-11-18']);
});

test('an initial tab with a default range starts on it; leaving restores the dashboard default', async () => {
  const { go, last, range } = await render(`{ initialTab: 'pacing' }`);
  assert.strictEqual(last().tab, 'pacing');
  assert.deepStrictEqual([last().dates.s, last().dates.e], ['2026-11-01', '2026-11-16']);
  await go('overview');
  assert.deepStrictEqual(range().slice(0, 2), ['2026-11-05', '2026-11-18']);
});

test('a default that throws or is not a valid range leaves the range alone and the tab still loads', async () => {
  const { page, go, last, range } = await render();
  const origError = page.window.console.error;
  page.window.console.error = () => {};
  await go('broken');
  page.window.console.error = origError;
  assert.strictEqual(last().tab, 'broken');
  assert.deepStrictEqual(range().slice(0, 2), ['2026-11-05', '2026-11-18']);
  await go('invalid');
  assert.strictEqual(last().tab, 'invalid');
  assert.deepStrictEqual(range().slice(0, 2), ['2026-11-05', '2026-11-18']);
  await go('async');                                       // a Promise is not a range: ignored
  assert.strictEqual(last().tab, 'async');
  assert.deepStrictEqual(range().slice(0, 2), ['2026-11-05', '2026-11-18']);
  assert.strictEqual(last().dates.s, '2026-11-05');
});
