# f10-growth-dashboard-components

> **Frozen as of 8 December 2026.** This repo is frozen at its last tag, v0.11.1. No new tags or releases will be cut. Existing apps that pin a released tag keep working through jsDelivr. New framework development happens in a private repo.

Shared CSS and JavaScript for F10 Netlify **growth** dashboards. Loaded by each dashboard via jsDelivr CDN — no build step required.

Where the [creative dashboard components](https://github.com/fourteen10-advertising/f10-creative-dashboard-components) bake a fixed report into the library (every creative dashboard is the same shape), growth dashboards differ a lot per client — different datasets, metrics, and channels. So this library is a **shell + toolkit**, not a finished report:

- **The library owns the chrome and orchestration** — the F10-branded sidebar, header, controls bar, tab switching, collapsible nav, per-tab filter visibility, the date-range and granularity controls, the loading overlay, and per-section error handling.
- **Each client owns its data** — the section bodies (KPI grids, tables, charts) and a `load(ctx)` function per tab that runs its BigQuery SQL and renders the result using the shared builders.

This keeps the look, feel, and plumbing identical across clients while leaving full room for per-client customisation.

## Files

| File | Purpose |
|---|---|
| `f10-growth-shared.css` | All shared styles: F10 brand tokens, sidebar, header, controls bar, KPI cards, tables, chart cards, badges, info/warn boxes, loading overlay |
| `f10-growth-core.js` | Toolkit: `runQuery()`/`parseBQ()`, formatters (`fmtAUD`, `fmtK`, `fmtPct`, `pct`, `chg`…), date/period maths (`computePeriods`, `gGroup`), `sqlStr()`/`sqlDate()`, and the `kpiCard()` / `buildTable()` (sortable) / `makeChart()` / `f10ComboChart()` / `f10ToggleChart()` builders |
| `f10-growth-shell.js` | `renderGrowthDashboard(config)` — builds the chrome from a manifest and wires all orchestration. Load AFTER core |
| `f10-analytics.js` | The `F10A` analytics facade (optional) |
| `test/`, `package.json` | The test suite and its one dev dependency (jsdom). Not loaded by dashboards |

## How to use in a dashboard

The entire dashboard body is `<div id="app"></div>`. Define a config manifest, load Chart.js + the three library files, then call `renderGrowthDashboard(config)`.

### 1. In `<head>`:

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@300;400;500;600&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/fourteen10-advertising/f10-growth-dashboard-components@v0.1.0/f10-growth-shared.css" />
```

### 2. Body + scripts:

```html
<body>
<div id="app"></div>

<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js"></script>
<script src="https://cdn.jsdelivr.net/gh/fourteen10-advertising/f10-growth-dashboard-components@v0.1.0/f10-growth-core.js"></script>
<script src="https://cdn.jsdelivr.net/gh/fourteen10-advertising/f10-growth-dashboard-components@v0.1.0/f10-growth-shell.js"></script>
<script>
  const BQ_FUNCTION = '/.netlify/functions/bq'; /* leave as-is */

  const DASHBOARD = {
    clientName: 'Acme',
    reportName: 'Growth Dashboard',
    controls: { dateRange: true, defaultDays: 13 },
    filters: {
      group: { label: 'Group', options: ['Brand', 'Generic', 'Competitor'] },
    },
    tabs: [
      {
        id: 'overview', group: 'Google Ads', navLabel: 'Overview',
        title: 'Platform Growth — Year over Year',
        sub: 'Google Ads performance vs the same period last year.',
        filters: ['group'],
        body: `
          <div class="sub-label">Headline</div>
          <div class="kpi-grid" id="ov-kpis"></div>
          <div class="table-card">
            <div class="table-card-header">Campaign Breakdown</div>
            <div class="table-wrap" id="ov-table"></div>
          </div>`,
        load: async (ctx) => {
          const d = ctx.dates, g = ctx.filters.group;
          const where = g ? ` AND group_name = '${sqlStr(g)}'` : '';
          const rows = await runQuery(`
            SELECT campaign_name, SUM(spend) AS spend, SUM(clicks) AS clicks
            FROM \`mcc-poc-477801.acme_marts.gads_campaign_daily\`
            WHERE date_start BETWEEN '${d.s}' AND '${d.e}'${where}
            GROUP BY campaign_name ORDER BY spend DESC`);
          const tot = rows.reduce((a, r) => a + n(r.spend), 0);
          document.getElementById('ov-kpis').innerHTML =
            kpiCard('Total Spend', fmtAUDFull(tot));
          buildTable('ov-table',
            [{ label: 'Campaign' }, { label: 'Spend', num: true }, { label: 'Clicks', num: true }],
            rows.map(r => [r.campaign_name, fmtAUDFull(r.spend), fmtK(r.clicks)]));
        },
      },
    ],
    initialTab: 'overview',
  };

  renderGrowthDashboard(DASHBOARD);
</script>
</body>
```

## Config manifest contract

| Field | Required | Purpose |
|---|---|---|
| `clientName` | yes | Sidebar client label |
| `reportName` | no | Sidebar sub-label + default page title (default `Growth Dashboard`) |
| `controls.dateRange` | no | Show the From/To date inputs (default `true`) |
| `controls.defaultDays` | no | Days of look-back for the default start date (default `13`) |
| `controls.defaultGranularity` | no | Initial granularity for `gGroup()` (`day`/`week`/`month`, default `week`) |
| `controls.compare` | no | Adds a "Compare to" choice inside the date picker and passes it to every tab as `ctx.compare`. `true`, or `{ options: [...] }`. See [Compare calendar](#compare-calendar-controlscompare). Default off |
| `filters` | no | Map of `{ id: { label, options, default?, allLabel?, required? } }`. `options` is an array of strings or `{ value, label }`, or an async function returning one. Rendered as a dropdown, shown only on tabs that list the id. Options are filled once; for a filter whose options depend on another filter, see [Cascading filters](#cascading-filters) |
| `tabs[]` | yes | One entry per nav item (see below) |
| `initialTab` | no | Tab id to open first (default first tab) |

### Each `tab`

| Field | Required | Purpose |
|---|---|---|
| `id` | yes | Unique key; the section panel is `#tab-<id>` and its error slot `#err-<id>` |
| `group` | no | Sidebar group heading; tabs sharing a group are collapsed together |
| `navLabel` | no | Sidebar link text (falls back to `title`, then `id`) |
| `dot` | no | CSS colour for the nav dot (optional accent) |
| `title` / `sub` | no | Section header copy |
| `warn` | no | HTML for a warning box above the body |
| `filters` | no | Array of filter ids to show on this tab |
| `granularity` | no | `true` to show the Daily/Weekly/Monthly selector on this tab |
| `dateRange` | no | `false` hides the date control while this tab is active and passes it `ctx.dates` as `null` (and no `ctx.compare`), the same as `controls.dateRange: false` but for one tab. For tabs whose data ignores the selected range (for example a fixed month-to-date view). The selected range is kept and comes back on the other tabs. Use this instead of hiding `#ctrl-dates` from page code; that id and the sidebar stay internal |
| `defaultRange` | no | `({ s, e, today }) => ({ s, e })`. Opening this tab commits the returned range (YYYY-MM-DD, `s <= e`) and updates the date label before the tab loads; `s` / `e` passed in are the range committed before the tab opened. The picker stays usable on the tab, so a viewer can pick another range (for example a past month). Leaving for a tab without `defaultRange` restores the range from before, so the default never leaks into other tabs; moving between two tabs that both have one applies each default and still restores the original range at the end. Clicking the open tab again keeps the viewer's range. A function that throws or returns an invalid range leaves the range alone. It must return `{ s, e }` directly, not a Promise: an async function's result is ignored. A page that needs the latest data day should fetch it once at startup into a variable and fall back to `e` until it arrives. Example, month to date ending on the latest data day: `let latest = null; runQuery('SELECT MAX(date) AS d FROM ...').then(r => { latest = r[0] && r[0].d; });` then `defaultRange: ({ e }) => ({ s: startOfMonth(latest || e), e: latest || e })`. Use this instead of writing `#f10-start`, `#f10-end` or the date label from page code |
| `body` | yes | HTML for the section's inner content (the element ids your `load` writes into) |
| `load` | yes | `async (ctx) => {…}` — runs the SQL and renders. Throwing surfaces a tidy error in the tab; the shell handles the loading overlay |

### The `ctx` passed to `load`

```js
{
  tab,          // active tab id
  dates,        // computePeriods(start, end): { s, e, days, pyS, pyE, ppS, ppE } (null if dateRange is off, for the dashboard or this tab)
  filters,      // { filterId: selectedValue } ('' means All)
  granularity,  // 'day' | 'week' | 'month'
  compare,      // only when controls.compare is set: { mode, s, e } (see below)
}
```

Use `gGroup(field, ctx.granularity)` for trend grouping and `computePeriods` (already applied to `ctx.dates`) for YoY/PoP comparisons.

### Compare calendar (`controls.compare`)

Lets the viewer choose what the selected range is compared against, from inside
the date picker, without the dashboard touching the picker's markup. The choice
is staged with the date range and committed by the same **Apply** button, and
every `load(ctx)` receives it as `ctx.compare`:

| `ctx.compare.mode` | Button | `s` / `e` |
|---|---|---|
| `prev` | Previous period | `ctx.dates.ppS` / `ctx.dates.ppE` |
| `year` | Previous year | `ctx.dates.pyS` / `ctx.dates.pyE` |
| `custom` | Custom dates | the range picked on the one-month calendar that opens under the buttons |
| `auto` | Tab default | `null` / `null`: no override, each tab uses its own default from `ctx.dates` |

```js
controls: { compare: true }                                  // Previous period, Previous year, Custom dates
controls: { compare: { options: ['auto', 'custom'] } }       // tabs keep their own YoY / PoP window unless the viewer picks custom dates
```

`options` picks which buttons show and in what order. The starting choice is the
first option that is not `custom`, because custom has no dates until the viewer
picks them: `['custom', 'prev']` starts on `prev`. If `custom` is the only option,
the dashboard starts as `auto` (`ctx.compare` is `{ mode: 'auto', s: null, e: null }`,
so each tab uses its own window) until the viewer picks dates, and no button is
highlighted. So `ctx.compare.s` and `e` are never null unless the mode is `auto`.
When the committed choice differs from the starting one, a short
note (for example "vs previous year", or the custom dates) shows under the date trigger.
Custom dates in a different year from the main range show the year on each date
(for example "1 Dec 2025"), in the note and in the picker; dates in the same year
show without it.
`prev` and `year` follow the date range when it changes; a custom window stays
until the viewer changes it. Choosing Custom dates without picking a day keeps the
previous choice. A tab uses it like this:

```js
load: async (ctx) => {
  const d = ctx.dates, c = ctx.compare;
  const [cs, ce] = c.mode === 'auto' ? [d.pyS, d.pyE] : [c.s, c.e];   // this tab's default is prior year
  // ... WHERE date BETWEEN '${cs}' AND '${ce}' for the comparison side
}
```

Without `controls.compare` (or with `controls.dateRange: false`) nothing is added
and `ctx` has no `compare` key.

### Cascading filters

The shell fills each filter's options once (a static list, or an async function
called once with no arguments) and does not refill one filter when another
changes. For a filter whose options depend on other filters or on the date range
(for example campaigns within the chosen region), the page fills it:

