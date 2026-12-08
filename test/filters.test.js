/**
 * The documented page pattern for a cascading (dependent) filter: the shell fills
 * each filter's options once, so a tab rebuilds the dependent #f-{filterId}
 * options in its own load after its query, and a capture-phase change listener on
 * the parent clears a stale child value before the shell reloads.
 *
 * Run: node --test test/filters.test.js
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { boot } = require('./helpers/harness');

const CAMPAIGNS = { AU: ['AU Brand', 'AU Search'], NZ: ['NZ Search'] };

async function render() {
  const page = boot({ route: (sql) => {
    const m = /region = '(\w+)'/.exec(sql);
    const list = m ? CAMPAIGNS[m[1]] : [...CAMPAIGNS.AU, ...CAMPAIGNS.NZ];
    return list.map((campaign_name) => ({ campaign_name }));
  } });
  page.run(`
    window.SEEN = [];
    renderGrowthDashboard({
      clientName: 'Client A',
      filters: {
        region: { label: 'Region', allLabel: 'All regions', options: ['AU', 'NZ'] },
        campaign: { label: 'Campaign', allLabel: 'All campaigns', options: [] },   // the page fills it
      },
      tabs: [{ id: 'perf', filters: ['region', 'campaign'], body: '', load: async (ctx) => {
        window.SEEN.push(ctx.filters);
        const where = ctx.filters.region ? " WHERE region = '" + sqlStr(ctx.filters.region) + "'" : '';
        const rows = await runQuery('SELECT DISTINCT campaign_name FROM campaigns' + where);
        const sel = document.getElementById('f-campaign'), cur = sel.value;
        const names = rows.map(r => r.campaign_name);
        sel.innerHTML = '<option value="">All campaigns</option>' + names.map(nm => '<option value="' + nm.replace(/"/g, '&quot;') + '">' + nm + '</option>').join('');
        sel.value = names.includes(cur) ? cur : '';
      } }],
    });
    document.getElementById('f-region').addEventListener('change', () => { document.getElementById('f-campaign').value = ''; }, true);`, 'cascade-page.js');
  await page.settle();
  const options = () => [...page.document.querySelectorAll('#f-campaign option')].map((o) => o.value);
  return { page, options, seen: () => JSON.parse(JSON.stringify(page.window.SEEN)) };
}

test('a page can rebuild a dependent filter\'s options from its own load', async () => {
  const { page, options, seen } = await render();
  assert.deepStrictEqual(options(), ['', 'AU Brand', 'AU Search', 'NZ Search'], 'the shell did not overwrite the page\'s options');
  page.change('#f-region', 'NZ');
  await page.settle();
  assert.deepStrictEqual(options(), ['', 'NZ Search']);
  page.change('#f-campaign', 'NZ Search');
  await page.settle();
  assert.deepStrictEqual(seen().at(-1), { region: 'NZ', campaign: 'NZ Search' });
});

test('changing the parent clears a stale child value before the shell reloads', async () => {
  const { page, options, seen } = await render();
  page.change('#f-region', 'AU');
  await page.settle();
  page.change('#f-campaign', 'AU Brand');
  await page.settle();
  page.change('#f-region', 'NZ');
  await page.settle();
  assert.deepStrictEqual(seen().at(-1), { region: 'NZ', campaign: '' }, 'the reload never saw the AU campaign with NZ');
  assert.deepStrictEqual(options(), ['', 'NZ Search']);
});
