/**
 * Synthetic pacing fixtures (no real client data). One daily actuals series and
 * one targets table, plus a router that answers each SQL query f10PacingTab sends
 * the way BigQuery would for these tables.
 *
 * Daily spend / revenue, every day from 1 Sep to the latest data day (17 Nov 2026):
 *   gads  Search    120 / 480      gads  PMax     50 / 150
 *   meta  Customer   80 / 200      meta  Broker   20 /   0
 * Targets (full month): see TARGETS. LinkedIn has a target but no actuals.
 */
'use strict';

const LATEST = '2026-11-17';
const FIRST = '2026-09-01';
const SERIES = [
  { platform: 'gads', group: 'Search', spend: 120, revenue: 480 },
  { platform: 'gads', group: 'PMax', spend: 50, revenue: 150 },
  { platform: 'meta', group: 'Customer', spend: 80, revenue: 200 },
  { platform: 'meta', group: 'Broker', spend: 20, revenue: 0 },
];
const TARGETS = [
  ['2026-10-01', 'gads', 'Search', 3600, 14400], ['2026-10-01', 'gads', 'PMax', 1500, 4500],
  ['2026-10-01', 'meta', 'Customer', 2400, 6000], ['2026-10-01', 'meta', 'Broker', 600, 0],
  ['2026-11-01', 'gads', 'Search', 3000, 12000], ['2026-11-01', 'gads', 'PMax', 1500, 4500],
  ['2026-11-01', 'meta', 'Customer', 2400, 6000], ['2026-11-01', 'meta', 'Broker', 600, 0],
  ['2026-11-01', 'linkedin', 'Broker', 900, 0],
  ['2026-12-01', 'gads', 'Search', 4000, 16000], ['2026-12-01', 'meta', 'Customer', 2500, 6000],
  ['2027-01-01', 'gads', 'Search', 4200, 16800],
].map(([month, platform, group_name, target_spend, target_revenue]) => ({ month, platform, group_name, target_spend, target_revenue }));

function days(from, to) {
  const out = [];
  for (let d = new Date(from + 'T00:00:00Z'); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}
const DAILY = [];
days(FIRST, LATEST).forEach((date) => SERIES.forEach((s) => DAILY.push({ ...s, date })));

/* Sum DAILY into rows keyed by keyFn, with sum fields. */
function rollup(rows, keyFn, make) {
  const acc = new Map();
  rows.forEach((r) => {
    const k = keyFn(r);
    const cur = acc.get(k) || make(r);
    cur.spend += r.spend; cur.revenue += r.revenue;
    acc.set(k, cur);
  });
  return [...acc.values()];
}

/**
 * router({ channels }) -> (sql) => rows
 *   channels maps a platform code to the value the actuals mart stores in its
 *   channel column (identity by default, e.g. { gads: 'Google Ads' } for a mart
 *   with display names).
 */
function router(opts = {}) {
  const ch = (p) => (opts.channels && opts.channels[p]) || p;
  return (sql) => {
    const byGroup = !/CAST\(NULL AS STRING\)/.test(sql) && /AS grp/.test(sql);
    if (/target_spend/.test(sql)) return TARGETS;
    if (/latest_date/.test(sql)) {
      const mtd = DAILY.filter((r) => r.date >= LATEST.slice(0, 8) + '01');
      return rollup(mtd, (r) => [r.platform, byGroup ? r.group : '', r.date].join('|'), (r) => ({
        channel: ch(r.platform), ...(byGroup ? { grp: r.group } : {}), date: r.date, latest_date: LATEST, spend: 0, revenue: 0,
      })).map((r) => ({ ...r, spend: r.spend.toFixed(2), revenue: r.revenue.toFixed(2) }));
    }
    if (/%Y-%m-01/.test(sql)) {
      return rollup(DAILY, (r) => [r.platform, byGroup ? r.group : '', r.date.slice(0, 7)].join('|'), (r) => ({
        channel: ch(r.platform), grp: byGroup ? r.group : null, month: r.date.slice(0, 8) + '01', spend: 0, revenue: 0,
      })).map(({ revenue, ...r }) => r);
    }
    if (/LEAST\(/.test(sql)) {
      return rollup(DAILY, (r) => [r.platform, byGroup ? r.group : '', r.date].join('|'), (r) => ({
        channel: ch(r.platform), grp: byGroup ? r.group : null, date: r.date, spend: 0, revenue: 0,
      })).map(({ revenue, ...r }) => r);
    }
    return [];
  };
}

module.exports = { router, LATEST, TARGETS, SERIES };