1. Give the dependent filter `options: []` so the shell never writes options of its own.
2. In the tab's `load(ctx)`, after its query, replace the options of
   `#f-{filterId}` from the rows, keeping the current value if it is still offered
   and falling back to `''` (All) if not. Before refilling, check that
   `ctx.filters` still matches the current parent select value, and skip the
   refill if it does not: a later change started a newer load, and an older query
   that finishes last must not overwrite its options.
3. On each parent filter's select, add a capture-phase `change` listener that sets
   the dependent select's value to `''`. It runs before the shell's own listener,
   so the reload never pairs a new parent value with a stale child value.

```js
filters: {
  region:   { label: 'Region', options: ['AU', 'NZ'] },
  campaign: { label: 'Campaign', allLabel: 'All campaigns', options: [] },
},
// in the tab's load(ctx), after the query:
if(document.getElementById('f-region').value !== ctx.filters.region) return;   // a newer load is on its way
const sel = document.getElementById('f-campaign'), cur = sel.value;
sel.innerHTML = '<option value="">All campaigns</option>' + names.map(nm => `<option value="${nm.replace(/"/g, '&quot;')}">${nm}</option>`).join('');
sel.value = names.includes(cur) ? cur : '';
// once, after renderGrowthDashboard:
document.getElementById('f-region').addEventListener('change', () => { document.getElementById('f-campaign').value = ''; }, true);
```

Rebuild the options after the query (after the first `await`), not before it: the
shell fills `options: []` in a microtask right after the first load starts.
`test/filters.test.js` covers this pattern.

## Tables

### `buildTable(containerId, headers, rows, opts?)`

`headers` is `[{ label, num }]`; `rows` is an array of arrays of cell HTML/strings.
Columns flagged `num: true` are right-aligned with tabular figures.

**Every table is sortable by default.** Clicking a header cycles
**ascending → descending → original order**, and the active column shows a ▲/▼
indicator. `num: true` columns sort numerically, the rest alphabetically. Ties and
empty cells keep their original relative order (the sort is stable), and empty
cells (`—`, blank, `null`) always sort last regardless of direction. Pass
`{ sortable: false }` to opt a table out.

Sort state is keyed by container id and **persists across redraws**, so changing a
filter, date range, or granularity keeps the viewer's chosen sort instead of
snapping back to default.

A cell's sortable value is the text **before any markup**, so a primary value with
a decoration appended sorts on the primary value:

```js
// sorts on 124655, not on the +5.7% delta chip
`${fmtAUDFull(spend)}<div class="kpi-change change-up">+5.7%</div>`
```

Numeric parsing strips `$`, thousands commas, a trailing `%`, and a trailing `x`
(so `$124,655`, `25.4%`, and `7.03x` all sort correctly). Keep the primary value
first in the cell and append any decoration after it.

## Charts

Two shared chart builders sit on top of `makeChart()`:

### `f10ComboChart(canvasId, labels, series, opts?)`

A multi-axis bars + lines chart in the F10 growth "trend" look. Spend bars sit on the left `$` axis; each line lands on an axis chosen by its `axis` field:

| `axis` | Axis | Use for |
|---|---|---|
| `cur` | left `$` | spend / revenue (bars or lines) |
| `cnt` | right count | volumes (leads, clicks, deals) |
| `cost` | right `$`, dashed | cost metrics (CPC, CPA) |
| `cpl` | separate right `$`, dashed | a cost metric an order of magnitude below `cost` that needs its own scale |

An axis is created only when a **visible** series uses it, so dropping a metric also drops its axis and keeps the chart readable.

```js
f10ComboChart('trend', labels, [
  { label: 'Ad Spend', data: spend, kind: 'bar',  axis: 'cur',  color: '#64748b' },
  { label: 'ROAS',     data: roas,  kind: 'line', axis: 'cnt',  color: '#f59e0b' },
  { label: 'CPA',      data: cpa,   kind: 'line', axis: 'cost', color: '#fa023c' },
]);
```

`opts`: `{ moneyTick, tooltip }` — optional Chart.js overrides (defaults format AUD and special-case ROAS as `Nx`).

### `f10ToggleChart(canvasId, togglesId, labels, series, opts?)`

The same chart **plus a metric-toggle chip row** rendered into the element with id `togglesId`. Each chip shows/hides one metric; a hidden metric leaves the chart entirely — axis included. This is the F10 answer to *"don't ship a second, near-identical chart just to isolate one metric"*: ship one chart and let the reader choose what to see.

Series accept two extra fields:

- `key` — stable id for a series (falls back to `label`). Toggle state is keyed on it and **persists across redraws**, so re-calling with fresh data (after a horizon or filter change) keeps the viewer's selection.
- `on: false` — start the metric hidden. `toggle: false` — always show it and give it no chip (e.g. the spend bar).

```html
<div class="chart-card-head">
  <div class="chart-card-title">Spend vs ROAS, CPA &amp; CPL</div>
  <div class="metric-seg" id="cohort-metrics"></div>
