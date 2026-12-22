/* Fuzz test for ui/render.js (pure string rendering). Run: node shots/fuzz-render.js [iterations]
   Takes the mock states, randomly mutilates them (delete fields, nulls, wrong types, huge/NaN values, HTML strings)
   and asserts that every view/sheet renders without throwing, and never leaks "undefined"/"NaN"/"[object" or raw HTML. */
const path = require('path'), fs = require('fs'), vm = require('vm');
const UI = path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'ui');
const SE = require(path.join(UI, 'render.js'));
const CM = require(path.join(UI, 'chartmath.js'));
function mockState(scenario) {
  const win = { location: { search: scenario ? '?scenario=' + scenario : '' } };
  const ctx = { window: win, setTimeout() {}, setInterval() {}, clearInterval() {}, Date, JSON, Math, String, Number, Array, Object, parseFloat, decodeURIComponent };
  vm.runInNewContext(fs.readFileSync(path.join(UI, 'mock.js'), 'utf8'), ctx);
  return { state: JSON.parse(win.Android.getState()), device: JSON.parse(win.Android.deviceStatus()) };
}
// real mock replies for the new actions (stockInfo / getChart / search) used as fuzz bases
function mockReply(name, args, scenario) {
  const win = { location: { search: scenario ? '?scenario=' + scenario : '' } };
  let out = null;
  const ctx = { window: win, setTimeout(f) { f(); }, setInterval() {}, clearInterval() {}, Date, JSON, Math, String, Number, Array, Object, parseFloat, decodeURIComponent };
  vm.runInNewContext(fs.readFileSync(path.join(UI, 'mock.js'), 'utf8'), ctx);
  win.onActionResult = (n, j) => { if (n === name) out = JSON.parse(j); }; win.onStateChanged = () => {};
  win.Android.action(name, JSON.stringify(args));
  return out;
}
const STOCKS = ['TATAMOTORS', 'POLYCAB', 'ILLIQTEXTILE', 'NEWSYM', 'M&M', 'YESBANK', 'RELIANCE', 'NEWIPO', 'SMEKRAFT'].map(sym => ({
  sym, info: mockReply('stockInfo', { sym }), chart: mockReply('getChart', { sym, bars: 260 }), chart2: mockReply('getChart', { sym, bars: 500 })
}));
const NEWL = mockReply('newListings', { days: 365 }); const BROKEN_INFO = mockReply('stockInfo', { sym: 'RELIANCE' }, 'broken'); const BROKEN_NEW = mockReply('stockInfo', { sym: 'NEWIPO' }, 'broken');
const FAILED = mockReply('stockInfo', { sym: 'ZZTEST' });
const NIGHT = mockReply('intraday', {}); const NIGHT_NONE = mockReply('intraday', {}, 'empty');
const SEARCHES = [mockReply('search', { q: 'tata' }), mockReply('search', { q: 'zzqx' }), mockReply('search', { q: 'tata mot' }), mockReply('search', { q: 'kraft' })];
const LISTS = [SEARCHES[0].list, mockReply('search', { q: '' }, 'broken').list, { count: 3000, updatedAt: Date.now() - 5 * 864e5, source: 'saved', stale: true, newCount: 2 }, { count: 0, updatedAt: 0, source: 'bundled', stale: false, newCount: 0 }];
// markets terminal replies (every segment, plus the broken / empty scenarios)
const MK = ['overview', 'money', 'breadth', 'calendar', 'news'].map(seg => mockReply('markets', { seg })).concat([mockReply('markets', { seg: 'overview' }, 'broken'), mockReply('markets', { seg: 'news' }, 'empty')]);
let seed = Number(process.env.SEED || 12345);
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function pick(a) { return a[Math.floor(rnd() * a.length)]; }
const EVIL = '<img src=x onerror=alert(1)>"\'`&</script><script>alert(2)</script>';
const JUNK = () => pick([null, undefined, NaN, Infinity, -Infinity, 0, -1, 1e21, -1e21, 1e-9, 4.2e15, '', ' ', 'NaN', 'abc', '12.5', EVIL, 'x'.repeat(600),
  true, false, [], {}, [null], [EVIL, 3, {}], { a: 1 }, 'BULL', 'SELL', 'EXIT', 'OPEN', 'NEW', 'LIVE', Date.now(), Date.now() + 9e5, -Date.now(), () => 1]);
