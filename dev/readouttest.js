/* The Rink view's Readout and Needs attention folds.

   Run the fake Supabase first:  node dev/fake-supabase.js &
   then:                         node dev/readouttest.js

   Under the map and the colour key the Rink view has two folds, in this order: Readout (the figures for fine tuning) and Needs
   attention (the spots that want a flood or a shave). Both are closed until asked, a closed Needs attention shows how many
   spots are on it, and both go away on the Measurement builder page with the rest of the Rink view's readout. */
const k = require('./shellkit');
const { ok, sleep, B } = k;

(async () => {
await fetch(B + '/__reset');
await k.seed();
const tok = await k.login('operations@conwayarena.local', k.ACCESS);
const b = await k.chromium.launch();
const errs = [];
const mk = async (opts) => {
  const ctx = await b.newContext(Object.assign({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } }, opts));
  await ctx.addInitScript(c => { window.__SYNC_CONFIG__ = c; }, { url: B, anon: 'test' });
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log('  !! pageerror: ' + String(e).split('\n')[0]));
  p.on('console', m => { if (m.type() === 'error' && !/sw\.js|404/i.test(m.text())) errs.push(m.text()); });
  return { ctx, p };
};
const iceIn = async (p, hash) => { await p.goto(B + '/ice.html#' + hash); await p.waitForSelector('.sync-gate #sg-code'); await p.fill('.sync-gate #sg-code', k.ACCESS); await p.click('.sync-gate button'); await p.waitForSelector('#expTv'); await sleep(1800); };
/* Seen on the page: sized, and not inside a closed fold (a browser keeps the size of what is folded away, so the size alone proves nothing). */
const vis = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); if (!e || !(e.offsetWidth || e.offsetHeight)) return false; const d = e.closest('details'); return !(d && !d.open && !e.closest('summary')); }, sel);
const post = rows => fetch(B + '/rest/v1/records?on_conflict=kind,id', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(rows) });
const round = (id, sheetId, fac, ord, data) => ({ kind: 'session', id, deleted: false, body: { id, fac, sheetId, ord, date: new Date().toISOString(), mode: 'moderate', data, notes: {}, updatedAt: new Date().toISOString() } });

/* a full moderate round: four spots low (to flood), three high (to shave), the rest ideal */
let { ctx, p } = await mk();
await iceIn(p, '/f/f1/s/s1/rink');
const zones = await p.evaluate(() => POINTS.map(q => [q.x + ',' + q.y, zoneOf(q)]));
const odd = { 'Center · bottom': '1 1/8"', 'Center · mid': '1 1/4"', 'Center · top': '1 3/8"', 'R FO–goal · bottom': '1 3/8"', 'L goal line · bottom': '1 7/8"', 'R blue line · mid': '1 3/4"', 'L FO–blue · top': '1 5/8"' };
const data = {}; zones.forEach(([key, z]) => { data[key] = odd[z] || '1 1/2"'; });
const calm = {}; zones.forEach(([key]) => { calm[key] = '1 1/2"'; });
await post([round('zodd', 's1', 'f1', 9, data), round('zcalm', 's2', 'f2', 9, calm)]);
await p.reload(); await p.waitForSelector('#expTv'); await sleep(2200);
await p.selectOption('#sessSel', 'zodd'); await sleep(1200);

/* ---- where they are and how they start ---- */
ok('there are two folds, Readout first and Needs attention after it', await p.evaluate(() => { const a = document.getElementById('roFold'), n = document.getElementById('needsFold'); return !!a && !!n && a.tagName === 'DETAILS' && n.tagName === 'DETAILS' && !!(a.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING) && /Readout/.test(a.firstElementChild.textContent) && /Needs attention/.test(n.firstElementChild.textContent); }));
ok('both start closed, so their figures and list are not on the page', await p.evaluate(() => !document.getElementById('roFold').open && !document.getElementById('needsFold').open) && !(await vis(p, '#stAvg')) && !(await vis(p, '#todo')));
ok('each shows its bar, and the Readout bar keeps its target', await vis(p, '#roFold > summary') && await vis(p, '#needsFold > summary') && /target 1 ?(½|1\/2)/.test(await p.textContent('#targetNote')));
ok('the closed Needs attention bar says how many spots: seven here', /Needs attention\s*·\s*7/.test(await p.textContent('#needsFold > summary')), await p.textContent('#needsFold > summary'));