</div>
<div class="chart-wrap"><canvas id="cohort-trend"></canvas></div>
```
```js
f10ToggleChart('cohort-trend', 'cohort-metrics', labels, [
  { key: 'spend', label: 'Ad Spend', data: spend, kind: 'bar',  axis: 'cur',  color: '#64748b' },
  { key: 'roas',  label: 'ROAS',     data: roas,  kind: 'line', axis: 'cnt',  color: '#f59e0b' },
  { key: 'cpa',   label: 'CPA',      data: cpa,   kind: 'line', axis: 'cost', color: '#fa023c' },
  { key: 'cpl',   label: 'CPL',      data: cpl,   kind: 'line', axis: 'cpl',  color: '#a78bfa' },
]);
```

Chips use the `.metric-seg` style (a multi-select cousin of `.seg`).

## Budget pacing tab

### `f10PacingTab(cfg)`

Returns a ready-made tab object (`{id, group, navLabel, title, sub, body, load}`)
to spread into `config.tabs`. It shows month-to-date actuals against the
full-month targets prorated by days elapsed — per platform and blended — with a
status table (colour-coded pace badges) and two stacked through-the-month charts
(cumulative actual vs a dashed target-pace line, for spend and revenue).

It reads a governed BigQuery **targets table** plus the client's **actuals mart**,
so it never touches the source sheet. Pair it with the `budget-pacing-targets`
path in `f10-dataform` (which publishes `{client}_reporting.pacing_targets`).

```js
tabs: [
  f10PacingTab({
    targetsTable: 'mcc-poc-477801.acme_reporting.pacing_targets',
    actuals: {
      table: 'mcc-poc-477801.acme_marts.blended_campaign_daily',
      dateField: 'date_start',   // date column
      channelField: 'channel',   // channel column (values match platformMap)
      spend: 'spend',            // spend column
      revenue: 'revenue',        // revenue column
    },
    platformMap: { gads: 'Google Ads', meta: 'Meta', linkedin: 'LinkedIn' },
    revenueNote: 'Revenue is ad-attributed and lags spend on a longer attribution window.',
  }),
  // ...your other tabs
]
```

| `cfg` field | Required | Notes |
|---|---|---|
| `targetsTable` | yes | Fully-qualified `{project}.{client}_reporting.pacing_targets`. |
| `actuals.table` | yes | The mart the dashboard already reads for spend/revenue. |
| `actuals.dateField` / `channelField` / `spend` / `revenue` | no | Column names; default `date_start` / `channel` / `spend` / `revenue`. |
| `actuals.groupField` | no | Group column in the actuals mart (e.g. `group_name`). Required for `byGroup`. |
| `byGroup` | no | When `true` (and `groupField` set), the status table nests group rows under each platform with a platform subtotal; KPIs and charts stay blended. Default `false` (platform-level only). |
| `platformMap` | no | Maps targets platform codes (`gads`/`meta`/`linkedin`) to the mart's channel values. Default is the three above. |
| `revenueNote` | no | Caveat appended to the info box (e.g. attribution-window note). |
| `spendOnly` | no | When `true`, hide the revenue KPI + ROAS cards, the revenue table columns, and the revenue chart — for lead-gen clients with no tracked revenue. Default `false`. |
| `hideInfoBox` | no | When `true`, hide the explanatory info box (the prorate note + `revenueNote`). Default `false`. |
| `outlook` | no | Adds a spend-by-month table and bar chart under the pacing table: actual spend for past months, this month's spend to date and budget, and the budget for upcoming months. `true` shows 2 months back and 2 ahead; `{ pastMonths, futureMonths }` sets the window. Budgets come from the same targets table, so upcoming months only show once their rows are in the targets sheet. It also adds a spend-by-week table: `pastWeeks` weeks of actual spend (default 2), this week and `futureWeeks` weeks ahead (default 2) projected at each row's average daily spend over the last `runRateDays` days of data (default 3). Set both week counts to 0 to leave the weekly table out. Spend only. Default off. |
| `platformLabels` | no | `{ channelValue: 'Display name' }`. Names the platform rows in the pacing, month and week tables, for a mart whose channel values are codes (`gads`, `meta`). Without it the platform view shows the raw channel value and the group view's platform totals use built-in names for common codes. |
| `columns` | no | Extra status-table columns after the built-in ones: `[{ label, num, value(row) }]`. `value` gets the [pacing row](#pacing-row) and returns the cell HTML. `num: true` right-aligns and sorts numerically. |
| `rowFilter` | no | `(row, ctx) => boolean`. Keeps or drops each actuals and targets row before anything is summed, so KPIs, tables and charts agree. `row` is `{ kind, platform, group }`: `kind` is `'actual'` or `'target'`; `platform` is the mart's channel value (a target's platform code goes through `platformMap` first); `group` is the group name when `byGroup` is on, else `null`. `ctx` is the tab's ctx, so the filter can follow a dashboard filter. If a page wraps the tab's `load`, the wrapper should pass ctx through (`load: ctx => tab.load(ctx)`); called without one, the filter gets `{ filters: {} }`. Use it instead of wrapping or replacing `runQuery`. |
| `id` / `group` / `navLabel` / `title` / `sub` / `dot` | no | Chrome overrides; sensible defaults. |

Targets are full-month figures; the tab prorates them
(`expected_to_date = target * days_elapsed / days_in_month`). Spend and revenue
pace independently, and over-pacing on spend reads as a caution (amber), not a
win. Pace bands: below 0.9 behind/under, 0.9 to 1.1 on-track, above 1.1 ahead/over.

**Group breakdown (`byGroup`).** By default the tab shows one row per platform. Set `byGroup: true` with `actuals.groupField` pointing at a group column and give the targets sheet a `group_name` per row, and the table renders each group nested under its platform (Search / PMax under Google, Customer / Broker under Meta, …) with the platform total shown above its groups and a blended grand total. The targets platform code still maps through `platformMap`, so a platform that is in the targets but has no actuals rows (a channel not yet tracked in the warehouse) shows its groups at $0 actuals — use `revenueNote` to explain the gap. KPIs and the two cumulative charts remain blended.

**Spend by month (`outlook`).** Set `outlook: true` to answer "what did we spend, where are we this month, and what is budgeted next" on one screen. Rows follow the same platform and group nesting as the pacing table. A platform with budget rows but no actuals yet (for example a channel launching next month) appears as long as its targets code is in `platformMap`. The weekly table answers "what have we spent each week and where is spend heading at the current rate". Weeks run Monday to Sunday. This week is the week holding the first day without data, so it shows its actual days plus the rest of the week at the run rate (the header says how many days are actual); a load that ends on a Sunday projects the whole new week. Future weeks are 7 days at the run rate. The run rate is each row's average daily spend over the last `runRateDays` days of data, so it moves with every refresh and picks up a budget change within a few days. Projections do not know about planned budget changes. The month and week logic is tested in `tools/test-pacing-outlook.mjs` (`node tools/test-pacing-outlook.mjs`).

#### Pacing row

The object a `columns[].value(row)` receives, one per status-table row:

```js
{
  kind,      // 'platform' (a platform row, or a platform total in the group view) | 'group' | 'total' (the blended row)
  platform,  // the mart's channel value; null on the total row
  group,     // the group name on 'group' rows, else null
  spend:   { actual, target, expected, pace },   // month to date, full-month target, target prorated to date, actual / expected (null when expected is 0)
  revenue: { actual, target, expected, pace },
}
```

Format cells with the shared helpers so they match the built-in columns:

```js
f10PacingTab({
  // ...
  columns: [
    { label: 'Left to spend', num: true, value: r => fmtAUDFull(r.spend.target - r.spend.actual) },
    { label: 'Pace', num: true, value: r => f10PaceFmt(r.spend.pace) + ' ' + f10PaceBadge(r.spend.pace, 'spend') },
  ],
  // Leave one platform's group out of every total, or follow a dashboard filter:
  rowFilter: (row, ctx) => !(row.platform === 'meta' && row.group === 'Excluded'),
})
```

To give the pacing tab a dashboard filter (for example a channel dropdown), add the
filter id to the returned tab and read it in `rowFilter`:

```js
{ ...f10PacingTab({ /* ... */ rowFilter: (row, ctx) => !ctx.filters.channel || row.platform === ctx.filters.channel }),
  filters: ['channel'] }
