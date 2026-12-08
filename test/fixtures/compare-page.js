/* A test dashboard page's inline script: what a client index.html would contain
   to add a compare calendar. It only uses the documented manifest (controls.compare)
   and ctx.compare; it never looks up any element of the date picker. */
const COMPARE_LOADS = [];
renderGrowthDashboard({
  clientName: 'Client A',
  controls: { dateRange: true, defaultDays: 13, compare: true },
  tabs: [{
    id: 'growth', title: 'Growth vs comparison',
    body: '<div id="growth-window"></div>',
    load: async (ctx) => {
      COMPARE_LOADS.push(ctx.compare);
      document.getElementById('growth-window').textContent = ctx.compare.mode + ': ' + ctx.compare.s + ' to ' + ctx.compare.e;
    },
  }],
});
window.COMPARE_LOADS = COMPARE_LOADS;