function mutate(v, depth) {
  if (rnd() < 0.10) return JUNK();
  if (Array.isArray(v)) {
    let a = v.map(x => mutate(x, depth + 1));
    if (rnd() < 0.15) a.splice(Math.floor(rnd() * (a.length + 1)), 0, JUNK());
    if (rnd() < 0.10) a = a.concat(a, a);
    return a;
  }
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v)) { if (rnd() < 0.08) continue; o[k] = mutate(v[k], depth + 1); }
    return o;
  }
  return v;
}
const N = Number(process.argv[2] || 4000);
const bases = ['', 'empty', 'paused', 'closed', 'broken'].map(mockState);
const TABS = ['today', 'setups', 'money', 'funds', 'trades', 'portfolio', 'alerts', undefined, 'zzz'];
const SHEETS = ['take', 'close', 'add', 'paste', 'remove', 'sold', 'clearfeed', 'track', 'resettrack', 'settings', 'chartfull', 'target', 'fno', 'opt', 'index', 'nope'];
let fails = 0, renders = 0;
function check(what, html, info) {
  renders++;
  let why = null;
  if (typeof html !== 'string') why = 'not a string';
  else if (/undefined|NaN|\[object|Infinity|function \(|=> 1/.test(html.split('x'.repeat(600)).join(''))) why = 'leaked ' + html.match(/undefined|NaN|\[object|Infinity|function \(|=> 1/)[0];
  else if (/<script|<img|onerror=alert\(1\)>/i.test(html)) why = 'unescaped HTML';
  if (why && fails++ < 5) { console.log('FAIL', what, why, JSON.stringify(info).slice(0, 300)); const i = html.search(/undefined|NaN|\[object|Infinity|<script|<img/); console.log('   …' + String(html).slice(Math.max(0, i - 160), i + 60)); }
}
function run(S, ui, tag) {
  try {
    check('header', SE.header(S, ui), tag); check('tabbar', SE.tabbar(S, ui), tag);
    for (const t of TABS) { if (ui && typeof ui === 'object') ui.tab = t; check('view:' + t, SE.view(S, ui), tag); }
    const ids = [].concat(S && S.signals, S && S.trades, S && S.holdings).map(x => x && (x.id || x.sym)).concat(['', null, EVIL]);
    for (const k of SHEETS) check('sheet:' + k, SE.sheet(k, S, ui, { id: pick(ids) }), tag);
    const dev = ui && ui.device; check('devlist', SE.deviceList(dev), tag);
    check('takeCalc', SE.takeCalc(pick((S && Array.isArray(S.signals) ? S.signals : []).concat([null])), JUNK(), JUNK()), tag);
    check('closeCalc', SE.closeCalc(pick((S && Array.isArray(S.trades) ? S.trades : []).concat([null])), JUNK()), tag);
    check('settingsCalc', SE.settingsCalc(JUNK(), JUNK()), tag);
    SE.actItems(S); SE.isBusy(S); SE.deviceIssues(dev);
    check('sheet:add-prefill', SE.sheet('add', S, ui, { sym: JUNK() }), tag);
    // stock page, search sheet and watchlist with (mutilated) stockInfo / getChart / search payloads
    const b = pick(STOCKS);
    const mk = () => {
      const mode = rnd();
      const st = mode < 0.12 ? { sym: pick(['ZZTEST', JUNK()]), info: null, err: pick([FAILED.error, JUNK(), 'No reply after 20 seconds.']), chart: null, chartErr: pick(['', 'x', JUNK()]), want: 130, inflight: 0 }
        : mode < 0.22 ? { sym: b.sym, name: pick([JUNK(), 'x'.repeat(300)]), info: null, err: '', chart: rnd() < 0.5 ? mutate(b.chart, 0) : null, want: pick([130, 260, 500, JUNK()]), inflight: pick([0, 130, JUNK()]) }
        : { sym: pick([b.sym, JUNK()]), name: pick(['x'.repeat(300), JUNK(), '']), info: mutate(rnd() < 0.15 ? pick([BROKEN_INFO, BROKEN_NEW]) : b.info, 0), chart: rnd() < 0.85 ? mutate(rnd() < 0.5 ? b.chart : b.chart2, 0) : pick([null, JUNK()]), chartErr: pick(['', JUNK()]),
          err: '', want: pick([130, 260, 500, JUNK()]), range: pick([130, 260, JUNK()]), inflight: pick([0, 0, 130, JUNK()]) };
      if (st.info && typeof st.info === 'object' && rnd() < 0.2) st.info.name = 'N'.repeat(300);
      return st;
    };
    const u2 = Object.assign({}, ui && typeof ui === 'object' ? ui : {}, {
      stock: rnd() < 0.05 ? JUNK() : mk(),
      search: rnd() < 0.1 ? JUNK() : { q: pick(['', 'a', 'tata', EVIL, 'x'.repeat(300), JUNK()]), sent: 'tata', shown: pick(['tata', JUNK()]), loading: pick([true, false, JUNK()]), err: pick(['', 'Search is not available', JUNK()]),
        results: pick([null, [], mutate(pick(SEARCHES).results, 0), JUNK(), [{ sym: 'M&M', name: 'N'.repeat(300), tracked: true }, null, { name: 'no sym' }]]),
        filter: pick(['all', 'new', 'watch', 'held', JUNK()]), newList: pick([null, [], NEWL.results, mutate(NEWL.results, 0), JUNK()]), newErr: pick(['', 'boom', JUNK()]) },
      listMeta: pick([null, pick(LISTS), mutate(pick(LISTS), 0), JUNK()]), pnl: pick([{}, { 0: true, 1: false, 2: true }, JUNK(), { x: 1 }]), vOpen: pick([{}, { why: 1, hist: 1 }, JUNK()]),
      recent: pick([[], [{ sym: 'ITC', name: 'ITC Ltd' }, null, { sym: EVIL, name: JUNK() }], JUNK(), mutate([{ sym: 'TCS', name: 'Tata' }], 0)]),
      emaOn: pick([{ 10: true, 20: false, 50: true, 100: true, 200: true }, JUNK(), {}, { 10: JUNK() }]), watchEdit: pick([true, false, JUNK()]) });
    check('sheet:stock', SE.sheet('stock', S, u2, { id: pick([b.sym, JUNK(), EVIL]) }), tag);
    ['head', 'price', 'act', 'chart', 'verdict', 'body', 'nope'].forEach(part => check('stockPart:' + part, SE.stockPart(part, S, u2, { id: b.sym }), tag));
    check('sheet:search', SE.sheet('search', S, u2, {}), tag);
    check('searchBody', SE.searchBody(S, u2), tag);
    u2.tab = 'setups'; check('view:setups+watch', SE.view(S, u2), tag);
    // v3: verdict card, target sheet, full-screen chart chrome, targets / ideas on every tab
    check('stockPart:verdict', SE.stockPart('verdict', S, u2, { id: b.sym }), tag);
    const cfu = Object.assign({}, u2, { cf: rnd() < 0.1 ? JUNK() : { sym: pick([b.sym, JUNK()]), res: rnd() < 0.8 ? mutate(rnd() < 0.5 ? b.chart : b.chart2, 0) : pick([null, JUNK()]), err: pick(['', 'boom', JUNK()]), loading: pick([true, false, JUNK()]), have500: pick([true, false, JUNK()]) },
      cfOpts: pick([{ levels: true, vol: true, rangeOn: '6M' }, { levels: false, vol: JUNK(), rangeOn: JUNK() }, JUNK(), {}]), confirmTarget: pick([{}, { [b.sym]: true }, JUNK()]),
      targetDraft: pick([undefined, { sym: b.sym, target: JUNK(), stop: JUNK(), note: JUNK() }, JUNK()]) });
    check('sheet:chartfull', SE.sheet('chartfull', S, cfu, { id: pick([b.sym, JUNK(), EVIL]) }), tag);
    check('sheet:target', SE.sheet('target', S, cfu, { id: pick([b.sym, JUNK(), EVIL]), sym: pick([b.sym, JUNK()]), target: JUNK(), stop: JUNK() }), tag);
    check('sheet:target-prefill', SE.sheet('target', S, cfu, { id: b.sym, target: pick([950, '950', JUNK()]), stop: pick([880, JUNK()]) }), tag);
    check('cfHead', SE.cfHead(S, cfu, pick([b.sym, JUNK()])), tag); check('cfMsg', SE.cfMsg(cfu), tag); check('cfToggles', SE.cfToggles(cfu), tag);
    check('cfRangeChips', SE.cfRangeChips(pick(['6M', JUNK()])), tag);
    const bi = CM.barInfo(pick([b.chart2, b.chart, JUNK(), mutate(b.chart2, 0)]), pick([0, 5, 499, -1, 1e9, JUNK()]), pick([[10, 20], JUNK(), [JUNK()], undefined]));
    check('cfReadout', SE.cfReadout(pick([bi, null, JUNK(), mutate(bi, 0)])), tag); check('croHtml', SE.croHtml(pick([bi, null, JUNK(), mutate(bi, 0)])), tag);
    check('targetCalc', SE.targetCalc(JUNK(), JUNK(), JUNK()), tag);
    SE.targetOf(S, JUNK()); SE.myTarget(S, mutate(b.info, 0), JUNK()); SE.scoreRing(JUNK(), JUNK());
    // chart maths on junk
    const lv = CM.buildLevels(mutate(b.info, 0), pick([null, JUNK(), { target: JUNK(), stop: JUNK() }]), pick([undefined, JUNK(), { levels: true }]));
    renders++; if (!Array.isArray(lv)) { fails++; console.log('FAIL buildLevels not array'); }
    CM.dodge(pick([[], JUNK(), [{ y: JUNK() }, { y: 5 }, { y: 5 }]]), JUNK(), JUNK(), JUNK());
    CM.priceRange(mutate(b.chart2, 0), JUNK(), JUNK(), JUNK(), JUNK()); CM.niceTicks(JUNK(), JUNK(), JUNK()); CM.pinchView(JUNK(), JUNK(), JUNK(), JUNK(), JUNK(), JUNK(), JUNK());
    CM.zoomAt(JUNK(), JUNK(), JUNK(), JUNK(), JUNK()); CM.panBy(JUNK(), JUNK(), JUNK(), JUNK());
    for (const t of ['today', 'setups', 'trades']) { u2.tab = t; check('view:' + t + '+v3', SE.view(S, u2), tag); }
    // markets terminal: every segment and part on mutilated replies
    const mu = Object.assign({}, u2, { tab: 'markets', mk: rnd() < 0.05 ? JUNK() : { seg: pick(['overview', 'money', 'breadth', 'calendar', 'news', JUNK()]), res: rnd() < 0.85 ? mutate(pick(MK), 0) : JUNK(),
      err: pick(['', 'boom', JUNK()]), loading: pick([true, false, JUNK()]), prev: pick([{}, { 'i:Nifty 50': 1, 'g:ES=F': 'x' }, JUNK()]), mv: pick(['gainers', 'losers', 'volume', JUNK()]), hl: pick(['highs', 'lows', JUNK()]), ev: pick(['all', 'results', 'actions', JUNK()]) } });
    check('view:markets', SE.view(S, mu), tag);
    ['status', 'india', 'global', 'pulse', 'heat', 'secagg', 'movers', 'breadth', 'hilo', 'fii', 'events', 'holidays', 'econ', 'headlines', 'news', 'nope'].forEach(p => check('mkPart:' + p, SE.mkPart(p, S, mu), tag));
  } catch (e) { if (fails++ < 5) console.log('THROW', tag, e.stack.split('\n').slice(0, 4).join('\n')); }
}
// unmutated states first, then junk roots, then random mutations
bases.forEach((b, i) => run(b.state, { tab: 'today', expanded: {}, pending: {}, device: b.device, now: Date.now() }, 'base' + i));
// unmutated new screens must render completely, with the real numbers in them
{
  const b = bases[0], t = STOCKS[0], u = { tab: 'setups', fullCards: true, stMore: true, showTargets: true, pending: {}, device: b.device, now: Date.now(), emaOn: { 10: true, 20: true, 50: true, 100: false, 200: true }, stock: { sym: t.sym, info: t.info, chart: t.chart, want: 260, range: 260 }, recent: [{ sym: 'ITC', name: 'ITC Ltd' }], search: { q: 'tata', sent: 'tata', shown: 'tata', results: SEARCHES[0].results } };
  const must = (what, html, re) => { renders++; if (!re.test(html)) { fails++; console.log('FAIL', what, 'missing', re); } };
  const html = SE.sheet('stock', b.state, u, { id: t.sym });
  must('stock page', html, /Tata Motors Ltd/); must('stock page', html, /10 \/ 20 EMA/); must('stock page', html, /Technical checklist/); must('stock page', html, /Setups it matches/); must('stock page', html, /aria-label="Price chart with volume"/);
  must('stock page', html, /Watchlist/); must('stock page', html, /In portfolio/);
  { const mo = { tab: 'markets', now: Date.now(), mk: { seg: 'overview', res: MK[0] } }, mh = SE.view(b.state, mo);
    [/GIFT Nifty/, /Dollar index/, /US 10Y/, /bp</, /class="mk-r mk-i/, /data-id="funds"/].forEach(re => must('markets indices', mh, re));
    renders++; if (/mk-grid|mk-heat/.test(mh)) { fails++; console.log('FAIL markets indices still shows boxed grid / heatmap'); }
    must('markets breadth', SE.view(b.state, Object.assign({}, mo, { mk: { seg: 'breadth', res: MK[2], hl: 'lows' } })), /HINDZINC/);
    must('markets breadth', SE.view(b.state, Object.assign({}, mo, { mk: { seg: 'breadth', res: MK[0] } })), /Above 200 DMA/);
    must('markets fii', SE.view(b.state, Object.assign({}, mo, { mk: { seg: 'breadth', res: MK[0] } })), /FII today/);
    must('markets calendar', SE.view(b.state, Object.assign({}, mo, { mk: { seg: 'calendar', res: MK[3] } })), /Non-Farm Employment Change/);
    must('markets movers', SE.view(b.state, Object.assign({}, mo, { mk: { seg: 'breadth', res: MK[0] } })), /KAYNES/); must('markets events', SE.view(b.state, Object.assign({}, mo, { mk: { seg: 'calendar', res: MK[0] } })), /Results/);
    must('markets news', SE.view(b.state, Object.assign({}, mo, { mk: { seg: 'news', res: MK[0] } })), /href="https:\/\/news.google.com/);
    must('markets heat', SE.view(b.state, Object.assign({}, mo, { mk: { seg: 'money', res: MK[0] } })), /mk-heat/);
    must('markets money', SE.view(b.state, Object.assign({}, mo, { mk: { seg: 'money', res: MK[1] } })), /Money flow/);
    must('markets funds segment', SE.view(b.state, Object.assign({}, mo, { mk: { seg: 'funds', res: MK[0] }, funds: { res: mockReply('funds', {}) } })), /Best for 5\+ years/);
    must('funds tab alias still renders', SE.view(b.state, Object.assign({}, mo, { tab: 'funds', funds: { res: mockReply('funds', {}) } })), /Best for 5\+ years/);
    renders++; if ((SE.tabbar(b.state, mo).match(/data-c="tab"/g) || []).length !== 6 || !/data-id="calls"/.test(SE.tabbar(b.state, mo)) || /Funds/.test(SE.tabbar(b.state, mo))) { fails++; console.log('FAIL tab bar must have 6 tabs incl. Calls, without Funds'); }
    const bad = SE.view(b.state, Object.assign({}, mo, { mk: { seg: 'news', res: MK[5] } })); renders++; if (/javascript:/.test(bad)) { fails++; console.log('FAIL markets news javascript: link'); } }
  const hb = SE.sheet('stock', b.state, u, { id: 'RELIANCE' }); const ri = mockReply('stockInfo', { sym: 'RELIANCE' });
  const u3 = Object.assign({}, u, { stock: { sym: 'RELIANCE', info: ri, chart: t.chart, want: 260, range: 260 } });
  const vb = SE.stockPart('verdict', b.state, u3, { id: 'RELIANCE' });
  must('verdict BUY', vb, /BUY/); must('verdict BUY', vb, /Set these as my target/); must('verdict hist', vb, /What happened before/);
  must('verdict AVOID', SE.stockPart('verdict', b.state, Object.assign({}, u, { stock: { sym: 'YESBANK', info: mockReply('stockInfo', { sym: 'YESBANK' }) } }), { id: 'YESBANK' }), /AVOID/);
  must('verdict WAIT', SE.stockPart('verdict', b.state, Object.assign({}, u, { stock: { sym: 'TATAMOTORS', info: mockReply('stockInfo', { sym: 'TATAMOTORS' }) } }), { id: 'TATAMOTORS' }), /WAIT/);
  { const ni = JSON.parse(JSON.stringify(ri)); delete ni.call; const nv = SE.stockPart('verdict', b.state, Object.assign({}, u, { stock: { sym: 'RELIANCE', info: ni } }), { id: 'RELIANCE' }); renders++; if (/BUY|WAIT|AVOID/.test(nv)) { fails++; console.log('FAIL verdict shown without call'); } }
  must('trades targets', SE.view(b.state, Object.assign({}, u, { tab: 'trades' })), /My targets/); must('trades targets hit', SE.view(b.state, Object.assign({}, u, { tab: 'trades' })), /TARGET HIT|STOP HIT|Target reached|Stop reached/);
  must('today ideas', SE.view(b.state, Object.assign({}, u, { tab: 'today' })), /Best setups now/); must('setups ideas', SE.view(b.state, Object.assign({}, u, { tab: 'setups', sf: { type: 'leaders' } })), /Best setups now/); (function () { var st = { ok: true, forLabel: 'Mon 30 Nov', stale: true, rules: [{ id: 'nr7', status: 'TESTED+' }], setups: [{ sym: 'OLDX', rule: 'nr7', kind: 'intraday', side: 'BUY', trigger: 100, stop: 98, target: 104, avgR: 0.2, ok: true }] };
      var hv = SE.view(b.state, Object.assign({}, u, { tab: 'calls', intraday: st })); renders++;
      if (/OLDX/.test(hv) || !/was for Mon 30 Nov/.test(hv)) { fails++; console.log('FAIL stale calls must be hidden with a note'); } })();
    must('setups night', SE.view(b.state, Object.assign({}, u, { tab: 'setups', sf: { type: 'darvas', fno: true, price: 'gt1k' }, intraday: { ok: true, forLabel: 'Mon 30 Nov', rules: [{ id: 'darvas', status: 'TESTED+', name: 'Darvas' }], setups: [{ sym: 'X', rule: 'darvas', kind: 'swing', side: 'BUY', trigger: 1500, fno: true, ok: true }, null, 'junk'] } })), /Darvas/);
  must('setups live scan', SE.view(b.state, Object.assign({}, u, { tab: 'setups' })), /Live scan[\s\S]*TATAMOTORS[\s\S]*52-week high breakout/);
  must('today live line', SE.view(b.state, Object.assign({}, u, { tab: 'today', fullCards: false, expanded: { 'more:today': 1 } })), /Live scan: 3,412 stocks · 9 breakouts · 4 in buy zone/);
  must('live scan reply rows', SE.liveScanView(b.state, Object.assign({}, u, { tab: 'setups', liveScan: mockReply('liveScan', {}) })), /data-c="stock" data-id="RELIANCE"[\s\S]*Target 1 hit/);
  must('live scan closed', SE.liveScanView({ liveScan: { mode: 'closed', total: 0 } }, { tab: 'setups' }), /Starts once the whole-market scan/);
  must('target sheet', SE.sheet('target', b.state, u3, { id: 'RELIANCE' }), /(Save|Update) target/);
  must('chartfull sheet', SE.sheet('chartfull', b.state, u3, { id: 'RELIANCE' }), /cf-canvas/);
  must('search', SE.sheet('search', b.state, u, {}), /TATAMOTORS/); must('watchlist', SE.view(b.state, u), /My watchlist/);
  { const ni = mockReply('stockInfo', { sym: 'MARUTI' }), pu = Object.assign({}, u, { fullCards: true, pnl: {}, vOpen: {}, stock: { sym: 'MARUTI', info: ni, chart: t.chart, want: 260, range: 260 } });
    const ph = SE.stockPart('panel', b.state, pu, { id: 'MARUTI' });
    must('panel', ph, /Analyst panel/); must('panel', ph, /managers/); must('panel', ph, /does not decide/); must('panel', ph, /BUY CANDIDATE/); must('panel', ph, /What would change the call/); must('panel', ph, /Replies to/);
    ni.panel.managers.forEach(m => must('panel mgr ' + m.id, ph, new RegExp('>' + m.name + '<')));
    const lv = SE.stockPart('verdict', b.state, pu, { id: 'MARUTI' }); must('verdict collapsed', lv, /data-c="vopen"/); renders++; if (/class="vrs"/.test(lv)) { fails++; console.log('FAIL why list not collapsed'); }
    const li = mockReply('stockInfo', { sym: 'NEWIPO' }), lu = Object.assign({}, u, { fullCards: true, stock: { sym: 'NEWIPO', info: li, chart: t.chart, want: 130 } });
    const lh = SE.sheet('stock', b.state, lu, { id: 'NEWIPO' });
    must('listing', lh, /sk-listing/); must('listing', lh, /NEW · listed/); must('listing', lh, /A rating becomes possible in/); must('listing', lh, /Base rate/); must('listing', lh, /NOT RATED/); must('listing chip', lh, /Since listing/);
    renders++; if (/EMA 200/.test((SE.stockPart('body', b.state, lu, {}).match(/<section[^>]*id="sk-ema"[\s\S]*?<\/section>/) || [''])[0])) { fails++; console.log('FAIL EMA rows shown for a new listing'); }
    const sb = SE.searchBody(b.state, Object.assign({}, u, { listMeta: mockReply('search', { q: '' }).list, search: { q: 'kraft', sent: 'kraft', shown: 'kraft', results: SEARCHES[3].results, filter: 'all' } }));
    must('search fresh', sb, /Stock list updated/); must('search NEW', sb, /class="nchip"/); must('search SME', sb, /class="sme"/); must('search filters', sb, /data-c="sfilter"/);
    must('search stale', SE.searchBody(b.state, Object.assign({}, u, { listMeta: LISTS[2], search: { q: '', filter: 'all' } })), /data-c="refresh-symbols"/);
    must('new filter', SE.searchBody(b.state, Object.assign({}, u, { listMeta: LISTS[0], search: { q: '', filter: 'new', newList: NEWL.results } })), /listed /);
  }
  { const nu = Object.assign({}, u, { tab: 'today', fullCards: false, intraday: NIGHT, ntMore: true }), nh = SE.view(b.state, nu);
    must('tomorrow card', nh, /class="card nt"/); must('tomorrow card', nh, /Tomorrow · (Mon|Tue|Wed|Thu|Fri) \d+ /); must('tomorrow rows', nh, /data-c="stock" data-id="WELSPUNLIV"/); must('tomorrow record', nh, /Leader on a dip/); must('tomorrow index levels moved to Setups', SE.view(b.state, Object.assign({}, nu, { tab: 'setups' })), /NIFTY<\/b> pivot/); renders++; if (/pivot/.test(nh)) { fails++; console.log('FAIL index levels must not show on Today'); }
    must('tomorrow detailed', SE.view(b.state, Object.assign({}, nu, { fullCards: true })), /class="card nt"/);
    renders++; if (/class="card nt"/.test(SE.view(b.state, Object.assign({}, nu, { intraday: NIGHT_NONE }))) || /class="card nt"/.test(SE.view(b.state, Object.assign({}, nu, { intraday: Object.assign({}, NIGHT, { stale: true }) })))) { fails++; console.log('FAIL tomorrow card shown without fresh data'); }
    for (let k = 0; k < 300; k++) check('intradayView', SE.intradayView(b.state, { intraday: mutate(NIGHT, 0), ntMore: pick([true, false, JUNK()]), expanded: pick([{}, { 'i:night': true }, JUNK()]) }), 'night' + k); }
  must('search-empty', SE.searchBody(b.state, Object.assign({}, u, { search: { q: 'zzqx', sent: 'zzqx', shown: 'zzqx', results: [] } })), /No NSE stock matches/);
  must('search-lookup', SE.searchBody(b.state, Object.assign({}, u, { search: { q: 'zzqx', sent: 'zzqx', shown: 'zzqx', results: [] } })), /Look up ZZQX anyway/);
}
[null, undefined, 0, '', 'x', [], [1], true, {}].forEach(j => { run(j, j, 'junkroot'); run(j, {}, 'junkroot2'); });
for (let i = 0; i < N; i++) {
  const b = pick(bases), S = mutate(b.state, 0);
  const exp = {}, pend = {};
  [].concat(S && S.signals, S && S.holdings, S && S.trades).forEach(x => { if (x && rnd() < 0.5) { exp['sig:' + x.id] = 1; exp['hold:' + x.sym] = 1; exp['act-hold:' + x.sym] = 1; pend['takeTrade:' + x.id] = 1; pend['removeHolding:' + x.sym] = 1; pend['closeTrade:' + x.id] = 1; } });
  if (rnd() < 0.3) { pend.scanNow = 1; pend.runBacktest = 1; pend.importHoldings = 1; pend.clearFeed = 1; }
  const ui = { tab: 'today', expanded: rnd() < 0.1 ? JUNK() : exp, pending: rnd() < 0.1 ? JUNK() : pend, device: rnd() < 0.5 ? mutate(b.device, 0) : JUNK(),
    intraday: rnd() < 0.7 ? mutate(rnd() < 0.9 ? NIGHT : NIGHT_NONE, 0) : JUNK(), ntMore: pick([true, false, JUNK()]), bannerDismissed: rnd() < 0.3, importResult: rnd() < 0.5 ? mutate({ ok: true, added: 3, skipped: ['Total,,', 'bad line', EVIL] }, 0) : JUNK(), now: rnd() < 0.9 ? Date.now() : JUNK() };
  run(S, ui, 'iter' + i + ' seed' + seed);
}
console.log((fails ? 'FAILED ' + fails : 'OK') + ' — ' + renders + ' renders over ' + (N + bases.length + 18) + ' states, 0 tolerated throws');
process.exit(fails ? 1 : 0);