```

## Ask tab (AI explorer)

### `f10AskTab(cfg)`

Returns a tab object to spread into `config.tabs`. It renders a question box and
shows the answer that a server-side `ask` Netlify function returns as a typed viz
spec, drawn only through the shared builders (`kpiCard`, `buildTable`,
`makeChart`, `f10ComboChart`), so answers look like the rest of the dashboard. The
model, the prompt and the SQL all live server-side; the component never builds SQL
and never sees a service account.

```js
f10AskTab({
  client: 'acme',                                       // tagged on analytics
  requestFunction: '/.netlify/functions/ask-request',   // enables "Add to my dashboard"
  suggestions: ['spend by platform', 'spend trend by week', 'top meta campaigns'],
})
```

The server side lives in `starter/netlify/functions/`: `ask.js` (the hybrid
curated-first Gemini pipeline), `ask-request.js` (the GitHub issue flow), and the
`ask-lib/` library (resolver, query guard, BigQuery and Gemini clients, cache,
rate limiter, log). Each client copies these like `bq.js` and drops in its own
`semantic-model.json`. See `docs/semantic-model.md` and `docs/ask-tab.md` for the
semantic model, the viz-spec contract, and the analytics funnel, and
`ask-lib/README.md` for per-site setup and env.

## Supported surface

Client code may use the functions, globals, element ids and CSS classes below, and
nothing else from the framework. They are covered by semver: a minor or patch release keeps
them working; removing or changing one is a major release. Everything else (for
example `F10G`, `loadActive`, `switchTab`, `getCtx`, `showError`, `f10PacingChart`,
the `dr*` and `f10Cmp*` helpers, `f10TabRange`, `f10SetRange`, `#f10-dr-pop` and the rest of the date picker's
markup, `#ctrl-dates` and the other `ctrl-*` wrappers, `#sidebar` and its links, `#{pacingId}-table` and the other ids inside a built-in tab) is internal
and can change in any release. If a dashboard needs something that is not listed,
add a general, documented option to the framework instead of reaching in.

