/**
 * Backward compatibility: a dashboard that uses none of the options added after
 * v0.10.0 must render exactly what v0.10.0 rendered, send the same SQL, and pass
 * its tabs the same ctx. The golden file was produced by tools/make-golden.js
 * (see test/helpers/scenarios.js). It was made from the v0.10.0 files and
 * regenerated once for v0.11.1, whose only change to default output is the year
 * on the date-range label and selection summary ("5 Nov – 18 Nov 2026").
 *
 * Run: node --test test/defaults.test.js
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { runAll } = require('./helpers/scenarios');

const golden = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'golden-v0.10.0.json'), 'utf8'));

test('default output is byte-identical to v0.10.0 apart from the year on the date label', async (t) => {
  const now = await runAll();
  assert.deepStrictEqual(Object.keys(now).sort(), Object.keys(golden).sort(), 'same scenarios');
  for (const key of Object.keys(golden)) {
    await t.test(key, () => assert.strictEqual(now[key], golden[key]));
  }
});

test('the golden file covers the shell, the date picker and every pacing mode', () => {
  const keys = Object.keys(golden);
  ['shell.app', 'shell.ctx', 'picker.open', 'picker.applied', 'pacing.flat.body', 'pacing.groupSpendOutlook.body', 'pacing.flatOutlookSmall.body', 'pacing.groupRevenue.body']
    .forEach((k) => assert.ok(keys.includes(k), k));
  // Guard against a golden made from a page that never rendered.
  assert.match(golden['shell.app'], /id="f10-dr-pop"/);
  assert.match(golden['pacing.flat.body'], /<td class="">Google Ads<\/td>/);
  assert.match(golden['pacing.groupSpendOutlook.body'], /Spend by week/);
  assert.doesNotMatch(golden['shell.ctx'], /compare/);
});
