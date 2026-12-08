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
  rows.forEach((r) => assert.match(r.kind, /^(function|global|element id|css class)/, r.name));
  assert.ok(rows.filter((r) => r.kind === 'css class').length >= 20, 'CSS classes for tab bodies are listed');
});

test('every listed CSS class is defined in f10-growth-shared.css', () => {
  const css = fs.readFileSync(path.join(ROOT, 'f10-growth-shared.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  surface().filter((r) => r.kind === 'css class').forEach((r) => {
    assert.strictEqual(r.file, 'f10-growth-shared.css', r.name);
    assert.match(css, new RegExp('\\.' + r.name.replace(/-/g, '\\-') + '(?![\\w-])'), r.name);
  });
});

test('classes the shared builders emit are in the supported list', async () => {
  const supported = new Set(surface().filter((r) => r.kind === 'css class').map((r) => r.name));
  const page = boot();
  page.run(`document.getElementById('app').innerHTML = '<div class="table-wrap" id="t1"></div><div class="table-wrap" id="t2"></div><div id="k"></div>';
    document.getElementById('k').innerHTML = kpiCard('Spend', '$1', 'sub', 2, 1, false, { highlight: true }) + f10PaceBadge(1, 'spend');
    buildTable('t1', [{ label: 'A' }, { label: 'B', num: true }], [['x', '1']], { sortable: false });
    buildTable('t2', [], []);`);
  const used = new Set([...page.document.querySelectorAll('#app [class]')].flatMap((el) => [...el.classList]));
  used.forEach((c) => assert.ok(supported.has(c), c));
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