One row per name. In element ids, `{...}` stands for a value from your config.

| Name | Kind | File | Use |
|---|---|---|---|
| `renderGrowthDashboard` | function | f10-growth-shell.js | Build the dashboard from the config manifest |
| `runQuery` | function | f10-growth-core.js | Run SQL through the bq proxy, returns plain row objects |
| `parseBQ` | function | f10-growth-core.js | Parse a raw BigQuery REST response into row objects |
| `sqlStr` | function | f10-growth-core.js | Escape a value for a single-quoted SQL string |
| `sqlDate` | function | f10-growth-core.js | Pass through a YYYY-MM-DD date, else `''` |
| `n` | function | f10-growth-core.js | Parse a number, `0` when not numeric |
| `fmt` | function | f10-growth-core.js | Format a number with en-AU grouping |
| `fmtAUD` | function | f10-growth-core.js | Short dollars (`$1.2k`, `$3.4M`) |
| `fmtAUDFull` | function | f10-growth-core.js | Full dollars (`$1,234`) |
| `fmtPct` | function | f10-growth-core.js | Percentage text |
| `fmtK` | function | f10-growth-core.js | Short count (`1.2k`) |
| `pct` | function | f10-growth-core.js | `a / b * 100`, `null` when `b` is 0 |
| `chg` | function | f10-growth-core.js | Change badge class and text |
| `today` | function | f10-growth-core.js | Today as YYYY-MM-DD |
| `daysAgo` | function | f10-growth-core.js | A date k days before today |
| `addDays` | function | f10-growth-core.js | Shift a date by k days |
| `subYear` | function | f10-growth-core.js | The same date a year earlier |
| `diffDays` | function | f10-growth-core.js | Days between two dates |
| `computePeriods` | function | f10-growth-core.js | Selected, prior-year and prior-period windows (`ctx.dates`) |
| `fmtDay` | function | f10-growth-core.js | A date as `5 Nov 2026`; `fmtDay(d, { year: false })` gives `5 Nov` |
| `fmtRange` | function | f10-growth-core.js | A range as `5 Nov – 18 Nov 2026`; the year is on both ends when they differ |
| `startOfMonth` | function | f10-growth-core.js | First day of the date's month |
| `endOfMonth` | function | f10-growth-core.js | Last day of the date's month |
| `gGroup` | function | f10-growth-core.js | `DATE_TRUNC` SQL for a granularity |
| `getCSS` | function | f10-growth-core.js | Read a CSS variable from `:root` |
| `kpiCard` | function | f10-growth-core.js | KPI card HTML |
| `buildTable` | function | f10-growth-core.js | Sortable table into a container |
| `makeChart` | function | f10-growth-core.js | Chart.js chart on a canvas, replacing any earlier one |
| `f10MoneyTick` | function | f10-growth-core.js | Dollar axis tick formatter |
| `f10ComboChart` | function | f10-growth-core.js | Bars and lines on shared axes |
| `f10ToggleChart` | function | f10-growth-core.js | Combo chart with metric toggle chips |
| `f10PacingTab` | function | f10-growth-core.js | Budget pacing tab object |
| `f10PaceStatus` | function | f10-growth-core.js | Pace band `{ cls, label }` for a pace ratio |
| `f10PaceBadge` | function | f10-growth-core.js | Pace badge HTML |
| `f10PaceFmt` | function | f10-growth-core.js | Pace ratio as a percentage |
| `f10AskTab` | function | f10-growth-core.js | Ask tab object |
| `F10A.track` | function | f10-analytics.js | Send an analytics event (no-op when analytics is not loaded) |
| `BQ_FUNCTION` | global (set by the page) | f10-growth-core.js | Path of the bq proxy, default `/.netlify/functions/bq` |
| `app` | element id (in the page) | f10-growth-shell.js | Where the dashboard renders |
| `tab-{tabId}` | element id | f10-growth-shell.js | A tab's section panel |
| `err-{tabId}` | element id | f10-growth-shell.js | A tab's error slot |
| `f-{filterId}` | element id | f10-growth-shell.js | A filter's `<select>`: read or set its value, listen for `change`, and replace its options as described in [Cascading filters](#cascading-filters) |
| `refresh-btn` | element id | f10-growth-shell.js | Refresh button: `click()` reloads the active tab |
| `f10-start` | element id | f10-growth-shell.js | Committed range start (YYYY-MM-DD), read only |
| `f10-end` | element id | f10-growth-shell.js | Committed range end (YYYY-MM-DD), read only |

