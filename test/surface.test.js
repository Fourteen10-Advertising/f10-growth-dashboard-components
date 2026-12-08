/**
 * The README's "Supported surface" table is the contract client pages are checked
 * against. This keeps it exact: every listed function exists, every listed
 * element id is rendered, and names are unique.
 *
 * Run: node --test test/surface.test.js
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { boot, ROOT } = require('./helpers/harness');

function surface() {
  const md = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const section = md.split('\n## Supported surface\n')[1].split('\n## ')[0];
  return section.split('\n')
    .filter((l) => /^\| `/.test(l))
    .map((l) => { const c = l.split('|').map((s) => s.trim()); return { name: c[1].replace(/`/g, ''), kind: c[2], file: c[3] }; });
}

test('the table parses to one unique name per row', () => {
  const rows = surface();
  assert.ok(rows.length > 40);
  const names = rows.map((r) => r.name);
  assert.strictEqual(new Set(names).size, names.length);
  rows.forEach((r) => assert.match(r.kind, /^(function|global|element id)/, r.name));
});

test('every listed function exists after the framework loads', () => {
  const page = boot();
  page.run(fs.readFileSync(path.join(ROOT, 'f10-analytics.js'), 'utf8'), 'f10-analytics.js');
  surface().filter((r) => r.kind === 'function').forEach((r) => {
    const fn = r.name.split('.').reduce((o, k) => (o == null ? o : o[k]), page.window);
    assert.strictEqual(typeof fn, 'function', r.name);
    assert.match(fs.readFileSync(path.join(ROOT, r.file), 'utf8'), new RegExp(r.name.split('.').pop()), r.name + ' is in ' + r.file);
  });
});

test('every listed element id is rendered for a dashboard', async () => {
  const page = boot();
  page.run(`renderGrowthDashboard({ clientName: 'C', filters: { region: { label: 'Region', options: ['A'] } },
    tabs: [{ id: 'main', filters: ['region'], body: '', load: async () => {} }] });`);
  await page.settle();
  surface().filter((r) => r.kind.startsWith('element id')).forEach((r) => {
    const id = r.name.replace('{tabId}', 'main').replace('{filterId}', 'region');
    assert.ok(page.document.getElementById(id), r.name);
  });
});