/* ---- opening them ---- */
await p.click('#roFold > summary'); await sleep(300);
ok('the Readout bar opens the figures and leaves Needs attention closed', await vis(p, '#stAvg') && /^\d\.\d+/.test((await p.textContent('#stAvg')).trim()) && !(await vis(p, '#todo')) && await p.evaluate(() => !document.getElementById('needsFold').open));
ok('the figures are all there: average, in ideal, the three thirds, thinnest and thickest, the plan', await p.evaluate(() => ['stAvg', 'stIdeal', 'zL', 'zN', 'zR', 'stMinTag', 'stMaxTag', 'plan'].every(id => { const e = document.getElementById(id); return e && e.offsetWidth && e.textContent.trim().length > 0; })));
await p.click('#needsFold > summary'); await sleep(300);
const items = await p.$$eval('#todo li:not(.empty)', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
ok('Needs attention lists the seven spots, thinnest first, then thickest', items.length === 7 && /flood · 1 1\/8/.test(items[0]) && /shave · 1 7\/8/.test(items[4]) && items.filter(t => /flood/.test(t)).length === 4 && items.filter(t => /shave/.test(t)).length === 3, JSON.stringify(items));
ok('the list is not squeezed: it has room for all seven without scrolling', await p.evaluate(() => { const u = document.getElementById('todo'); return u.scrollHeight <= u.clientHeight + 1; }));
await p.click('#roFold > summary'); await sleep(200);
ok('the bar closes it again', await p.evaluate(() => !document.getElementById('roFold').open) && !(await vis(p, '#stAvg')));

/* ---- a keyboard works too ---- */
await p.focus('#roFold > summary'); await p.keyboard.press('Enter'); await sleep(200);
ok('Enter on a focused bar opens it, and Enter again closes it', await p.evaluate(() => document.getElementById('roFold').open) && (await p.keyboard.press('Enter'), await sleep(200), await p.evaluate(() => !document.getElementById('roFold').open)));

/* ---- the Builder page has neither ---- */
await p.click('#iceTabs [data-page="build"]'); await sleep(700);
ok('the Measurement builder page shows neither fold', !(await vis(p, '#roFold > summary')) && !(await vis(p, '#needsFold > summary')));
await p.click('#iceTabs [data-page="rink"]'); await sleep(700);
ok('and the Rink view brings both back', await vis(p, '#roFold > summary') && await vis(p, '#needsFold > summary'));
await ctx.close();

/* ---- nothing to flag, and nothing logged ---- */
({ ctx, p } = await mk());
await iceIn(p, '/f/f2/s/s2/rink');
/* a device with nothing yet cannot honour the address on its very first load, so ask again once its sheets are there */
await p.goto(B + '/ice.html#/f/f2/s/s2/rink'); await p.reload(); await p.waitForSelector('#expTv'); await sleep(2200);
await p.waitForFunction(() => sheet().id === 's2', null, { timeout: 15000 });
await p.selectOption('#sessSel', 'zcalm'); await sleep(1200);
ok('a round with everything in range has no count on the bar', (await p.textContent('#needsCount')).trim() === '' && /^Needs attention$/.test((await p.textContent('#needsFold > summary')).trim()));
await p.click('#needsFold > summary'); await sleep(200);
ok('and says so when opened', /All logged points are in range/.test(await p.textContent('#todo')));
await ctx.close();
({ ctx, p } = await mk());
await iceIn(p, '/f/f2/s/s3/rink');
/* a device with nothing yet cannot honour the address on its very first load, so ask again once its sheets are there */
await p.goto(B + '/ice.html#/f/f2/s/s3/rink'); await p.reload(); await p.waitForSelector('#expTv'); await sleep(2200);
await p.waitForFunction(() => sheet().id === 's3', null, { timeout: 15000 });
await p.click('#needsFold > summary'); await sleep(200);
ok('a sheet with no readings has no count and says there are none yet', (await p.textContent('#needsCount')).trim() === '' && /No readings yet/.test(await p.textContent('#todo')));
await ctx.close();

ok('no errors', errs.length === 0, errs.slice(0, 3).join(' | '));
await k.done(b);
})();