### CSS classes for tab bodies

Tab bodies and `load` output may use these classes from `f10-growth-shared.css`
(the shared builders such as `kpiCard` and `buildTable` emit some of them). A page
may use them; it should not restyle them. One row per class.

| Name | Kind | File | Use |
|---|---|---|---|
| `kpi-grid` | css class | f10-growth-shared.css | Grid of KPI cards |
| `kpi-card` | css class | f10-growth-shared.css | One KPI card (emitted by `kpiCard`) |
| `highlight` | css class | f10-growth-shared.css | Accent KPI card, with `kpi-card` |
| `kpi-label` | css class | f10-growth-shared.css | KPI label |
| `kpi-value` | css class | f10-growth-shared.css | KPI value |
| `kpi-sub` | css class | f10-growth-shared.css | KPI sub-line |
| `kpi-change` | css class | f10-growth-shared.css | Change chip, in a card or a table cell |
| `change-up` | css class | f10-growth-shared.css | Good change, with `kpi-change` |
| `change-down` | css class | f10-growth-shared.css | Bad change, with `kpi-change` |
| `change-na` | css class | f10-growth-shared.css | No comparison, with `kpi-change` |
| `sub-label` | css class | f10-growth-shared.css | Small heading between blocks |
| `table-card` | css class | f10-growth-shared.css | Card around a table |
| `table-card-header` | css class | f10-growth-shared.css | Table card title |
| `table-wrap` | css class | f10-growth-shared.css | Scrolling table container (pass its id to `buildTable`) |
| `num` | css class | f10-growth-shared.css | Right-aligned tabular figures in a cell |
| `name-cell` | css class | f10-growth-shared.css | Truncated name cell |
| `no-data` | css class | f10-growth-shared.css | Empty-state text |
| `charts-grid` | css class | f10-growth-shared.css | Grid of chart cards |
| `chart-card` | css class | f10-growth-shared.css | Card around a chart |
| `chart-card-title` | css class | f10-growth-shared.css | Chart card title |
| `chart-wrap` | css class | f10-growth-shared.css | Sized chart container holding the `<canvas>` |
| `metric-seg` | css class | f10-growth-shared.css | Toggle chip row for `f10ToggleChart` |
| `metric-dot` | css class | f10-growth-shared.css | Colour dot in a toggle chip |
| `seg` | css class | f10-growth-shared.css | Single-select segmented buttons |
| `info-box` | css class | f10-growth-shared.css | Explanatory note |
| `warn-box` | css class | f10-growth-shared.css | Warning note |
| `badge` | css class | f10-growth-shared.css | Status badge |
| `badge-green` | css class | f10-growth-shared.css | Badge colour |
| `badge-red` | css class | f10-growth-shared.css | Badge colour |
| `badge-blue` | css class | f10-growth-shared.css | Badge colour |
| `badge-orange` | css class | f10-growth-shared.css | Badge colour |
| `badge-grey` | css class | f10-growth-shared.css | Badge colour |
| `badge-purple` | css class | f10-growth-shared.css | Badge colour |

