/**
 * The date-range picker: open, stage a range, Apply / Cancel, presets, and the
 * ctx.dates every tab receives. Driven only through the visible controls.
 *
 * Run: node --test test/date-picker.test.js
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { boot } = require('./helpers/harness');
const { shellConfig } = require('./helpers/scenarios');

async function render() {
  const seen = [];
  const page = boot();
  page.window.__cfg = shellConfig(seen);
  page.run('renderGrowthDashboard(window.__cfg);');
  await page.settle();
  const doc = page.document;
  return { page, seen, doc, pop: doc.getElementById('f10-dr-pop'), label: () => doc.getElementById('f10-dr-label').textContent };
}
const day = (d) => `#f10-dr-months .dr-day[data-d="${d}"]`;

test('shows the default range (defaultDays back to today) and starts closed', async () => {
  const { doc, pop, label } = await render();
  assert.strictEqual(pop.hidden, true);
  assert.strictEqual(doc.getElementById('f10-start').value, '2026-11-05');
  assert.strictEqual(doc.getElementById('f10-end').value, '2026-11-18');
  assert.strictEqual(label(), '5 Nov – 18 Nov 2026');
});

test('opening shows two months, today marked, the committed range highlighted', async () => {
  const { page, doc, pop } = await render();
  page.click('#f10-dr-trigger');
  assert.strictEqual(pop.hidden, false);
  assert.strictEqual(doc.getElementById('f10-dr-trigger').getAttribute('aria-expanded'), 'true');
  assert.deepStrictEqual([...doc.querySelectorAll('.dr-month-title')].map((e) => e.textContent), ['November 2026', 'December 2026']);
  assert.match(doc.querySelector(day('2026-11-05')).className, /is-start/);
  assert.match(doc.querySelector(day('2026-11-10')).className, /in-range/);
  assert.match(doc.querySelector(day('2026-11-18')).className, /is-end/);
  assert.match(doc.querySelector(day('2026-11-18')).className, /is-today/);
  page.click('#f10-dr-pop .dr-nav[data-nav="-1"]');
  assert.deepStrictEqual([...doc.querySelectorAll('.dr-month-title')].map((e) => e.textContent), ['October 2026', 'November 2026']);
});

test('two day clicks stage a range; Apply commits it and reloads with new dates', async () => {
  const { page, doc, seen, pop, label } = await render();
  page.click('#f10-dr-trigger');
  page.click(day('2026-11-09'));
  assert.strictEqual(doc.getElementById('f10-dr-sel').textContent, '9 Nov 2026 – pick end date');
  page.click(day('2026-11-02'));                // earlier day second: range is ordered
  assert.strictEqual(doc.getElementById('f10-dr-sel').textContent, '2 Nov – 9 Nov 2026');
  assert.strictEqual(pop.hidden, false, 'clicks inside the popover keep it open');
  assert.strictEqual(seen.length, 1, 'nothing reloads before Apply');
  page.click('#f10-dr-apply');
  await page.settle();
  assert.strictEqual(pop.hidden, true);
  assert.strictEqual(label(), '2 Nov – 9 Nov 2026');
  assert.strictEqual(seen.length, 2);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(seen[1].dates)),
    { s: '2026-11-02', e: '2026-11-09', days: 8, pyS: '2025-11-02', pyE: '2025-11-09', ppS: '2026-10-25', ppE: '2026-11-01' });
});

test('Cancel, an outside click and Escape all close without changing the range', async () => {
  const { page, doc, seen, pop, label } = await render();
  page.click('#f10-dr-trigger');
  page.click(day('2026-11-01'));
  page.click(day('2026-11-03'));
  page.click('#f10-dr-cancel');
  assert.strictEqual(pop.hidden, true);
  page.click('#f10-dr-trigger');
  assert.strictEqual(doc.getElementById('f10-dr-sel').textContent, '5 Nov – 18 Nov 2026', 'a reopen starts from the committed range');
  page.click('#page-title');
  assert.strictEqual(pop.hidden, true);
  page.click('#f10-dr-trigger');
  doc.dispatchEvent(new page.window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.strictEqual(pop.hidden, true);
  assert.strictEqual(label(), '5 Nov – 18 Nov 2026');
  assert.strictEqual(seen.length, 1);
});

test('presets stage their range; Apply commits it', async () => {
  const { page, doc, seen } = await render();
  page.click('#f10-dr-trigger');
  const presets = [...doc.querySelectorAll('#f10-dr-presets .dr-preset')];
  assert.deepStrictEqual(presets.map((b) => b.textContent), ['Last 7 days', 'Last 30 days', 'Last 90 days', 'This month', 'Last month']);
  presets[4].click();
  page.click('#f10-dr-apply');
  await page.settle();
  assert.strictEqual(seen.at(-1).dates.s, '2026-10-01');
  assert.strictEqual(seen.at(-1).dates.e, '2026-10-31');
  page.click('#f10-dr-trigger');
  doc.querySelectorAll('#f10-dr-presets .dr-preset')[0].click();
  page.click('#f10-dr-apply');
  await page.settle();
  assert.strictEqual(seen.at(-1).dates.s, '2026-11-12');
  assert.strictEqual(seen.at(-1).dates.e, '2026-11-18');
});

test('a long default window opens near today, not at the window start, and the label shows the year', async () => {
  const seen = [];
  const page = boot();
  page.window.__cfg = shellConfig(seen);
  page.window.__cfg.controls.defaultDays = 800;
  page.run('renderGrowthDashboard(window.__cfg);');
  await page.settle();
  const doc = page.document;
  const start = doc.getElementById('f10-start').value;
  assert.strictEqual(start.slice(0, 4), '2024', 'the window starts two years back');
  assert.strictEqual(doc.getElementById('f10-end').value, '2026-11-18');
  assert.match(doc.getElementById('f10-dr-label').textContent, /^9 \w+ 2024 – 18 Nov 2026$/);
  page.click('#f10-dr-trigger');
  assert.deepStrictEqual([...doc.querySelectorAll('.dr-month-title')].map((e) => e.textContent), ['October 2026', 'November 2026']);
  assert.match(doc.getElementById('f10-dr-sel').textContent, /^9 \w+ 2024 – 18 Nov 2026$/);
});

test('a range that crosses a month boundary opens with its start day visible and no future month', async () => {
  const seen = [];
  const page = boot({ now: '2026-11-05T10:00:00Z' });
  page.window.__cfg = shellConfig(seen);
  page.window.__cfg.controls.defaultDays = 13;
  page.run('renderGrowthDashboard(window.__cfg);');
  await page.settle();
  const doc = page.document;
  assert.strictEqual(doc.getElementById('f10-start').value, '2026-10-23');
  assert.strictEqual(doc.getElementById('f10-end').value, '2026-11-05');
  page.click('#f10-dr-trigger');
  assert.strictEqual(doc.getElementById('f10-dr-pop').hidden, false);
  assert.deepStrictEqual([...doc.querySelectorAll('.dr-month-title')].map((e) => e.textContent), ['October 2026', 'November 2026']);
  assert.match(doc.querySelector(day('2026-10-23')).className, /is-start/);
  assert.match(doc.querySelector(day('2026-11-05')).className, /is-end/);
});

test('a committed range in an earlier month reopens at the end of the range, with the year in the label', async () => {
  const { page, doc, label } = await render();
  page.click('#f10-dr-trigger');
  for (let i = 0; i < 3; i++) page.click('#f10-dr-pop .dr-nav[data-nav="-1"]');
  page.click(day('2026-08-25'));                 // starts in August, ends in September
  page.click(day('2026-09-21'));
  page.click('#f10-dr-apply');
  await page.settle();
  assert.match(label(), /^25 Aug – 21 \w+ 2026$/);
  page.click('#f10-dr-trigger');
  assert.strictEqual(doc.getElementById('f10-dr-pop').hidden, false);
  assert.deepStrictEqual([...doc.querySelectorAll('.dr-month-title')].map((e) => e.textContent), ['August 2026', 'September 2026']);
});