Internal classes, which can change in any release and which a page should neither
use nor restyle: the sidebar and header (`sidebar-header`, `client-name`,
`report-name`, `nav-link`, `nav-dot`, `nav-group-label`, `nav-group-items`,
`nav-group-arrow`, `sidebar-footer`, `page-header`, `header-right`, `last-updated`,
`refresh-btn`), the controls bar and date picker (`controls-bar`, `ctrl`,
`daterange` and every `daterange-*`, every `dr-*`, every `f10-cmp*`), the section
chrome (`section`, `section-header`, `section-title`, `section-sub`, `error-box`),
the loading overlay (`spinner`, `loading-text`), table sorting (`sortable`,
`sort-ind`), the Ask tab (every `ask-*`), and state classes (`active`, `hidden`,
`show`, `open`).

Ids your own tab bodies create are yours. The manifest fields, `ctx`, and the
`f10PacingTab` and `f10AskTab` options are documented in their sections above.

## Tests

`npm test` runs the suite in `test/` (Node's built-in test runner with jsdom) and
the pacing outlook checks in `tools/`. CI (`.github/workflows/ci.yml`) runs it on
every pull request. The suite loads the real framework files into a page with a
fixed clock and a fake bq proxy that answers from synthetic fixtures, then drives
it the way a viewer would:

| File | Covers |
|---|---|
| `test/shell.test.js` | chrome, tab switching, per-tab filters and granularity, refresh, errors |
| `test/date-picker.test.js` | open, stage, Apply, Cancel, presets, `ctx.dates` |
| `test/compare.test.js` | `controls.compare` and `ctx.compare`, including a test page that adds a compare calendar without reaching into the picker |
| `test/pacing.test.js` | `f10PacingTab` with fixtures, `rowFilter` (runQuery stays untouched), `columns`, `platformLabels` |
| `test/tab-range.test.js` | per-tab `defaultRange`: applied on open, picker usable on the tab, previous range restored on leaving |
| `test/filters.test.js` | the cascading filter pattern a page uses to refill a dependent filter |
| `test/defaults.test.js` | a dashboard that uses none of the newer options renders, queries and passes ctx exactly as v0.10.0 did |

`test/fixtures/golden-v0.10.0.json` is the v0.10.0 output for the scenarios in
`test/helpers/scenarios.js`, made with `node tools/make-golden.js <dir>` from the
v0.10.0 files. Regenerate it only when a release deliberately changes default
output, and say so in the release notes. It was regenerated once, for v0.11.1,
for the year added to the date-range label (see Release notes).

## Theming / branding

All colours are CSS variables on `:root` in `f10-growth-shared.css`:

```css
--young-blood: #4b000f;  /* sidebar + primary brand */
--stabilo: #c8ff00;       /* accent / active state */
--stabilo-red: #fa023c;   /* warnings / negatives */
--paper / --paper-dark;   /* card + border greys */
--good / --bad;           /* positive / negative deltas */
```

Type is Archivo. KPI cards, tables, chart cards, and badges all share the creative-reporting visual language so growth and creative dashboards look like one family. To restyle per client, override these variables in the dashboard's own `<style>` block.

## Security

Growth dashboards read BigQuery through a Netlify function (`netlify/functions/bq.js`, shipped in `starter/`). That proxy:

- locks CORS to `ALLOWED_ORIGIN` (no wildcard);
- caps cost with `maximumBytesBilled`;
- returns a generic error to the browser (no schema leakage) while logging detail server-side.

Always route client-built filter values through `sqlStr()` and dates through `sqlDate()` (the shell does the latter for the date controls automatically). The endpoint is **not** an authentication boundary — restrict access to the deployed site at the Netlify level (site password / SSO / IP allowlist), and set `ALLOWED_ORIGIN` to the site's own origin in the Netlify environment.

## Versioning

Each release is tagged (e.g. `v0.1.0`). Dashboards pin to a tag in their jsDelivr URLs and bump it to pick up changes. jsDelivr caches tags immutably, so always cut a **new** tag rather than re-pointing an existing one. Semver: patch for fixes, minor for new config/behaviour, major for breaking manifest changes.

## Release notes

### v0.11.1

Fixes the date-range picker so a person cannot pick the wrong year by accident.
Found on a client dashboard with an 800-day default window: the calendar opened
on the month the window started in, two years back, and the label never showed
the year, so a plausible "1 Aug to 31 Aug" could be picked in the wrong year and
return an empty dashboard.

- The date label and the selection summary now show the year, for example
  `5 Nov to 18 Nov 2026`, or `28 Dec 2025 to 4 Jan 2026` when the range crosses
  a year. **Dashboard owners: the label text changes on every dashboard.** If a
  page or test reads the label text, expect the year at the end. Tabs that call
  `fmtDay` or `fmtRange` directly get the year too; pass `{ year: false }` to
  `fmtDay` for the old text.
- The calendar opens on the later of the range's start month and the month before
  its end month, so the end month is the right-hand panel when the range spans
  months. A range that spans two months is shown in full; a range within one month
  opens on that month and the next. A long default window opens on the last two months of the range, near
  the current date, instead of years back at its start. A range picked in the
  past opens at the end of that range.
- The compare calendar label is unchanged.
- `test/fixtures/golden-v0.10.0.json` was regenerated for this change; the date
  label is the only difference in it.

## Release process

Because dashboards pin to a tag, a dashboard pointing at `@vX.Y.Z` 404s its assets until that tag exists. For every release:

1. **Merge the components PR** to `main`.
2. **Create and publish the tag** on `main` at the merge commit (`git tag vX.Y.Z <sha> && git push origin vX.Y.Z`, or GitHub → Releases), and publish the GitHub Release for it in the same step. jsDelivr serves a tag as soon as it is pushed, so a tag is live the moment it exists. This must be done by someone with tag push access. It cannot be done from the Claude Code web sandbox, which is restricted to feature-branch pushes.
3. **Verify the tag resolves** (`git ls-remote --tags origin | grep vX.Y.Z`).
4. **Bump and merge the dashboard PRs** to the new tag; Netlify redeploys each site.
5. **Smoke-test** each deployed dashboard.

> During pre-release development a dashboard may point its jsDelivr URLs at a feature branch (e.g. `@claude/laughing-shannon-9f2atm`) to validate end-to-end, then switch to the cut tag once it exists.

## Dashboards using this library

Each client dashboard lives in its own private repo and pins this library to a
tag. Client names and data never go in this repo; examples and test fixtures use
made-up names and numbers.

## Doc-sync

Documentation moves with code in this repo:

- **CI (enforced):** the `doc-sync` GitHub Action fails a PR/push when code or
  config changes without a docs change. Add `[skip-docs]` to a commit message
  to bypass a change that genuinely needs none.
- **Local (fast catch):** after cloning, run once — `git config core.hooksPath
  .githooks` (or `sh .githooks/setup.sh`) — to enable the pre-commit hook that
  checks the same thing before you commit.
