/* SwingEdge desktop mock — installed only when the real `Android` bridge is absent.
   Implements every bridge method over an in-memory state.
   URL params: ?scenario=empty|paused|closed|broken  ?busy=scan|backtest
   Stock page: stockInfo/getChart work for any symbol; ZZ* fails, SLOW answers after 6 s, FAILWATCH cannot be added to the watchlist or targeted.
   SPEC3: stockInfo.call + myTarget, state.ideas + state.targets, setTarget / clearTarget.
   Screenshots: ?call=buy|wait|avoid (force the verdict on every stockInfo)  ?sheet=chartfull&sym=X[&zoom=60][&pan=0][&cross=40][&range=2Y|All|3M][&levels=0]
                ?sheet=target&sym=X[&t1=950&stop=870]  ?sheet=stock&sym=X */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.Android) return;

  var qs = {};
  try {
    String(window.location.search || '').replace(/^\?/, '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      var k = i < 0 ? kv : kv.slice(0, i);
      qs[decodeURIComponent(k)] = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1));
    });
  } catch (e) { /* ignore */ }
  var scenario = qs.scenario || 'default';

  var MIN = 60000, HR = 3600000, DAY = 86400000;
  var T0 = Date.now();

  function defaultSettings() {
    return { capital: 100000, riskPct: 0.75, maxOpenTrades: 4, costPct: 0.25, notifyBuy: true, notifySell: true, notifyBrief: true };
  }

  function strategies(mode) {
    var list = [
      { id: 'pullback', label: 'Trend pullback', desc: 'Stock in an uptrend dips to its 20-day average and turns up on volume.',
        verdict: 'LIVE', testedAt: T0 - 2 * DAY - 3 * HR,
        stats: { n: 212, winPct: 58, avgPct: 0.62, pf: 1.48, maxDdPct: 9.4, oosN: 64, oosAvgPct: 0.41 },
        why: 'Positive after charges on both the older data and the most recent unseen year.' },
      { id: 'breakout', label: '20-day breakout', desc: 'Closes above the 20-day high with volume at least 1.5× average.',
        verdict: 'LIVE', testedAt: T0 - 2 * DAY - 3 * HR,
        stats: { n: 148, winPct: 49, avgPct: 0.81, pf: 1.36, maxDdPct: 12.1, oosN: 41, oosAvgPct: 0.33 },
        why: 'Wins less than half the time but winners are larger than losers. Passes after charges.' },
      { id: 'rsi2', label: 'Oversold bounce', desc: 'Short-term oversold reading inside a long-term uptrend.',
        verdict: 'PAUSED', testedAt: T0 - 2 * DAY - 3 * HR,
        stats: { n: 301, winPct: 61, avgPct: -0.08, pf: 0.96, maxDdPct: 17.8, oosN: 92, oosAvgPct: -0.21 },
        why: 'Lost money after charges on the most recent unseen year. No live buys until a re-test passes.' },
      { id: 'gapfill', label: 'Gap and hold', desc: 'Gap-up on results day that holds its opening range.',
        verdict: 'UNTESTED', testedAt: 0,
        stats: { n: 0, winPct: 0, avgPct: 0, pf: 0, maxDdPct: 0, oosN: 0, oosAvgPct: 0 },
        why: 'Not tested yet on this phone. Run a test to see if it qualifies.' }
    ];
    if (mode === 'paused') {
      list[0].verdict = 'PAUSED';
      list[0].stats = { n: 212, winPct: 51, avgPct: -0.12, pf: 0.93, maxDdPct: 14.2, oosN: 64, oosAvgPct: -0.35 };
      list[0].why = 'Average result after charges turned negative in the latest test. Paused until a re-test passes.';
      list[1].verdict = 'PAUSED';
      list[1].stats = { n: 148, winPct: 42, avgPct: 0.05, pf: 1.02, maxDdPct: 16.9, oosN: 41, oosAvgPct: -0.18 };
      list[1].why = 'Edge on the recent unseen year is below zero after charges. Paused.';
    }
    if (mode === 'empty') {
      list.forEach(function (s) {
        s.verdict = 'UNTESTED'; s.testedAt = 0;
        s.stats = { n: 0, winPct: 0, avgPct: 0, pf: 0, maxDdPct: 0, oosN: 0, oosAvgPct: 0 };
        s.why = 'Not tested yet on this phone. Run a test to see if it qualifies.';
      });
    }
    return list;
  }

  function signals() {
    return [
      { id: 'sg-1', sym: 'TATAPOWER', name: 'Tata Power Company Ltd', strategyId: 'pullback', strategyLabel: 'Trend pullback',
        createdAt: T0 - 9 * MIN, validTill: T0 + 36 * MIN, ltp: 436.2, entry: 435.0, entryMax: 438.5, sl: 421.9, t1: 448.1, t2: 461.2,
        qty: 57, investRs: 24795, riskRs: 809, rewardRs: 1431, holdDays: 6,
        edge: { n: 212, winPct: 58, avgPct: 0.62, pf: 1.48 },
        reasons: ['Above 50 and 200-day averages; pulled back 4.1% to the 20-day average', 'Today closed in the top third of its range on 1.4× volume', 'Stop sits below the swing low at ₹423'], status: 'NEW' },
      { id: 'sg-2', sym: 'CUMMINSIND', name: 'Cummins India Ltd', strategyId: 'breakout', strategyLabel: '20-day breakout',
        createdAt: T0 - 9 * MIN, validTill: T0 + 36 * MIN, ltp: 3862.4, entry: 3855.0, entryMax: 3884.0, sl: 3748.0, t1: 3962.0, t2: 4069.0,
        qty: 7, investRs: 26985, riskRs: 816, rewardRs: 1430, holdDays: 6,
        edge: { n: 148, winPct: 49, avgPct: 0.81, pf: 1.36 },
        reasons: ['Closed above the 20-day high of ₹3,848', 'Volume 1.9× the 20-day average', 'Nifty regime is BULL'], status: 'NEW' },
      { id: 'sg-3', sym: 'BEL', name: 'Bharat Electronics Ltd', strategyId: 'pullback', strategyLabel: 'Trend pullback',
        createdAt: T0 - 9 * MIN, validTill: T0 + 36 * MIN, ltp: 302.85, entry: 302.0, entryMax: 304.4, sl: 293.3, t1: 310.7, t2: 319.4,
        qty: 86, investRs: 25972, riskRs: 813, rewardRs: 1431, holdDays: 5,
        edge: { n: 212, winPct: 58, avgPct: 0.62, pf: 1.48 },
        reasons: ['Third higher low in a row above the 20-day average', 'Defence index up 1.2% today'], status: 'NEW' },
      { id: 'sg-0', sym: 'IRCTC', name: 'Indian Railway Catering & Tourism Corp', strategyId: 'breakout', strategyLabel: '20-day breakout',
        createdAt: T0 - DAY, validTill: T0 - DAY + HR, ltp: 812, entry: 810, entryMax: 816, sl: 788, t1: 832, t2: 854,
        qty: 34, investRs: 27540, riskRs: 817, rewardRs: 1427, holdDays: 6,
        edge: { n: 148, winPct: 49, avgPct: 0.81, pf: 1.36 }, reasons: ['Expired yesterday'], status: 'EXPIRED' }
    ];
  }

  function trades() {
    return [
      { id: 'tr-1', sym: 'POLYCAB', name: 'Polycab India Ltd', strategyLabel: 'Trend pullback', status: 'OPEN', openedAt: T0 - 5 * DAY,
        entry: 6420.0, qty: 4, sl: 6235.0, t1: 6605.0, t2: 6790.0, day: 6, maxDays: 6, ltp: 6198.5, pnlRs: -950, pnlPct: -3.7,
        action: 'EXIT', actionNote: 'Price is below the stop-loss of ₹6,235. Sell at market now.', t1Done: false, closedAt: 0, exitPrice: 0, result: '' },
      { id: 'tr-2', sym: 'HAL', name: 'Hindustan Aeronautics Ltd', strategyLabel: '20-day breakout', status: 'OPEN', openedAt: T0 - 2 * DAY,
        entry: 4512.0, qty: 6, sl: 4388.0, t1: 4636.0, t2: 4760.0, day: 3, maxDays: 6, ltp: 4648.3, pnlRs: 749, pnlPct: 2.77,
        action: 'BOOK_HALF', actionNote: 'Target 1 reached. Sell 3 shares and move the stop on the rest to ₹4,512.', t1Done: false, closedAt: 0, exitPrice: 0, result: '' },
      { id: 'tr-3', sym: 'COALINDIA', name: 'Coal India Ltd', strategyLabel: 'Trend pullback', status: 'OPEN', openedAt: T0 - 1 * DAY,
        entry: 478.4, qty: 52, sl: 464.0, t1: 492.8, t2: 507.2, day: 2, maxDays: 6, ltp: 484.15, pnlRs: 236, pnlPct: 0.95,
        action: 'HOLD', actionNote: 'On track. Stop-loss stays at ₹464.', t1Done: false, closedAt: 0, exitPrice: 0, result: '' },
      { id: 'tr-4', sym: 'MARICO', name: 'Marico Ltd', strategyLabel: 'Trend pullback', status: 'OPEN', openedAt: T0 - 8 * DAY,
        entry: 642.0, qty: 38, sl: 642.0, t1: 661.0, t2: 680.0, day: 6, maxDays: 6, ltp: 664.9, pnlRs: 870, pnlPct: 3.57,
        action: 'TIME_EXIT', actionNote: 'Day 6 of 6. Target 2 was not reached. Sell the remaining 19 shares before 15:20.', t1Done: true, closedAt: 0, exitPrice: 0, result: '' },
      { id: 'tr-9', sym: 'TITAN', name: 'Titan Company Ltd', strategyLabel: 'Trend pullback', status: 'CLOSED', openedAt: T0 - 12 * DAY,
        entry: 3410, qty: 7, sl: 3310, t1: 3510, t2: 3610, day: 5, maxDays: 6, ltp: 3588, pnlRs: 1186, pnlPct: 4.97,
        action: 'HOLD', actionNote: '', t1Done: true, closedAt: T0 - 7 * DAY, exitPrice: 3588, result: 'T2 nearly hit' }
    ];
  }

  function holdings() {
    return [
      { sym: 'YESBANK', name: 'Yes Bank Ltd', qty: 900, avg: 24.6, ltp: 19.82, valueRs: 17838, pnlRs: -4302, pnlPct: -19.43, dayChgPct: -2.1,
        verdict: 'SELL', strength: 22, headline: 'Below 200-day average and falling for 3 weeks', stop: 0, bookAt: 0,
        reasons: ['Closed below the 200-day average for 14 sessions', 'Each bounce has made a lower high', 'Money here could work harder elsewhere'], dataOk: true },
      { sym: 'ZEEL', name: 'Zee Entertainment Enterprises Ltd', qty: 120, avg: 268.0, ltp: 131.4, valueRs: 15768, pnlRs: -16392, pnlPct: -50.97, dayChgPct: -0.8,
        verdict: 'SELL', strength: 22, headline: 'Broke the ₹134 support on heavy volume', stop: 0, bookAt: 0,
        reasons: ['New 52-week low this week', 'Long-term trend is down'], dataOk: true },
      { sym: 'ITC', name: 'ITC Ltd', qty: 150, avg: 301.5, ltp: 468.9, valueRs: 70335, pnlRs: 25110, pnlPct: 55.52, dayChgPct: 0.35,
        verdict: 'TRIM', strength: 81, headline: 'Up 55% and stretched 11% above the 50-day average', stop: 441.0, bookAt: 482.0,
        reasons: ['Position is now 27% of the portfolio', 'Momentum is slowing: lower highs on RSI', 'Book a third near ₹482 and trail the rest'], dataOk: true },
      { sym: 'TATAMOTORS', name: 'Tata Motors Ltd', qty: 40, avg: 912.0, ltp: 934.6, valueRs: 37384, pnlRs: 904, pnlPct: 2.48, dayChgPct: -1.42,
        verdict: 'WATCH', strength: 48, headline: 'Sitting on the 50-day average — next 2 days decide', stop: 908.0, bookAt: 0,
        reasons: ['A close below ₹908 turns this into a SELL', 'Sector is weak this week'], dataOk: true },
      { sym: 'RELIANCE', name: 'Reliance Industries Ltd', qty: 20, avg: 2456.0, ltp: 2918.45, valueRs: 58369, pnlRs: 9249, pnlPct: 18.83, dayChgPct: 0.62,
        verdict: 'HOLD', strength: 70, headline: 'Uptrend intact above the 50-day average', stop: 2790.0, bookAt: 3080.0,
        reasons: ['Above 50 and 200-day averages', 'Higher highs and higher lows since August'], dataOk: true },
      { sym: 'HDFCBANK', name: 'HDFC Bank Ltd', qty: 30, avg: 1588.0, ltp: 1702.3, valueRs: 51069, pnlRs: 3429, pnlPct: 7.2, dayChgPct: 0.18,
        verdict: 'HOLD', strength: 70, headline: 'Steady; trend up, no stretch', stop: 1638.0, bookAt: 1790.0,
        reasons: ['Holding above the 20-day average', 'Relative strength vs Nifty improving'], dataOk: true },
      { sym: 'INFY', name: 'Infosys Ltd', qty: 25, avg: 1490.0, ltp: 1534.75, valueRs: 38369, pnlRs: 1119, pnlPct: 3.0, dayChgPct: -0.44,
        verdict: 'HOLD', strength: 70, headline: 'Range-bound, above long-term average', stop: 1472.0, bookAt: 1610.0,
        reasons: ['Trading between ₹1,480 and ₹1,600 for 5 weeks'], dataOk: true },
      { sym: 'SBIN', name: 'State Bank of India', qty: 60, avg: 742.0, ltp: 801.2, valueRs: 48072, pnlRs: 3552, pnlPct: 7.98, dayChgPct: 1.05,
        verdict: 'HOLD', strength: 70, headline: 'Fresh 20-day high today', stop: 768.0, bookAt: 846.0,
        reasons: ['Breakout with volume 1.3× average'], dataOk: true },
      { sym: 'NEWLISTCO', name: 'Newly Listed Company Ltd', qty: 15, avg: 720.0, ltp: 0, valueRs: 0, pnlRs: 0, pnlPct: 0, dayChgPct: 0,
        verdict: 'HOLD', strength: 70, headline: '', stop: 0, bookAt: 0, reasons: [], dataOk: false }
    ];
  }

  function portfolioOf(hs) {
    var inv = 0, val = 0, day = 0, sell = 0, trim = 0;
    hs.forEach(function (h) {
      if (!h || h.dataOk === false) return;
      inv += h.qty * h.avg; val += h.valueRs;
      day += h.valueRs * (h.dayChgPct / 100) / (1 + h.dayChgPct / 100);
      if (h.verdict === 'SELL') sell++;
      if (h.verdict === 'TRIM') trim++;
    });
    return { investedRs: Math.round(inv), valueRs: Math.round(val), pnlRs: Math.round(val - inv),
      pnlPct: inv ? Math.round((val - inv) / inv * 10000) / 100 : 0, dayPnlRs: Math.round(day), sellCount: sell, trimCount: trim };
  }

  function scorecard() {
    return { n: 9, winPct: 56, netRs: 3840, avgPct: 0.71, paperN: 23, paperWinPct: 52, paperAvgPct: 0.44,
      recent: [
        { sym: 'TITAN', closedAt: T0 - 7 * DAY, result: 'Closed near T2', pnlRs: 1186, pnlPct: 4.97, paper: false },
        { sym: 'LT', closedAt: T0 - 8 * DAY, result: 'Stop-loss hit', pnlRs: -782, pnlPct: -3.02, paper: false },
        { sym: 'BHARTIARTL', closedAt: T0 - 9 * DAY, result: 'T1 hit, rest at entry', pnlRs: 0, pnlPct: 1.45, paper: true },
        { sym: 'DIXON', closedAt: T0 - 11 * DAY, result: 'Time exit on day 6', pnlRs: 214, pnlPct: 0.82, paper: false },
        { sym: 'PFC', closedAt: T0 - 12 * DAY, result: 'Stop-loss hit', pnlRs: 0, pnlPct: -2.9, paper: true },
        { sym: 'SIEMENS', closedAt: T0 - 15 * DAY, result: 'T2 hit', pnlRs: 1522, pnlPct: 5.6, paper: false }
      ] };
  }

  function feed() {
    return [
      { ts: T0 - 9 * MIN, kind: 'buy', title: 'BUY TATAPOWER ₹435–438.50', body: 'SL ₹421.90 · T1 ₹448.10 · T2 ₹461.20 · 57 shares' },
      { ts: T0 - 9 * MIN, kind: 'buy', title: 'BUY CUMMINSIND ₹3,855–3,884', body: 'SL ₹3,748 · T1 ₹3,962 · T2 ₹4,069 · 7 shares' },
      { ts: T0 - 9 * MIN, kind: 'buy', title: 'BUY BEL ₹302–304.40', body: 'SL ₹293.30 · T1 ₹310.70 · T2 ₹319.40 · 86 shares' },
      { ts: T0 - 24 * MIN, kind: 'sell', title: 'EXIT POLYCAB now', body: 'Price ₹6,198.50 is below the stop-loss ₹6,235.' },
      { ts: T0 - 54 * MIN, kind: 'sell', title: 'HAL reached Target 1', body: 'Sell half (3 shares) and move the stop to ₹4,512.' },
      { ts: T0 - 3 * HR, kind: 'warn', title: 'YESBANK moved to SELL', body: 'Below the 200-day average for 14 sessions.' },
      { ts: T0 - 5 * HR, kind: 'brief', title: 'Morning brief', body: 'Regime BULL. 3 open trades, 2 portfolio SELL calls. Buy ideas come around 14:45.' },
      { ts: T0 - DAY - 1 * HR, kind: 'info', title: 'Scan finished', body: 'OK · 186/190 stocks. 4 symbols had no data.' },
      { ts: T0 - DAY - 2 * HR, kind: 'buy', title: 'BUY IRCTC ₹810–816', body: 'Expired without being taken.' },
      { ts: T0 - DAY - 6 * HR, kind: 'brief', title: 'Morning brief', body: 'Regime BULL. 2 open trades.' },
      { ts: T0 - 2 * DAY - 3 * HR, kind: 'info', title: 'Backtest finished', body: '2 strategies LIVE, 1 PAUSED, 1 UNTESTED.' },
      { ts: T0 - 2 * DAY - 4 * HR, kind: 'warn', title: 'Oversold bounce paused', body: 'Lost money after charges on the recent unseen year.' },
      { ts: T0 - 7 * DAY, kind: 'sell', title: 'TITAN closed +₹1,186', body: 'Closed near Target 2 at ₹3,588.' }
    ];
  }



  /* ---------- F&O paper (mock) ---------- */
  var FNO = { cash: 93420.5, pos: [{ id: 'PO1', sym: 'NIFTY', expiry: '23-Nov-2026', strike: 25450, side: 'CE', lots: 1, lot: 65, qty: 65, avg: 101, sl: 80, tgt: 140, bid: 112.4, last: 112.6, pnl: 741 }],
    orders: [{ id: 'O1', sym: 'NIFTY', strike: 25450, side: 'CE', buy: true, lots: 1, status: 'FILLED', type: 'MARKET', fillPx: 101, at: Date.now() - 3600000, pnl: 0 },
      { id: 'O2', sym: 'NIFTY', strike: 25300, side: 'PE', buy: true, lots: 1, status: 'OPEN', type: 'LIMIT', limit: 60, at: Date.now() - 600000 }] };
  function mockFno(name, a) {
    setTimeout(function () {
      var sym = String(a.sym || 'NIFTY'), spot = sym === 'BANKNIFTY' ? 56120.4 : 25455.3, step = sym === 'BANKNIFTY' ? 100 : 50, atm = Math.round(spot / step) * step, rows = [];
      for (var k = atm - 6 * step; k <= atm + 6 * step; k += step) { var d = (spot - k), ce = Math.max(1, d) + 80, pe = Math.max(1, -d) + 75; rows.push({ k: k, ce: { ltp: ce, bid: ce - 0.4, ask: ce + 0.3, iv: 12 }, pe: { ltp: pe, bid: pe - 0.3, ask: pe + 0.4, iv: 13 } }); }
      if (name === 'fnoReset') { FNO.cash = 100000; FNO.pos = []; FNO.orders = []; }
      var res = { ok: true };
      if (name === 'fnoOrder' && scenario !== 'broken') res = { ok: false, error: 'Mock: orders are simulated in the app only' };
      finish(name, scenario === 'broken' ? { ok: true, chain: { rows: [null, { k: 'x', ce: 'y' }], expiries: 'z', spot: 'NaN' }, account: null, positions: [{}, null], orders: 'x', live: 'yes' } :
        { ok: true, live: true, error: '', result: res, chain: { sym: sym, expiry: a.expiry || '23-Nov-2026', spot: spot, ts: '17-Nov-2026 13:05:12', atm: atm, lot: sym === 'BANKNIFTY' ? 30 : 65, expiries: ['23-Nov-2026', '01-Dec-2026', '08-Dec-2026'], rows: rows },
          account: { cash: FNO.cash, start: 100000, value: FNO.cash + 112.4 * 65, realized: 0, unrealized: 741, total: FNO.cash + 112.4 * 65 - 100000 }, positions: FNO.pos, orders: FNO.orders }, 0);
    }, 150);
  }
  /* ---------- mutual funds ---------- */
  var MFD = [['Flexi Cap Fund', ['Parag Parikh Flexi Cap Fund - Direct Plan - Growth', 'HDFC Flexi Cap Fund - Direct Plan - Growth', 'Kotak Flexicap Fund - Direct Plan - Growth']],
    ['Large Cap Fund', ['ICICI Prudential Bluechip Fund - Direct Plan - Growth', 'Nippon India Large Cap Fund - Direct Plan - Growth', 'Canara Robeco Bluechip Equity Fund - Direct Plan - Growth']],
    ['Mid Cap Fund', ['Motilal Oswal Midcap Fund - Direct Plan - Growth', 'HDFC Mid-Cap Opportunities Fund - Direct Plan - Growth', 'Kotak Emerging Equity Fund - Direct Plan - Growth']],
    ['Small Cap Fund', ['Nippon India Small Cap Fund - Direct Plan - Growth', 'Quant Small Cap Fund - Direct Plan - Growth', 'Bandhan Small Cap Fund - Direct Plan - Growth']]];
  function mfFund(sub, name, i, k) {
    var code = String(100000 + i * 10 + k);
    return { code: code, name: name, amc: name.split(' ')[0], cat: 'Equity', sub: sub, nav: 50 + i * 30 + k * 7, navDate: '2026-11-13', aum: 12000 - k * 3000 + i * 500,
      r1m: 1.2 - k * 0.3, r3m: 3.1 - k, r6m: 6.4 - k, r1y: 14.2 + i * 2 - k * 1.5, r3y: 18.6 + i * 2.4 - k, r5y: 21.3 + i * 2 - k * 1.2, r10y: k === 2 ? null : 16.5 + i, since: 17.1 + i,
      vol: 12 + i * 3, mdd: -(14 + i * 5 + k * 2), sharpe: 1.3 - k * 0.15, sortino: 1.9 - k * 0.2, rollMed: 15 + i, rollMin: 4 - i * 2, rollBeat: 88 - k * 9 - i * 3, age: 11 - k, score: 91 - k * 6 - i * 2, rank: k + 1, of: 20 + i * 5 };
  }
  function mfFunds() {
    if (scenario === 'broken') return { ok: true, ready: true, asof: 7, categories: [null, { sub: '<i>', best: [{ score: 'x', rollBeat: {} }, null] }], hot: 'x', fundStocks: [{}], notes: null };
    var cats = MFD.map(function (c, i) { return { sub: c[0], cat: 'Equity', n: 25 + i * 5, medR1y: 12 + i, medR3y: 16 + i * 2, best: c[1].map(function (n, k) { return mfFund(c[0], n, i, k); }) }; });
    var hot = []; cats.forEach(function (c) { hot = hot.concat(c.best); }); hot.sort(function (a, b) { return b.r1y - a.r1y; });
    return { ok: true, ready: true, asof: '2026-11-13', count: 1642, categories: cats, hot: hot.slice(0, 6), hasHoldings: true,
      fundStocks: [{ stock: 'HDFC Bank Ltd', funds: 412, avgPct: 6.8, added: 9 }, { stock: 'ICICI Bank Ltd', funds: 398, avgPct: 5.9, added: 12 }, { stock: 'Reliance Industries Ltd', funds: 371, avgPct: 4.7, added: 3 }],
      fundAdds: [{ stock: 'Eternal Ltd', funds: 188, avgPct: 2.1, added: 31 }, { stock: 'Bharat Electronics Ltd', funds: 201, avgPct: 2.4, added: 22 }],
      notes: ['Ranks compare a fund only with others in its own category.', 'Past returns alone are a weak guide.', 'Not investment advice.'] };
  }
  function mfInfo(code) {
    var f = null; MFD.forEach(function (c, i) { c[1].forEach(function (n, k) { var x = mfFund(c[0], n, i, k); if (x.code === code) f = x; }); });
    if (!f) return { ok: false, code: code, error: 'Fund not found' };
    f.ok = true; f.verdict = 'Strong long-term pick (#' + f.rank + ' of ' + f.of + ' in ' + f.sub + '). Beat its category in ' + f.rollBeat + '% of 3-year windows. Worst fall in 3 years: ' + f.mdd + '%.';
    f.holdings = [['HDFC Bank Ltd', 8.1], ['Bajaj Holdings & Investment Ltd', 6.9], ['ITC Ltd', 5.8], ['Coal India Ltd', 5.2], ['Power Grid Corporation of India Ltd', 4.9], ['ICICI Bank Ltd', 4.6], ['Maruti Suzuki India Ltd', 3.4]].map(function (x) { return { stock: x[0], pct: x[1] }; });
    f.holdAsof = '2026-10-31'; f.top10 = 52.4; f.peers = MFD[0][1].map(function (n, k) { return mfFund(MFD[0][0], n, 0, k); });
    return f;
  }
  /* ---------- money flow (REPORT7) ---------- */
  var MF_SECTORS = [['Automobile and Auto Components', 2.9, 1460, 49], ['Capital Goods', 2.1, 2210, 122], ['Forest Materials', 1.8, 64, 9], ['Healthcare', 0.9, 610, 68],
    ['Financial Services', 0.3, 520, 117], ['Power', -0.2, -95, 23], ['Information Technology', -1.1, -890, 40], ['Metals & Mining', -1.9, -760, 27], ['Realty', -2.6, -310, 20]];
  var MF_STOCKS = { 'Automobile and Auto Components': [['TATAMOTORS', 'Tata Motors Ltd', 'Passenger Cars & Utility Vehicles'], ['M&M', 'Mahindra & Mahindra Ltd', 'Passenger Cars & Utility Vehicles'], ['SANSERA', 'Sansera Engineering Ltd', 'Auto Components & Equipments'], ['UNOMINDA', 'UNO Minda Ltd', 'Auto Components & Equipments']],
    'Capital Goods': [['POLYCAB', 'Polycab India Ltd', 'Cables - Electricals'], ['BHEL', 'Bharat Heavy Electricals Ltd', 'Heavy Electrical Equipment'], ['CUMMINSIND', 'Cummins India Ltd', 'Compressors Pumps & Diesel Engines']],
    'Forest Materials': [['JKPAPER', 'JK Paper Ltd', 'Paper & Paper Products'], ['WSTCSTPAPR', 'West Coast Paper Mills Ltd', 'Paper & Paper Products'], ['CENTURYPLY', 'Century Plyboards (India) Ltd', 'Plywood Boards/ Laminates']],
    'Healthcare': [['ZYDUSLIFE', 'Zydus Lifesciences Ltd', 'Pharmaceuticals'], ['MEDANTA', 'Global Health Ltd', 'Hospital']],
    'Financial Services': [['MOTILALOFS', 'Motilal Oswal Financial Services Ltd', 'Stockbroking & Allied'], ['MCX', 'Multi Commodity Exchange of India Ltd', 'Exchange and Data Platform']],
    'Power': [['TATAPOWER', 'Tata Power Company Ltd', 'Integrated Power Utilities']], 'Information Technology': [['INFY', 'Infosys Ltd', 'Computers - Software & Consulting']],
    'Metals & Mining': [['HINDALCO', 'Hindalco Industries Ltd', 'Aluminium']], 'Realty': [['DLF', 'DLF Ltd', 'Residential Commercial Projects']] };
  function mfStock(sym, name, sec, ind, k, rank) {
    var b = { c: model(sym).info.ltp };
    var mi = Math.max(1, 99 - k * 7 - rank * 3), net = (40 - k * 9) * (1 + rank * 0.1);
    return { sym: sym, name: name, close: b ? b.c : 500, r1: 0.8 - k * 0.2, r5: 2.4 - k * 0.6, r20: 9.5 - k * 2.1, to20: 120 - k * 9, dlv20: 52 - k * 2, dlv1: 58 - k * 3,
      net5: Math.round(net * 2.5) / 10, net20: Math.round(net * 10) / 10, flowPct: 4.2 - k * 0.9, moneyIn: mi, sector: sec, industry: ind, sectorRank: rank + 1,
      score: k === 0 ? 93 - rank : k === 1 ? 88 : 62 - k, label: k <= 1 ? 'BUY' : k > 6 ? 'AVOID' : 'WAIT' };
  }
  function mfView() {
    var secs = MF_SECTORS.map(function (s, i) {
      var st = (MF_STOCKS[s[0]] || []);
      return { name: s[0], n: s[3], net5: Math.round(s[2] / 3), net20: s[2], to20: s[3] * 40, flowPct: s[1], breadth: Math.max(8, Math.min(92, 55 + s[1] * 12)), r20: s[1] * 1.7, rank: i + 1,
        top: st.slice(0, 3).map(function (x, k) { return { sym: x[0], name: x[1], moneyIn: 95 - k * 4 - i * 6 }; }) };
    });
    var all = [];
    MF_SECTORS.forEach(function (s, i) { (MF_STOCKS[s[0]] || []).forEach(function (x, k) { all.push(mfStock(x[0], x[1], s[0], x[2], k, i)); }); });
    var picks = all.filter(function (x) { return x.label === 'BUY' && x.sectorRank <= 5; });
    var inflow = all.filter(function (x) { return x.moneyIn >= 70; }).slice(0, 8);
    var big = all.slice().sort(function (a, b) { return b.net5 - a.net5; }).slice(0, 6);
    function hold(sym, name, d, now) { return { sym: sym, name: name, qdate: '2026-09-30', pqdate: '2026-06-30', filed: '2026-10-21', now: now, prev: now.map(function (v, i) { return Math.round((v - (d[i] || 0)) * 100) / 100; }), delta: d, has: [true, true, true, true, true], close: model(sym).info.ltp }; }
    var stakes = { quarter: '2026-09-30', companies: 2371, withInst: 2290,
      together: [hold('POLYCAB', 'Polycab India Ltd', [0.1, 1.4, 0.9, 0.3, -1.2], [63.1, 14.2, 9.8, 3.4, 6.1]), hold('JKPAPER', 'JK Paper Ltd', [0, 0.8, 1.1, 0, -1.6], [49.6, 8.7, 6.3, 1.2, 21.4])],
      promoters: [hold('SANSERA', 'Sansera Engineering Ltd', [1.85, -0.3, 0.4, 0, -1.9], [36.4, 21.8, 18.2, 2.1, 11.2]), hold('MOTILALOFS', 'Motilal Oswal Financial Services Ltd', [0.42, 0.2, -0.1, 0, -0.5], [68.9, 8.4, 5.1, 1.8, 9.9])],
      fii: [hold('POLYCAB', 'Polycab India Ltd', [0.1, 1.4, 0.9, 0.3, -1.2], [63.1, 14.2, 9.8, 3.4, 6.1]), hold('MCX', 'Multi Commodity Exchange of India Ltd', [0, 1.1, -0.6, 0.2, -0.7], [0, 22.4, 24.9, 8.1, 19.2])],
      mf: [hold('JKPAPER', 'JK Paper Ltd', [0, 0.8, 1.1, 0, -1.6], [49.6, 8.7, 6.3, 1.2, 21.4]), hold('ZYDUSLIFE', 'Zydus Lifesciences Ltd', [-0.1, 0.3, 0.7, 0.1, -0.9], [74.9, 8.6, 7.2, 2.6, 4.1])] };
    var deals = [{ date: '2026-11-13', kind: 'BLOCK', sym: 'MEESHO', name: 'Meesho Ltd', client: 'ADITYA BIRLA SUN LIFE MUTUAL FUND', side: 'BUY', qty: 4200000, price: 246.75, valueCr: 103.6 },
      { date: '2026-11-13', kind: 'BULK', sym: 'ALICON', name: 'Alicon Castalloy Ltd', client: 'MICROCURVES TRADING PRIVATE LIMITED', side: 'BUY', qty: 109747, price: 950.14, valueCr: 10.4 }];
    if (scenario === 'broken') return { ok: true, ready: true, asof: 'x', stocks: 'many', sectors: [null, { name: '<b>x</b>', flowPct: 'NaN', top: 'no' }], picks: [{}, null], inflow: 'x', stakes: { together: [{ delta: 'x', now: null }] }, deals: [null], evidence: null };
    return { ok: true, ready: true, asof: '2026-11-13', stocks: 2418, liquid: 1384, fetchedAt: Date.now(), sectors: secs, picks: picks, inflow: inflow, bigMoney: big,
      outflow: all.filter(function (x) { return x.moneyIn < 30; }), stakes: stakes, deals: deals,
      evidence: ['Tested 2020–2026: stocks in the sectors with the most money coming in did better than those in the sectors money was leaving, in both halves of the test. Among strong-setup (BUY-grade) stocks, those in the top money-flow sectors beat the others by about 1.2% (2020–23) and 0.7% (2023–26) over the next 60 trading days. A tilt, not a guarantee.',
        'Money flow of a single stock (delivery, turnover jumps, buying pressure) did not reliably predict its next 20–60 days in the test. Use it to confirm a setup, not as a reason to buy on its own.',
        'Stake changes come from the quarterly shareholding filings, so they are up to 3 months old by the time they are public.'] };
  }
  function mfSector(name) {
    var i = -1; MF_SECTORS.forEach(function (s, k) { if (s[0] === name) i = k; });
    if (i < 0) return { ok: false, error: 'No money-flow data for ' + name };
    var s = MF_SECTORS[i], st = (MF_STOCKS[name] || []).map(function (x, k) { return mfStock(x[0], x[1], name, x[2], k, i); });
    var inds = {}; st.forEach(function (x) { inds[x.industry] = (inds[x.industry] || 0) + x.net20; });
    return { ok: true, name: name, rank: i + 1, of: MF_SECTORS.length, flowPct: s[1], net5: Math.round(s[2] / 3), net20: s[2], breadth: 55 + s[1] * 12, r20: s[1] * 1.7,
      industries: Object.keys(inds).map(function (k) { return { name: k, n: 3, net20: Math.round(inds[k]), flowPct: s[1] * (0.6 + (k.length % 5) / 5) }; }), stocks: st };
  }
  /* ---------- stock model: one deterministic 500-bar series per symbol drives search, stockInfo, getChart, myWatch ---------- */
  var UNI = [
    ['RELIANCE', 'Reliance Industries Ltd', 2918.45, 1], ['TCS', 'Tata Consultancy Services Ltd', 4120.3, 1], ['HDFCBANK', 'HDFC Bank Ltd', 1702.3, 1],
    ['INFY', 'Infosys Ltd', 1534.75, 1], ['ICICIBANK', 'ICICI Bank Ltd', 1288.9, 1], ['HINDUNILVR', 'Hindustan Unilever Ltd', 2395.6, 1],
    ['ITC', 'ITC Ltd', 468.9, 1], ['SBIN', 'State Bank of India', 801.2, 1], ['BHARTIARTL', 'Bharti Airtel Ltd', 1712.4, 1],
    ['KOTAKBANK', 'Kotak Mahindra Bank Ltd', 1895.2, 1], ['LT', 'Larsen & Toubro Ltd', 3540.5, 1], ['AXISBANK', 'Axis Bank Ltd', 1104.0, 1],
    ['ASIANPAINT', 'Asian Paints Ltd', 2318.7, 1], ['MARUTI', 'Maruti Suzuki India Ltd', 12480.0, 1], ['SUNPHARMA', 'Sun Pharmaceutical Industries Ltd', 1764.2, 1],
    ['TITAN', 'Titan Company Ltd', 3588.0, 1], ['BAJFINANCE', 'Bajaj Finance Ltd', 7120.5, 1], ['WIPRO', 'Wipro Ltd', 512.3, 1],
    ['ULTRACEMCO', 'UltraTech Cement Ltd', 11240.0, 1], ['NESTLEIND', 'Nestle India Ltd', 2288.4, 1], ['ONGC', 'Oil & Natural Gas Corporation Ltd', 262.8, 1],
    ['NTPC', 'NTPC Ltd', 372.5, 1], ['POWERGRID', 'Power Grid Corporation of India Ltd', 318.2, 1], ['TATAMOTORS', 'Tata Motors Ltd', 934.6, 1],
    ['TATASTEEL', 'Tata Steel Ltd', 162.4, 1], ['TATAPOWER', 'Tata Power Company Ltd', 436.2, 1], ['TATACONSUM', 'Tata Consumer Products Ltd', 1108.9, 1],
    ['TATAELXSI', 'Tata Elxsi Ltd', 6240.0, 0], ['TATACOMM', 'Tata Communications Ltd', 1795.3, 0], ['M&M', 'Mahindra & Mahindra Ltd', 2986.0, 1],
    ['HCLTECH', 'HCL Technologies Ltd', 1648.5, 1], ['TECHM', 'Tech Mahindra Ltd', 1522.8, 1], ['ADANIENT', 'Adani Enterprises Ltd', 2410.7, 1],
    ['ADANIPORTS', 'Adani Ports and Special Economic Zone Ltd', 1356.2, 1], ['COALINDIA', 'Coal India Ltd', 484.15, 1], ['BEL', 'Bharat Electronics Ltd', 302.85, 1],
    ['HAL', 'Hindustan Aeronautics Ltd', 4648.3, 1], ['POLYCAB', 'Polycab India Ltd', 6198.5, 1], ['CUMMINSIND', 'Cummins India Ltd', 3862.4, 1],
    ['FEDERALBNK', 'Federal Bank Ltd', 212.4, 1], ['TVSMOTOR', 'TVS Motor Company Ltd', 3105.0, 1], ['IRCTC', 'Indian Railway Catering & Tourism Corp Ltd', 812.0, 1],
    ['ZEEL', 'Zee Entertainment Enterprises Ltd', 131.4, 1], ['YESBANK', 'Yes Bank Ltd', 19.82, 1], ['MARICO', 'Marico Ltd', 664.9, 1],
    ['DIXON', 'Dixon Technologies (India) Ltd', 14820.0, 1], ['PFC', 'Power Finance Corporation Ltd', 468.0, 1], ['SIEMENS', 'Siemens Ltd', 6985.0, 1],
    ['HDFCLIFE', 'HDFC Life Insurance Company Ltd', 712.4, 1], ['ILLIQTEXTILE', 'Illiq Textile Mills Ltd', 41.2, 0],
    ['NEWIPO', 'Nova Pack Industries Ltd', 214.6, 1], ['FRESHMART', 'FreshMart Retail Ltd', 388.0, 1], ['SMEKRAFT', 'Kraft Smart Solutions Ltd', 96.5, 0],
    ['URBANLEAF', 'Urban Leaf Foods Ltd', 152.3, 1], ['ORBITSME', 'Orbit Express Logistics Ltd', 71.8, 0]
  ];
  /* SPEC5: new listings have a short history (bars) and a board; ?listing=new makes every other symbol a 160-bar listing too */
  var NEWS = { NEWIPO: { bars: 160, board: 'EQ' }, FRESHMART: { bars: 230, board: 'EQ' }, SMEKRAFT: { bars: 60, board: 'SME' }, URBANLEAF: { bars: 120, board: 'EQ' }, ORBITSME: { bars: 200, board: 'SME' } };
  function barsFor(sym) { return NEWS[sym] ? NEWS[sym].bars : qs.listing === 'new' && !/^(ILLIQ)/.test(sym) ? 160 : 500; }
  var UBY = {}; UNI.forEach(function (u) { UBY[u[0]] = u; });
  var DAYCHG = {}; holdings().forEach(function (h) { DAYCHG[h.sym] = h.dayChgPct; });
  var NIFTY_RET = { d21: 1.6, d63: 4.3, d126: 7.9 };
  function hash(s) { var h = 7, i; for (i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 1000003; return h; }
  function mkRnd(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function r2(x) { return Math.round(x * 100) / 100; }
  function emaOf(c, k) {
    var out = [], a = 2 / (k + 1), i, s = 0, e = 0;
    for (i = 0; i < c.length; i++) {
      if (i < k - 1) { s += c[i]; out.push(0); continue; }
      if (i === k - 1) { s += c[i]; e = s / k; } else e = e + a * (c[i] - e);
      out.push(r2(e));
    }
    return out;
  }
  function lastOf(a) { return a[a.length - 1]; }
  function ago(n) { return n === 0 ? 'today' : n === 1 ? '1 day ago' : n + ' days ago'; }
  var models = {};
  function model(sym) {
    if (models[sym]) return models[sym];
    var u = UBY[sym], base = u ? u[2] : 60 + hash(sym) % 3400, n = 500, rnd = mkRnd(hash(sym) * 7 + 13), i;
    n = barsFor(sym);
    var drift = (rnd() - 0.4) * 0.0018, vol = 0.011 + rnd() * 0.011, p = 100, raw = [];
    for (i = 0; i < n; i++) { p *= 1 + drift + (rnd() + rnd() + rnd() - 1.5) * vol * 1.5; raw.push(p); }
    var k = base / raw[n - 1], c = [], o = [], h = [], l = [], v = [], d = [];
    for (i = 0; i < n; i++) c.push(r2(raw[i] * k));
    if (DAYCHG[sym] != null) c[n - 2] = r2(c[n - 1] / (1 + DAYCHG[sym] / 100));
    var turn = /^ILLIQ/.test(sym) ? 3 : 40 + rnd() * 300, v0 = turn * 1e7 / base;
    for (i = 0; i < n; i++) {
      var op = i ? r2(c[i - 1] * (1 + (rnd() - 0.5) * 0.008)) : c[0];
      o.push(op); h.push(r2(Math.max(op, c[i]) * (1 + rnd() * 0.01))); l.push(r2(Math.min(op, c[i]) * (1 - rnd() * 0.01)));
      v.push(Math.round(v0 * (0.5 + rnd() * 1.1) * (1 + Math.abs(c[i] / (i ? c[i - 1] : c[i]) - 1) * 18)));
    }
    // dates: n weekdays ending on the latest trading day (IST)
    var IST = 19800000, dt = new Date(Date.now() + IST), day;
    while (dt.getUTCDay() === 0 || dt.getUTCDay() === 6) dt = new Date(dt.getTime() - 86400000);
    for (i = n - 1; i >= 0; i--) {
      d[i] = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate(), 3, 45);
      dt = new Date(dt.getTime() - 86400000);
      while (dt.getUTCDay() === 0 || dt.getUTCDay() === 6) dt = new Date(dt.getTime() - 86400000);
    }
    var ld = new Date(d[n - 1] + IST), barDay = ld.getUTCFullYear() * 10000 + (ld.getUTCMonth() + 1) * 100 + ld.getUTCDate();
    var E = { 10: emaOf(c, 10), 20: emaOf(c, 20), 50: emaOf(c, 50), 100: emaOf(c, 100), 200: emaOf(c, 200) };
    var ltp = c[n - 1], prev = c[n - 2], e = {}, dist = {};
    [10, 20, 50, 100, 200].forEach(function (q) { e['e' + q] = lastOf(E[q]); dist['e' + q] = e['e' + q] > 0 ? r2((ltp / e['e' + q] - 1) * 100) : 0; });
    function crossOf(a, b, maxBack) {
      var cur = a[n - 1] >= b[n - 1] ? 'ABOVE' : 'BELOW', ds = -1, j;
      for (j = 0; j <= maxBack; j++) { var ix = n - 1 - j; if (ix < 1 || !(b[ix - 1] > 0)) break; if ((a[ix] >= b[ix]) !== (a[ix - 1] >= b[ix - 1])) { ds = j; break; } }
      return { state: cur, daysSince: ds };
    }
    var cr = crossOf(E[10], E[20], 60), gap = (e.e10 - e.e20) / e.e20 * 100, gap2 = (E[10][n - 3] - E[20][n - 3]) / E[20][n - 3] * 100;
    var conv = Math.abs(gap) < Math.abs(gap2);
    var gd = e.e200 > 0 ? crossOf(E[50], E[200], 480) : { state: 'NONE', daysSince: -1 };
    var stackLab = e.e10 > e.e20 && e.e20 > e.e50 && e.e50 > e.e100 && e.e100 > e.e200 ? 'BULLISH' : e.e10 < e.e20 && e.e20 < e.e50 && e.e50 < e.e100 && e.e100 < e.e200 ? 'BEARISH' : 'MIXED';
    // RSI (Wilder) and ATR
    function rsi(per) {
      var up = 0, dn = 0, j;
      for (j = 1; j <= per; j++) { var ch = c[j] - c[j - 1]; if (ch > 0) up += ch; else dn -= ch; }
      up /= per; dn /= per;
      for (j = per + 1; j < n; j++) { var cc = c[j] - c[j - 1]; up = (up * (per - 1) + Math.max(cc, 0)) / per; dn = (dn * (per - 1) + Math.max(-cc, 0)) / per; }
      return dn === 0 ? 100 : 100 - 100 / (1 + up / dn);
    }
    var atr = 0, j2; for (j2 = 1; j2 < n; j2++) { var tr = Math.max(h[j2] - l[j2], Math.abs(h[j2] - c[j2 - 1]), Math.abs(l[j2] - c[j2 - 1])); atr = j2 < 15 ? atr + tr / 14 : (atr * 13 + tr) / 14; }
    function ret(b) { return n > b ? r2((ltp / c[n - 1 - b] - 1) * 100) : 0; }
    var rets = { d5: ret(5), d21: ret(21), d63: ret(63), d126: ret(126), d250: ret(250) };
    var vsN = { d21: n > 21 ? r2(rets.d21 - NIFTY_RET.d21) : 0, d63: n > 63 ? r2(rets.d63 - NIFTY_RET.d63) : 0, d126: n > 126 ? r2(rets.d126 - NIFTY_RET.d126) : 0 };
    var hi52 = Math.max.apply(null, h.slice(-250)), lo52 = Math.min.apply(null, l.slice(-250)), hi20 = Math.max.apply(null, h.slice(-20)), lo20 = Math.min.apply(null, l.slice(-20));
    var avgV = Math.round(v.slice(-21, -1).reduce(function (a, b) { return a + b; }, 0) / 20), volu = v[n - 1];
    var turnCr = r2(volu * ltp / 1e7), liquid = turnCr >= 25;
    var resist = hi20; if (hi52 > ltp && hi52 / ltp - 1 <= 0.03) resist = hi52; else if (hi20 <= ltp && hi52 > ltp) resist = hi52;
    var trail = Math.max.apply(null, c.slice(-22)) - 3 * atr;
    var rsi14 = r2(rsi(14)), rsi2 = r2(rsi(2));
    var strength = Math.max(0, Math.min(100, Math.round(50 + (stackLab === 'BULLISH' ? 25 : stackLab === 'BEARISH' ? -25 : 0) + (ltp > e.e200 ? 10 : -10) + (ltp > e.e50 ? 8 : -8) + Math.max(-15, Math.min(15, rets.d63)))));
    var vlab = strength >= 65 ? 'HOLD' : strength >= 45 ? 'WATCH' : strength >= 30 ? 'TRIM' : 'SELL';
    var vhead = { HOLD: 'Uptrend intact: price is above the 50 and 200 EMA', WATCH: 'Trend is mixed; the next few closes matter', TRIM: 'Trend is fading: price is losing its longer averages', SELL: 'Trend has broken: price is below its key averages' }[vlab];
    var pctTxt = function (x) { return (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1) + '%'; };
    var rup = function (x) { return '₹' + Math.round(x).toLocaleString('en-IN'); };
    var checks = [
      { label: 'Above the 200 EMA', ok: ltp > e.e200, skip: !(e.e200 > 0), text: rup(ltp) + ' vs ' + rup(e.e200) + ' (' + pctTxt(dist.e200) + ')' },
      { label: 'Above the 50 EMA', ok: ltp > e.e50, text: rup(ltp) + ' vs ' + rup(e.e50) + ' (' + pctTxt(dist.e50) + ')' },
      { label: '10 EMA above the 20 EMA', ok: cr.state === 'ABOVE', text: 'Gap ' + pctTxt(gap) },
      { label: '50 EMA above the 200 EMA', skip: !(e.e200 > 0), ok: gd.state === 'ABOVE', text: rup(e.e50) + ' vs ' + rup(e.e200) },
      { label: 'Not overheated (RSI below 70)', ok: rsi14 < 70, text: 'RSI (14) is ' + Math.round(rsi14) },
      { label: 'Within 10% of the 52-week high', ok: ltp / hi52 - 1 > -0.1, text: pctTxt((ltp / hi52 - 1) * 100) + ' from ' + rup(hi52) },
      { label: 'Volume at or above its 20-day average', ok: volu >= avgV, text: (volu / avgV).toFixed(2) + '× the average' },
      { label: 'Liquid enough', ok: liquid, text: '₹' + turnCr.toFixed(1) + ' crore traded today (screen needs ₹25 crore+)' },
      { label: 'Positive 3-month return', ok: rets.d63 > 0, text: pctTxt(rets.d63) + ' over 63 trading days' }
    ];
    checks = checks.filter(function (x) { return !x.skip; });
    var xmatch = cr.state === 'ABOVE' && cr.daysSince === 0 && e.e10 > e.e50 && e.e10 > e.e100 && e.e10 > e.e200 && liquid;
    var xtxt = xmatch ? 'Crossed today with the 10 EMA above the 50, 100 and 200 EMA' :
      cr.state === 'BELOW' ? 'The 10 EMA is below the 20 EMA, so there is no upward cross' :
      cr.daysSince === 0 ? 'Crossed today but the 10 EMA is not above all the longer averages' :
      cr.daysSince > 0 ? 'Crossed ' + ago(cr.daysSince) + ' — the screen only lists crosses from the last 3 bars' : 'No cross in the last 60 bars';
    var setups = [{ id: 'EMA_CROSS', label: 'Fresh 10/20 EMA cross', match: xmatch && cr.daysSince <= 2, text: xtxt }];
    var hiPrev = Math.max.apply(null, h.slice(-21, -1));
    strategies('default').filter(function (s) { return s.verdict === 'LIVE'; }).forEach(function (s) {
      var m = false, t = 'Does not qualify today';
      if (s.id === 'pullback') { m = ltp > e.e200 && ltp > e.e50 && ltp <= e.e20 * 1.01; t = m ? 'Uptrend with price back at the 20 EMA' : ltp <= e.e200 ? 'Price is below the 200 EMA, so there is no uptrend' : 'Price is not pulled back to the 20 EMA (' + pctTxt(dist.e20) + ' from it)'; }
      if (s.id === 'breakout') { m = ltp > hiPrev && volu / avgV >= 1.5; t = m ? 'Closed above the 20-day high on strong volume' : ltp > hiPrev ? 'Above the 20-day high but volume is only ' + (volu / avgV).toFixed(1) + '× average' : 'Below the 20-day high of ' + rup(hiPrev); }
      setups.push({ id: s.id.toUpperCase(), label: s.label, match: m, text: t });
    });
    var nm = u ? u[1] : sym.charAt(0) + sym.slice(1).toLowerCase() + ' Ltd';
    var crossText = '10 EMA ' + (cr.state === 'ABOVE' ? 'above' : 'below') + ' 20 EMA' + (cr.daysSince >= 0 ? ' for ' + cr.daysSince + ' day' + (cr.daysSince === 1 ? '' : 's') : ' for over 60 days');
    var crossFull = cr.daysSince === 0 ? '10 EMA crossed ' + (cr.state === 'ABOVE' ? 'above' : 'below') + ' the 20 EMA today' :
      cr.daysSince > 0 ? '10 EMA crossed ' + (cr.state === 'ABOVE' ? 'above' : 'below') + ' the 20 EMA ' + ago(cr.daysSince) : '10 EMA has been ' + (cr.state === 'ABOVE' ? 'above' : 'below') + ' the 20 EMA for more than 60 days';
    var info = {
      ok: true, sym: sym, name: nm, tracked: !u || u[3] === 1, barDay: barDay, bars: n,
      ltp: ltp, prevClose: prev, dayChgPct: r2((ltp / prev - 1) * 100), open: o[n - 1], dayHigh: h[n - 1], dayLow: l[n - 1],
      volume: volu, avgVol20: avgV, volRatio: r2(volu / avgV), turnoverCr: turnCr, liquid: liquid,
      ema: e, emaDist: dist,
      stack: { label: stackLab, text: stackLab === 'BULLISH' ? '10 > 20 > 50 > 100 > 200: every average is stacked in order' : stackLab === 'BEARISH' ? '10 < 20 < 50 < 100 < 200: every average is stacked against the price' : 'The averages are not in a clean order, so the trend is mixed' },
      cross: { state: cr.state, daysSince: cr.daysSince, gapPct: r2(gap), converging: conv, text: crossFull + ' and the gap is ' + (conv ? 'narrowing' : 'widening') },
      golden: { state: gd.state, daysSince: gd.daysSince, text: '50 EMA ' + (gd.state === 'ABOVE' ? 'above' : 'below') + ' the 200 EMA' + (gd.daysSince >= 0 ? ' for ' + gd.daysSince + ' days' : ' for the whole 2-year history') },
      rsi14: rsi14, rsi2: rsi2, atr: r2(atr), atrPct: r2(atr / ltp * 100), ret: rets, vsNifty: vsN,
      high52: hi52, low52: lo52, fromHighPct: r2((ltp / hi52 - 1) * 100), fromLowPct: r2((ltp / lo52 - 1) * 100), high20: hi20, low20: lo20,
      levels: { support: lo20, resistance: resist, trailStop: r2(trail) },
      strength: strength, verdict: { label: vlab, headline: vhead }, checks: checks, setups: setups,
      summary: nm + ' last traded at ' + rup(ltp) + ', ' + pctTxt(dist.e200) + ' from its 200 EMA. ' + (stackLab === 'BULLISH' ? 'The averages are stacked in order, which is how a steady uptrend looks on the chart. ' : stackLab === 'BEARISH' ? 'The averages are stacked against the price, which is how a steady downtrend looks. ' : 'The averages are tangled, so there is no clean trend. ') +
        'RSI (14) is ' + Math.round(rsi14) + '. The picture would change on a close below the ' + rup(lo20) + ' support or above the ' + rup(resist) + ' resistance.' + (liquid ? '' : ' Trading is thin here, so prices can jump between trades.')
    };
    function dayOf(t) { var q = new Date(t + IST); return q.getUTCFullYear() * 10000 + (q.getUTCMonth() + 1) * 100 + q.getUTCDate(); }
    if (n < 253) {
      var hiI = 0, loI = 0, peak = c[0], mdd = 0, tv = 0;
      for (j2 = 0; j2 < n; j2++) {
        if (h[j2] > h[hiI]) hiI = j2; if (l[j2] < l[loI]) loI = j2;
        peak = Math.max(peak, c[j2]); mdd = Math.min(mdd, (c[j2] / peak - 1) * 100); tv += v[j2] * c[j2] / 1e7;
      }
      info.listing = { isNew: true, listedDay: dayOf(d[0]), daysListed: Math.round((Date.now() - d[0]) / 86400000), bars: n, listPrice: o[0], ltp: ltp, sinceListingPct: r2((ltp / o[0] - 1) * 100),
        highSince: h[hiI], highDay: dayOf(d[hiI]), lowSince: l[loI], lowDay: dayOf(d[loI]), rangePos: r2((ltp - l[loI]) / (h[hiI] - l[loI])), maxDdPct: r2(mdd), avgValueCr: r2(tv / n), barsToRated: 253 - n,
        baseRate: 'Stocks listed 2022–25 lagged the average liquid stock by about 4% per 60 trading days in their first year (183 stocks). Not a forecast for this one.' };
    } else info.listing = null;
    return (models[sym] = { c: c, o: o, h: h, l: l, v: v, d: d, E: E, info: info, crossText: crossText, strength: strength });
  }

  /* ---------- SPEC3: the buy verdict ("call"), ideas and targets ---------- */
  var FORCE = { RELIANCE: 'BUY', HDFCBANK: 'BUY', TCS: 'BUY', SBIN: 'BUY', LT: 'BUY', SUNPHARMA: 'BUY', TITAN: 'BUY', BHARTIARTL: 'BUY', ITC: 'BUY', MARUTI: 'BUY',
    TATAMOTORS: 'WAIT', INFY: 'WAIT', POLYCAB: 'WAIT', HAL: 'WAIT', DIXON: 'WAIT', YESBANK: 'AVOID', ZEEL: 'AVOID', ILLIQTEXTILE: 'AVOID' };
  var HIST = {
    BUY: { n: 33334, winPct: 51.3, avgPct: 4.41, medianPct: 0.69, worstPct: -30.2, horizonDays: 60, text: 'Since 2022, stocks scoring 85–100 returned +4.4% on average and +0.7% at the median over the next 60 trading days after charges (33,334 cases); 1 in 20 lost 30.2% or more. That is +1.51% more than the average liquid stock over the same days, a difference that is not statistically reliable (t = 1.5).' },
    WAIT: { n: 80160, winPct: 51.8, avgPct: 4.72, medianPct: 1.66, worstPct: -25.1, horizonDays: 60, text: 'Since 2022, stocks scoring 70–84 returned +4.7% on average and +1.7% at the median over the next 60 trading days after charges (80,160 cases); 1 in 20 lost 25.1% or more. That is +0.86% more than the average liquid stock over the same days, a difference that is not statistically reliable (t = 1.6).' },
    AVOID: { n: 164592, winPct: 49.7, avgPct: 1.99, medianPct: -0.11, worstPct: -23.8, horizonDays: 60, text: 'Since 2022, stocks scoring 0–39 returned +2.0% on average and -0.1% at the median over the next 60 trading days after charges (164,592 cases); 1 in 20 lost 23.8% or more. That is 1.5% behind the average liquid stock over the same days, a statistically reliable difference (t = -3.2).' }
  };
  var EVID = {
    BUY: 'Tested on NSE 2022–Jan 2025 with this exact plan, at realistic 0.5% costs: 937 trades, 50% won, +3.6% average, +0.1% median, 1 in 20 lost 28% or more, about 51 trading days held. A ₹1 lakh 4-stock account made a median 27% a year (6% to 56% depending on the start date, drawdown about 35%), against 10.3% for the Nifty and 19.8% for an equal-weight basket of liquid stocks. Random uptrend stocks with the same exits averaged +3.8% per trade, so the score itself showed no proven edge; and this plan was picked as the best of 11. Size small, follow the stop, and check the live record.',
    WAIT: 'WAIT is not a buy signal. Since 2022, stocks scoring 70–84 did +0.86% better than the average liquid stock over 60 trading days, which is not statistically reliable (t = 1.6).',
    AVOID: 'Score below 55 and price below the 200-day average: since 2022 such stocks lagged the average liquid stock by 1.6 points over the next 60 trading days (behind in 3 of 4 years; 2013–2025: 1.7 points, 11 of 13 years). Against the biggest stocks the lag was smaller (1.0 point). They still rose 1.7% on average, so this means likely to lag, not likely to fall.'
  };
  function ptsOf(score, h) {
    var labs = ['6-month momentum (risk-adjusted)', '6-month return', '12-month return', 'Near its 52-week high', 'Above its 52-week low'], out = [], i;
    for (i = 0; i < 5; i++) out.push({ label: labs[i], pts: Math.max(0, Math.min(20, Math.round((score / 5 + ((h >> i) % 7) - 3) * 10) / 10)), max: 20 });
    return out;
  }
  function pTxt(x) { return (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1) + '%'; }
  function callOf(sym, force) {
    var m = model(sym), i = m.info, ltp = i.ltp, e = i.ema, atr = i.atr, h = hash(sym), lab;
    if (i.listing) return { label: 'NA', proven: false, evidence: '', band: '', points: [], exitRule: '', score: 0, headline: 'Too new to rate: only ' + i.bars + ' trading days of history', reasons: [], entryLow: 0, entryHigh: 0, stop: 0, t1: 0, t2: 0, stopPct: 0, t1Pct: 0, t2Pct: 0, rr: 0, horizonDays: 60,
      qty: 0, investRs: 0, riskRs: 0, hist: { n: 0 }, waitFor: 'About ' + i.listing.barsToRated + ' more trading days of history; the score needs 253', caveat: 'New listings are not rated. The facts below are measured, not a forecast.' };
    if (force) lab = force.toUpperCase();
    else if (FORCE[sym]) lab = FORCE[sym];
    else if (!i.liquid || ltp < e.e200 || i.stack.label === 'BEARISH') lab = 'AVOID';
    else if (i.stack.label === 'BULLISH' && i.rsi14 < 72) lab = 'BUY';
    else lab = 'WAIT';
    var score = lab === 'BUY' ? Math.min(97, 85 + h % 12) : lab === 'WAIT' ? 55 + h % 30 : Math.max(8, Math.min(54, Math.round(i.strength * 0.4) + h % 15));
    var hz = 60, c = { label: lab, proven: lab === 'AVOID' || (lab === 'BUY' && qs.track === 'upgraded'), evidence: (lab === 'BUY' && qs.track === 'upgraded') ? 'Live since 12 Nov 2026: 163 closed BUY trades averaged +1.9% against +0.6% for random uptrend stocks (edge +1.3%, t = 2.4).' : (EVID[lab] || ''), band: '', points: [], exitRule: lab === 'AVOID' ? '' : 'Buy at the next open only inside the entry zone. Stop-loss 5 ATR below your buy price; otherwise hold 60 trading days, then sell. Targets are reference levels, not sell orders.', score: score, headline: '', reasons: [], entryLow: 0, entryHigh: 0, stop: 0, t1: 0, t2: 0, stopPct: 0, t1Pct: 0, t2Pct: 0, rr: 0, horizonDays: hz,
      qty: 0, investRs: 0, riskRs: 0, hist: JSON.parse(JSON.stringify(HIST[lab])), waitFor: '', caveat: 'Rule-based and tested on past data. Losses happen; the stop limits them, it does not remove them.' };
    c.hist.horizonDays = hz;
    var near = -i.fromHighPct;
    if (lab === 'BUY') {
      c.headline = near < 6 ? 'Strong leader near its high — qualifies as a buy setup' : 'Steady uptrend with room to run — qualifies as a buy setup';
      c.reasons = ['Above its 200 EMA by ' + Math.abs(i.emaDist.e200).toFixed(1) + '%: the long-term trend is up', 'The 10, 20, 50, 100 and 200 EMAs are stacked in order', 'Only ' + near.toFixed(1) + '% below its 52-week high: leaders tend to keep leading',
        i.vsNifty.d63 > 0 ? 'Beat the Nifty by ' + i.vsNifty.d63.toFixed(1) + ' points over 3 months' : 'Kept pace with the Nifty over 3 months', 'RSI (14) is ' + Math.round(i.rsi14) + ': strong but not stretched', 'Trades about ₹' + Math.round(i.turnoverCr) + ' crore a day: easy to enter and exit'];
    } else if (lab === 'WAIT') {
      c.headline = 'Decent stock, but not a good entry right now';
      c.reasons = [ltp > e.e200 ? 'Above its 200 EMA: the long-term trend has not broken' : 'Close to its 200 EMA: the trend is undecided', ltp > e.e20 * 1.04 ? 'Price is ' + (i.emaDist.e20).toFixed(1) + '% above its 20 EMA: stretched, so the risk to a stop is large' : 'Price is sitting on its 20 EMA, but the averages are not stacked in order',
        i.rsi14 >= 65 ? 'RSI (14) is ' + Math.round(i.rsi14) + ': short-term momentum is stretched' : 'RSI (14) is ' + Math.round(i.rsi14) + ': momentum is neutral', 'Lost points because 3-month strength is only ' + pTxt(i.ret.d63)];
      c.waitFor = 'a pullback toward ₹' + Math.round(e.e20) + ' (the 20 EMA), or a close above ₹' + Math.round(i.high20 * 1.01) + ' on above-average volume';
    } else {
      c.headline = 'Fails the trend and quality checks';
      c.reasons = [ltp < e.e200 ? 'Below its 200 EMA by ' + Math.abs(i.emaDist.e200).toFixed(1) + '%: the long-term trend is down' : 'The averages are tangled, so there is no clean trend', 'Down ' + Math.abs(i.ret.d63).toFixed(1) + '% over 3 months' + (i.ret.d63 > 0 ? ' despite a bounce' : ''), i.liquid ? 'RSI (14) is ' + Math.round(i.rsi14) + ': no sign of a base yet' : 'Trades only ₹' + i.turnoverCr.toFixed(1) + ' crore a day: too thin for a clean exit'];
    }
    if (lab !== 'AVOID') {
      var dist = Math.max(ltp * 0.04, Math.min(ltp * 0.09, atr * 2.4)), lo, hi;
      if (lab === 'BUY') { lo = ltp * 0.992; hi = ltp * 1.006; } else { lo = Math.min(ltp * 0.99, e.e20 * 0.995); hi = Math.min(ltp * 0.998, e.e20 * 1.01); }
      c.entryLow = r2(lo); c.entryHigh = r2(Math.max(hi, lo * 1.004));
      var m1 = 1.4 + (h % 6) * 0.14; c.stop = r2(ltp - dist); c.t1 = r2(ltp + dist * m1); c.t2 = r2(ltp + dist * (m1 + 1.3));
      c.stopPct = r2((c.stop / ltp - 1) * 100); c.t1Pct = r2((c.t1 / ltp - 1) * 100); c.t2Pct = r2((c.t2 / ltp - 1) * 100); c.rr = r2((c.t1 - ltp) / (ltp - c.stop));
      if (lab === 'BUY') {
        var st0 = (typeof state === 'object' && state && state.settings) || defaultSettings(), qty = Math.floor(st0.capital * st0.riskPct / 100 / (ltp - c.stop));
        qty = Math.max(0, Math.min(qty, Math.floor(st0.capital * 0.25 / ltp)));
        c.qty = qty; c.investRs = Math.round(qty * ltp); c.riskRs = Math.round(qty * (ltp - c.stop));
      }
    }
    c.band = c.score >= 85 ? '85-100' : c.score >= 70 ? '70-84' : c.score >= 55 ? '55-69' : c.score >= 40 ? '40-54' : '0-39';
    c.points = ptsOf(c.score, h);
    return c;
  }

  /* ---------- SPEC5: analyst panel ---------- */
  function strOf(x, a, b, c) { x = Math.abs(x); return x >= c ? 3 : x >= b ? 2 : x >= a ? 1 : 0; }
  function panelOf(sym, call) {
    var m = model(sym), i = m.info, e = i.ema, ltp = i.ltp, st = (typeof state === 'object' && state && state.settings) || defaultSettings(), L = i.listing, out = [];
    var pct = function (x) { return (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1) + '%'; }, rup = function (x) { return '₹' + Math.round(x).toLocaleString('en-IN'); };
    var add = function (id, name, stance, strength, evidence, text, short, metrics) { out.push({ id: id, name: name, stance: stance, strength: strength, evidence: evidence, text: text, short: short, answers: '', rebuttal: '', metrics: metrics }); };
    var NE = function (id, name, ev, why) { add(id, name, 'NEUTRAL', 0, ev, why, 'not enough history to judge', []); };
    var tr, mo, rk, lq, tm, mk;
    if (e.e200 > 0) {
      var d200 = i.emaDist.e200, up = ltp > e.e50 && e.e50 > e.e200;
      add('trend', 'Trend', up ? 'FOR' : ltp < e.e200 ? 'AGAINST' : 'NEUTRAL', up ? strOf(d200, 2, 6, 12) : ltp < e.e200 ? strOf(d200, 2, 6, 12) : 0, 'tested, weak',
        'Price ' + Math.abs(d200).toFixed(1) + '% ' + (d200 >= 0 ? 'above' : 'below') + ' the 200-day average; 50-day ' + (e.e50 > e.e200 ? 'above' : 'below') + ' 200-day', 'price is ' + pct(d200) + ' from the 200-day', [{ label: 'vs 200-day', value: pct(d200) }, { label: '50-day', value: rup(e.e50) }, { label: '200-day', value: rup(e.e200) }]);
    } else NE('trend', 'Trend', 'tested, weak', 'Needs 200 trading days of history; this stock has ' + i.bars);
    if (i.bars > 250) {
      var mom = (i.ret.d126 + i.ret.d250) / 2;
      add('momentum', 'Momentum', mom >= 12 ? 'FOR' : mom <= -4 ? 'AGAINST' : 'NEUTRAL', mom >= 12 ? strOf(mom, 12, 25, 45) : mom <= -4 ? strOf(mom, 4, 12, 25) : 0, '= the score', '6-month return ' + pct(i.ret.d126) + ', 12-month return ' + pct(i.ret.d250), '6- and 12-month returns are ' + pct(i.ret.d126) + ' and ' + pct(i.ret.d250), [{ label: '6-month', value: pct(i.ret.d126) }, { label: '12-month', value: pct(i.ret.d250) }]);
    } else NE('momentum', 'Momentum', '= the score', 'Needs 12 months of history to rank the 6-1 and 12-1 month returns');
    var stopPct = 5 * i.atrPct, atRisk = Math.round(st.capital * st.riskPct / 100);
    rk = i.atrPct < 1.5 ? 'FOR' : i.atrPct > 2.4 ? 'AGAINST' : 'NEUTRAL';
    add('risk', 'Risk', rk, rk === 'FOR' ? strOf(1.9 - i.atrPct, 0.1, 0.3, 0.6) : rk === 'AGAINST' ? strOf(i.atrPct - 2.4, 0.1, 0.5, 1.2) : 0, 'no edge (describes risk)',
      'Daily range is ' + i.atrPct.toFixed(1) + '% of price. The 5-ATR stop sits ' + stopPct.toFixed(1) + '% (' + rup(5 * i.atr) + ') below the buy price; about ' + rup(atRisk) + ' at risk on your size', 'a 5-ATR stop is ' + stopPct.toFixed(1) + '% away', [{ label: 'ATR %', value: i.atrPct.toFixed(1) + '%' }, { label: 'Stop distance', value: stopPct.toFixed(1) + '%' }, { label: 'At risk', value: rup(atRisk) }]);
    lq = i.turnoverCr >= 100 ? 'FOR' : i.turnoverCr < 25 ? 'AGAINST' : 'NEUTRAL';
    add('liquidity', 'Liquidity', lq, lq === 'FOR' ? (i.turnoverCr >= 300 ? 3 : i.turnoverCr >= 200 ? 2 : 1) : lq === 'AGAINST' ? (i.turnoverCr < 5 ? 3 : i.turnoverCr < 12 ? 2 : 1) : 0, 'for execution only',
      'Trades about ₹' + i.turnoverCr.toFixed(1) + ' crore a day (' + (lq === 'FOR' ? 'easy to enter and exit' : lq === 'AGAINST' ? 'thin: expect slippage on the way out' : 'enough for a small position') + ')', 'it trades only ₹' + i.turnoverCr.toFixed(0) + ' crore a day', [{ label: 'Turnover', value: '₹' + i.turnoverCr.toFixed(1) + ' cr/day' }]);
    if (e.e50 > 0 && i.atr > 0) {
      var ext = (ltp - e.e50) / i.atr;
      tm = ext >= 0 && ext <= 2 ? 'FOR' : ext > 3.5 ? 'AGAINST' : 'NEUTRAL';
      add('timing', 'Timing', tm, tm === 'FOR' ? (ext < 1 ? 3 : 2) : tm === 'AGAINST' ? strOf(ext - 3.5, 0.1, 1, 2) : 0, 'no edge', 'Price is ' + ext.toFixed(1) + ' ATRs ' + (ext >= 0 ? 'above' : 'below') + ' the 50-day average (' + (tm === 'FOR' ? 'not stretched' : tm === 'AGAINST' ? 'stretched' : 'in between') + '); RSI(2) is ' + Math.round(i.rsi2), 'price is ' + ext.toFixed(1) + ' ATRs above the 50-day', [{ label: 'vs 50-day', value: ext.toFixed(1) + ' ATR' }, { label: 'RSI (2)', value: String(Math.round(i.rsi2)) }]);
    } else NE('timing', 'Timing', 'no edge', 'Needs 50 trading days of history');
    add('market', 'Market', 'FOR', 1, 'no edge — weak markets were followed by rebounds', 'Nifty is above its 200-day average and 58% of rated stocks are above their 50-day', 'the market backdrop is supportive', [{ label: 'Nifty vs 200-day', value: '+4.1%' }, { label: 'Breadth', value: '58%' }]);
    if (L) add('newlisting', 'New listing', 'AGAINST', 1, 'base rate only', 'Listed ' + L.daysListed + ' days ago with ' + i.bars + ' trading days of data. ' + L.baseRate, 'new listings have lagged by about 4% per 60 days', [{ label: 'Bars', value: String(i.bars) }, { label: 'Since listing', value: pct(L.sinceListingPct) }]);
    // exchange: the strongest FOR and the strongest AGAINST answer each other
    var best = function (sd) { var b = null; out.forEach(function (x) { if (x.stance === sd && (!b || x.strength > b.strength)) b = x; }); return b; };
    var f = best('FOR'), a = best('AGAINST');
    if (f && a) {
      f.answers = a.id; f.rebuttal = 'Fair point that ' + a.short + '. It does not cancel that ' + f.short + ', and the tested score already weighs both.';
      a.answers = f.id; a.rebuttal = 'Agreed that ' + f.short + ', but ' + a.short + ', so the risk is not zero.';
    }
    var tally = { 'for': 0, against: 0, neutral: 0 };
    out.forEach(function (x) { tally[x.stance === 'FOR' ? 'for' : x.stance === 'AGAINST' ? 'against' : 'neutral']++; });
    var lab = call.label, rup2 = rup;
    var pros = out.filter(function (x) { return x.stance === 'FOR'; }).map(function (x) { return x.short.charAt(0).toUpperCase() + x.short.slice(1); }).slice(0, 4);
    var cons = out.filter(function (x) { return x.stance === 'AGAINST'; }).map(function (x) { return x.short.charAt(0).toUpperCase() + x.short.slice(1); }).slice(0, 4);
    var flipUp = '', flipDown = '';
    if (lab === 'BUY') { flipUp = 'Nothing to upgrade: the score is already in the 85–100 band.'; flipDown = 'The score falls below 85, or a close under the 50-day average (' + rup2(e.e50) + ') or the 200-day (' + rup2(e.e200) + ').'; }
    else if (lab === 'WAIT') { flipUp = 'The score reaches 85 with price above the 50-day average (' + rup2(e.e50) + ') and inside its entry zone.'; flipDown = 'The score falls below 55, or a close under the 200-day average (' + rup2(e.e200) + ').'; }
    else if (lab === 'AVOID') { flipUp = 'A close above the 200-day average (' + rup2(e.e200) + ') and a score back above 55.'; flipDown = ''; }
    else { flipUp = 'A rating becomes possible after about ' + (L ? L.barsToRated : 0) + ' more trading days of history.'; flipDown = ''; }
    return { tally: tally, managers: out.map(function (x) { delete x.short; return x; }),
      chair: { label: lab, proven: !!call.proven, text: lab === 'NA' ? 'This stock is too new to rate. The panel only lists the facts; the call stays NOT RATED until it has 253 trading days.' : 'The call comes from the tested score, not from the vote: ' + tally['for'] + ' for, ' + tally.against + ' against, ' + tally.neutral + ' neutral. The managers explain what sits behind it.',
        pros: pros, cons: cons, flipUp: flipUp, flipDown: flipDown }, asOfDay: i.barDay };
  }
  /* ---------- SPEC5: stock list meta, new listings ---------- */
  var listFresh = qs.list !== 'stale';
  function listedOf(sym) {
    if (NEWS[sym] || (qs.listing === 'new' && barsFor(sym) < 253)) return model(sym).info.listing.listedDay;
    return (2005 + hash(sym) % 18) * 10000 + (1 + hash(sym) % 12) * 100 + 1 + hash(sym) % 27; // an old date; not "new"
  }
  function listMeta() {
    var at = new Date(T0 + 19800000); at.setUTCHours(2, 42, 0, 0);           // 08:12 IST today
    var upd = at.getTime() > T0 ? at.getTime() - DAY : at.getTime();
    if (scenario === 'broken') return { count: 'lots', updatedAt: 'NaN', source: null, stale: 'yes', newCount: '<b>x</b>' };
    return listFresh ? { count: 3218, updatedAt: upd, source: 'nse', stale: false, newCount: Object.keys(NEWS).length } : { count: 3187, updatedAt: T0 - 4 * DAY - 3 * HR, source: 'saved', stale: true, newCount: 3 };
  }
  function newListingsList() {
    var arr = UNI.filter(function (u) { return model(u[0]).info.listing; }).map(function (u) {
      return { sym: u[0], name: u[1], listedDay: listedOf(u[0]), board: (NEWS[u[0]] || {}).board || 'EQ', tracked: u[3] === 1 };
    });
    arr.sort(function (a, b) { return b.listedDay - a.listedDay; });
    return arr.slice(0, 100);
  }
  function ideasList() {
    var out = [];
    UNI.forEach(function (u) {
      if (u[3] !== 1) return;
      var m = model(u[0]), c = callOf(u[0]);
      if (c.label !== 'BUY' || !m.info.liquid) return;
      out.push({ sym: u[0], name: u[1], ltp: m.info.ltp, dayChgPct: m.info.dayChgPct, score: c.score, label: 'BUY', headline: c.headline, entryLow: c.entryLow, entryHigh: c.entryHigh,
        stop: c.stop, t1: c.t1, t2: c.t2, rr: c.rr, horizonDays: c.horizonDays, spark: m.c.slice(-30), barDay: m.info.barDay });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out.slice(0, 15);
  }
  function targetRow(sym, target, stop, note, ref, setAt, status, hitAt) {
    var m = model(sym), i = m.info, ltp = i.ltp, prog = 0;
    if (target > 0 && ref > 0 && target !== ref) prog = Math.max(0, Math.min(100, (ltp - ref) / (target - ref) * 100));
    return { sym: sym, name: i.name, ltp: ltp, dayChgPct: i.dayChgPct, target: target, stop: stop, note: note || '', setAt: setAt, refPrice: ref, status: status, hitAt: hitAt || 0,
      toTargetPct: target > 0 ? r2((target / ltp - 1) * 100) : 0, toStopPct: stop > 0 ? r2((stop / ltp - 1) * 100) : 0, progressPct: r2(prog) };
  }
  function defaultTargets() {
    return [
      targetRow('SBIN', 790, 724, 'book half here', 748, T0 - 6 * DAY, 'HIT_TARGET', T0 - 2 * HR),
      targetRow('INFY', 1700, 1540, '', 1590, T0 - 9 * DAY, 'HIT_STOP', T0 - 27 * MIN),
      targetRow('RELIANCE', 3150, 2790, 'next resistance', 2870, T0 - 3 * DAY, 'ACTIVE', 0),
      targetRow('HAL', 4900, 4380, '', 4560, T0 - 2 * DAY, 'ACTIVE', 0),
      targetRow('ITC', 440, 0, 'buy more if it falls here', 470, T0 - 4 * DAY, 'ACTIVE', 0)
    ];
  }
  function validSym(sym) { return /^[A-Z0-9&\-]{1,20}$/.test(sym) && !/^ZZ/.test(sym); }
  function watchRow(sym) {
    var m = model(sym), i = m.info;
    return { sym: sym, name: i.name, ltp: i.ltp, dayChgPct: i.dayChgPct, spark: m.c.slice(-30), strength: m.strength, stack: i.stack.label, crossText: m.crossText, dataOk: true };
  }
  function defaultWatch() {
    var w = ['DIXON', 'SIEMENS', 'BHARTIARTL'].map(watchRow);
    w.push({ sym: 'NEWLISTCO', name: 'Newly Listed Company Ltd', ltp: 0, dayChgPct: 0, spark: [], strength: 0, stack: 'MIXED', crossText: '', dataOk: false });
    return w;
  }
  function normQ(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9& ]/g, ' ').replace(/\b(ltd|limited)\b/g, ' ').replace(/\s+/g, ' ').trim(); }
  function doSearch(q) {
    var nq = normQ(q), qq = nq.replace(/ /g, '');
    if (qq.length < 2) return [];
    var words = nq.split(' '), out = [];
    UNI.forEach(function (u, idx) {
      var s = u[0].toLowerCase(), nn = normQ(u[1]), nw = nn.split(' '), rank = 99;
      if (s === qq) rank = 0;
      else if (s.indexOf(qq) === 0) rank = 1;
      else if (words.every(function (w) { return nw.some(function (x) { return x.indexOf(w) === 0; }); })) rank = 2;
      else if (s.indexOf(qq) >= 0) rank = 3;
      else if (nn.indexOf(nq) >= 0) rank = 4;
      if (rank < 99) out.push({ r: rank, i: idx, u: u });
    });
    out.sort(function (a, b) { return a.r - b.r || a.i - b.i; });
    return out.slice(0, 25).map(function (x) {
      var ld = listedOf(x.u[0]), cut = new Date(T0 + 19800000 - 365 * DAY), cutDay = cut.getUTCFullYear() * 10000 + (cut.getUTCMonth() + 1) * 100 + cut.getUTCDate();
      return { sym: x.u[0], name: x.u[1], tracked: x.u[3] === 1, listedDay: ld, isNew: ld >= cutDay, board: (NEWS[x.u[0]] || {}).board || 'EQ' };
    });
  }

  function baseState() {
    var hs = holdings();
    return {
      now: T0, marketOpen: true, marketNote: 'Open · closes 15:30',
      lastScanAt: T0 - 9 * MIN, lastScanStatus: 'OK · 186/190 stocks', nextScanAt: T0 + 6 * MIN,
      busy: null, settings: defaultSettings(),
      regime: { label: 'BULL', niftyLtp: 24862.35, niftyChgPct: 0.42, note: 'Nifty above 50 & 200 DMA' },
      signals: signals(), trades: trades(), holdings: hs, portfolio: portfolioOf(hs),
      strategies: strategies('default'), scorecard: scorecard(), feed: feed()
    };
  }

  function G(n, open, win, avg, med, worst, sess) { return { n: n + open, open: open, closed: n, winPct: win, avgPct: avg, medianPct: med, worstPct: worst, avgSessions: sess }; }
  function emptyG() { return G(0, 0, 0, 0, 0, 0, 0); }
  function emptyTrack() {
    return { startedDay: 0, lastDay: 0, replayDone: false, busyReplay: false,
      live: { P1: { buy: emptyG(), control: emptyG() }, P2: { buy: emptyG(), control: emptyG() }, avoid: emptyG(), avoidCtrl: emptyG(), edgePct: 0, edgeT: 0, upgraded: false,
        needText: 'Needs 150 closed trades in each group (now 0 and 0) and an edge with t ≥ 2.' },
      replay: { P1: { buy: emptyG(), control: emptyG() }, P2: { buy: emptyG(), control: emptyG() }, avoid: emptyG(), avoidCtrl: emptyG(), edgePct: 0, edgeT: 0, fromDay: 0, toDay: 0 }, recent: [] };
  }
  function trackData() {
    var up = qs.track === 'upgraded', recent = [], syms = ['POLYCAB', 'TRENT', 'DIXON', 'BSE', 'CGPOWER', 'KPITTECH', 'HAL', 'PERSISTENT'], i;
    for (i = 0; i < 14; i++) {
      var closed = i > 4, grp = i % 5 === 4 ? 'AVOID' : (i % 2 ? 'CONTROL' : 'BUY');
      recent.push({ sym: syms[i % syms.length], group: grp, day: [20261112, 20261111, 20261110, 20261109, 20261106, 20261105, 20261104, 20261103, 20261102, 20261030, 20261029, 20261028, 20261027, 20261026][i], plan: i % 3 === 2 ? 'P2' : 'P1',
        status: i === 3 ? 'SKIPPED' : closed ? 'CLOSED' : 'OPEN', fill: 100 + i * 7, exit: closed ? 104 + i * 7 : 0, retPct: closed ? r2((i % 4 - 1.2) * 2.1) : 0, sessions: closed ? 12 + i : i });
    }
    var t = {
      startedDay: up ? 20260105 : 20261012, lastDay: 20261112, replayDone: true, busyReplay: false,
      live: up ? { P1: { buy: G(163, 9, 54.6, 1.9, 1.1, -7.8, 22.4), control: G(163, 9, 49.1, 0.6, 0.3, -9.1, 24.0) }, P2: { buy: G(120, 41, 56.7, 2.8, 1.9, -12.3, 60), control: G(120, 41, 50.8, 1.1, 0.6, -13.5, 60) },
          avoid: G(150, 30, 44.0, -0.4, -0.9, -15.2, 60), avoidCtrl: G(150, 30, 52.0, 1.0, 0.6, -12.0, 60), edgePct: 1.3, edgeT: 2.4, upgraded: true, needText: 'Upgrade rule met: 163 and 163 closed trades, edge +1.3% per trade, t = 2.4.' }
        : { P1: { buy: G(12, 21, 58.3, 1.4, 0.9, -5.2, 14.1), control: G(12, 21, 50.0, 0.5, 0.2, -6.4, 15.5) }, P2: { buy: G(0, 33, 0, 0, 0, 0, 0), control: G(0, 33, 0, 0, 0, 0, 0) },
          avoid: G(0, 30, 0, 0, 0, 0, 0), avoidCtrl: G(0, 30, 0, 0, 0, 0, 0), edgePct: 0.9, edgeT: 0.6, upgraded: false, needText: 'Needs 150 closed trades in each group (now 12 and 12) and an edge with t ≥ 2.' },
      replay: { P1: { buy: G(1184, 0, 52.3, 1.1, 0.7, -8.6, 21.2), control: G(1184, 0, 48.9, 0.5, 0.3, -9.4, 23.0) }, P2: { buy: G(1320, 0, 54.0, 2.1, 1.4, -13.1, 60), control: G(1320, 0, 51.2, 1.2, 0.8, -13.9, 60) },
        avoid: G(2310, 0, 47.1, 0.3, -0.2, -14.8, 60), avoidCtrl: G(2310, 0, 51.5, 1.1, 0.7, -12.9, 60), edgePct: 0.6, edgeT: 1.7, fromDay: 20250501, toDay: 20260815 },
      recent: recent };
    return t;
  }

  function build() {
    var s = baseState();
    s.watch = [{"sym": "POLYCAB", "name": "Polycab India", "ltp": 7421.5, "dayChgPct": 0.84, "ema10": 7310.18, "ema20": 7287.91, "ema50": 7050.42, "ema100": 6753.57, "ema200": 6234.06, "gapPct": 0.31, "daysSince": 0, "barDay": 20261111, "spark": [6793.67, 6831.83, 6881.61, 6954.13, 7047.55, 7023.8, 7049.12, 7034.39, 7113.22, 7064.86, 7013.98, 7045.74, 7137.69, 7131.28, 7199.21, 7258.65, 7341.03, 7304.14, 7394.78, 7488.31, 7564.42, 7669.29, 7598.78, 7540.88, 7630.58, 7723.86, 7834.68, 7790.09, 7868.05, 7966.51], "status": "CROSSED"}, {"sym": "CUMMINSIND", "name": "Cummins India", "ltp": 3980.1, "dayChgPct": 1.92, "ema10": 3920.4, "ema20": 3908.46, "ema50": 3781.09, "ema100": 3621.89, "ema200": 3343.28, "gapPct": 0.31, "daysSince": 0, "barDay": 20261111, "spark": [3639.8, 3687.02, 3737.32, 3724.68, 3720.53, 3745.94, 3713.11, 3681.23, 3723.49, 3706.23, 3727.53, 3701.36, 3702.01, 3698.98, 3670.37, 3683.35, 3726.91, 3747.97, 3776.0, 3778.39, 3791.95, 3787.94, 3823.6, 3876.73, 3931.37, 3902.19, 3946.06, 3956.24, 3922.06, 3908.4], "status": "CROSSED"}, {"sym": "FEDERALBNK", "name": "Federal Bank", "ltp": 212.4, "dayChgPct": -0.21, "ema10": 209.21, "ema20": 208.58, "ema50": 201.78, "ema100": 193.28, "ema200": 178.42, "gapPct": 0.31, "daysSince": 0, "barDay": 20261111, "spark": [195.44, 198.23, 199.73, 198.15, 198.96, 197.85, 196.22, 198.27, 201.11, 201.76, 202.97, 201.74, 200.29, 199.81, 198.28, 200.11, 199.02, 199.39, 197.78, 196.86, 196.64, 197.21, 196.76, 197.53, 198.55, 197.46, 198.27, 196.89, 198.15, 200.16], "status": "CROSSED"}, {"sym": "BEL", "name": "Bharat Electronics", "ltp": 412.3, "dayChgPct": 1.1, "ema10": 406.12, "ema20": 404.88, "ema50": 391.69, "ema100": 375.19, "ema200": 346.33, "gapPct": 0.31, "daysSince": 1, "barDay": 20261111, "spark": [378.39, 381.31, 378.29, 383.79, 381.26, 379.45, 377.69, 378.49, 375.61, 378.4, 378.06, 383.0, 384.12, 386.53, 385.62, 389.21, 389.31, 394.22, 393.7, 396.02, 394.42, 399.79, 402.83, 403.3, 408.73, 413.43, 410.0, 408.92, 406.58, 404.66], "status": "CROSSED"}, {"sym": "TVSMOTOR", "name": "TVS Motor Company", "ltp": 3105.0, "dayChgPct": 0.4, "ema10": 3058.43, "ema20": 3049.11, "ema50": 2949.75, "ema100": 2825.55, "ema200": 2608.2, "gapPct": 0.31, "daysSince": 2, "barDay": 20261111, "spark": [2862.71, 2847.25, 2879.3, 2855.93, 2895.02, 2913.89, 2953.09, 2941.98, 2956.18, 2954.82, 2980.74, 2985.24, 3014.99, 3046.99, 3083.29, 3097.81, 3108.35, 3142.0, 3159.08, 3187.24, 3231.81, 3278.73, 3275.25, 3293.51, 3302.84, 3292.95, 3292.89, 3314.85, 3342.59, 3363.38], "status": "CROSSED"}];
    s.watch.forEach(function (r) { // keep the EMA-cross rows consistent with the stock page
      var m = model(r.sym), f = m.info.ltp / r.ltp, key;
      ['ltp', 'ema10', 'ema20', 'ema50', 'ema100', 'ema200'].forEach(function (k2) { r[k2] = r2(r[k2] * f); });
      r.spark = r.spark.map(function (x) { return r2(x * f); }); r.dayChgPct = m.info.dayChgPct;
    });
    s.myWatch = defaultWatch(); s.track = trackData();
    s.ideas = ideasList(); s.targets = defaultTargets();
    s.liveScan = scenario === 'empty' ? { mode: 'closed', running: false, swept: 0, total: 0, events: 0, latest: [] } : liveScanMock(false);
    s.optOpen = [{ idx: 'NIFTY', side: 'CE', strike: 24850, entry: 118.6, limit: 119.8, stop: 83.0, target: 177.9, last: 121.0, lots: 1, spotStop: 24735, spotTgt: 25010, openedAt: Date.now() - 5 * 60000, lot: 65 }];
    s.optRecord = { trades: 12, wins: 5, netRs: 3925, proven: false };
    if (scenario === 'empty') { s.watch = []; s.myWatch = []; s.ideas = []; s.targets = []; s.track = emptyTrack(); }
    if (scenario === 'empty') {
      s.signals = []; s.trades = []; s.holdings = []; s.feed = [];
      s.portfolio = portfolioOf([]);
      s.strategies = strategies('empty');
      s.scorecard = { n: 0, winPct: 0, netRs: 0, avgPct: 0, paperN: 0, paperWinPct: 0, paperAvgPct: 0, recent: [] };
      s.lastScanAt = 0; s.lastScanStatus = 'Not scanned yet';
      s.regime = { label: 'NEUTRAL', niftyLtp: 0, niftyChgPct: 0, note: 'Waiting for first scan' };
    } else if (scenario === 'paused') {
      s.signals = [];
      s.strategies = strategies('paused');
      s.trades = s.trades.filter(function (t) { return t.status === 'CLOSED'; });
      s.holdings = s.holdings.filter(function (h) { return h.verdict === 'HOLD' || h.verdict === 'WATCH'; });
      s.portfolio = portfolioOf(s.holdings);
      s.regime = { label: 'BEAR', niftyLtp: 23104.8, niftyChgPct: -1.12, note: 'Nifty below 50 & 200 DMA' };
      s.feed = s.feed.filter(function (f) { return f.kind !== 'buy' && f.kind !== 'sell'; });
      s.feed.unshift({ ts: T0 - 2 * HR, kind: 'warn', title: 'All strategies paused', body: 'No new buy ideas until a re-test passes. Exit and portfolio calls continue.' });
    } else if (scenario === 'closed') {
      // next weekday 09:15 IST, so the note and the next-scan time agree with the real calendar
      var IST = 19800000, d0 = Math.floor((T0 + IST) / DAY), nextOpen = 0;
      for (var k = 0; k < 8 && !nextOpen; k++) {
        var cand = (d0 + k) * DAY + 9 * HR + 15 * MIN - IST, wd = new Date(cand + IST).getUTCDay();
        if (cand > T0 && wd !== 0 && wd !== 6) nextOpen = cand;
      }
      s.marketOpen = false;
      s.marketNote = 'Closed · opens ' + ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(nextOpen + IST).getUTCDay()] + ' 09:15';
      s.signals = s.signals.map(function (g) { g.status = g.status === 'NEW' ? 'EXPIRED' : g.status; return g; });
      s.trades = s.trades.filter(function (t) { return t.action === 'HOLD'; });
      s.holdings = s.holdings.filter(function (h) { return h.verdict === 'HOLD' || h.verdict === 'WATCH'; });
      s.portfolio = portfolioOf(s.holdings);
      s.lastScanAt = T0 - 17 * HR; s.nextScanAt = nextOpen;
      s.regime = { label: 'NEUTRAL', niftyLtp: 24512.1, niftyChgPct: -0.06, note: 'Nifty between 50 & 200 DMA' };
    } else if (scenario === 'broken') {
      var LONG = 'Extremely Long Company Name That Never Ends And Keeps Going Without Any Spaces'.replace(/ /g, '') + ' Industries & Holdings (India) Private Limited Formerly Known As Something Else Entirely';
      s = {
        now: T0, marketOpen: 'yes', marketNote: null,
        lastScanAt: 'NaN', lastScanStatus: 'ERR · timeout after 30000ms · <b>query1.finance.yahoo.com</b> unreachable, retried query2, still failing with a very long status line',
        nextScanAt: null, busy: { label: null, pct: 'abc' },
        regime: { label: 'SIDEWAYS', niftyLtp: 'NaN', niftyChgPct: null },
        signals: [
          { id: 'bx-1', sym: 'SUPERLONGSYMBOLNAME-EQ', name: LONG, strategyLabel: LONG, ltp: 123456789012.55, entry: 99999999.99, entryMax: null, sl: 'NaN', t1: 1e15, t2: 1e18,
            qty: 123456789, investRs: 9.87e15, riskRs: -5, rewardRs: 'lots', holdDays: null, edge: null, reasons: 'not-an-array', status: 'NEW' },
          { id: 'bx-2', status: 'NEW' },
          null,
          { id: 'bx-3', sym: '<img src=x onerror=alert(1)>', name: '<script>alert(1)</script>', status: 'NEW', ltp: 0, entry: 0, entryMax: 0, sl: 0, t1: 0, t2: 0, edge: { n: 'x', winPct: Infinity }, reasons: [null, 42, { a: 1 }, '<b>bold</b>'] }
        ],
        trades: [
          { id: 'bt-1', sym: 'SUPERLONGSYMBOLNAME-EQ', name: LONG, status: 'OPEN', entry: 100, qty: 1e9, sl: 100, t1: 100, t2: 100, day: 99, maxDays: 0, ltp: 100, pnlRs: -1.5e13, pnlPct: -99999.123, action: 'EXIT', actionNote: LONG + ' ' + LONG },
          { id: 'bt-2', status: 'OPEN', action: 'DANCE' },
          { status: 'OPEN', sym: null, entry: '12.5', ltp: '13', sl: '11', t1: '14', t2: '15', day: '2', maxDays: '6', action: 'BOOK_HALF' },
          'garbage', 42
        ],
        holdings: [
          { sym: 'SUPERLONGSYMBOLNAME-EQ', name: LONG, qty: 1e12, avg: 1e9, ltp: 1e9, valueRs: 1e21, pnlRs: -1e21, pnlPct: 1e9, dayChgPct: 'NaN', verdict: 'SELL', strength: 22, headline: LONG, stop: -1, bookAt: null, reasons: [LONG, LONG], dataOk: true },
          { sym: 'NOVERDICT', verdict: 'MAYBE', dataOk: 'false' },
          { verdict: 'TRIM', strength: 81 },
          null,
          { sym: 'NODATA', name: 'No data co', qty: 5, avg: 10, dataOk: false }
        ],
        portfolio: { investedRs: 'NaN', valueRs: null, pnlRs: 1e19, sellCount: 'two' },
        strategies: [
          { id: 's1', label: LONG, desc: null, verdict: 'LIVE', testedAt: 'yesterday', stats: null, why: LONG + '. ' + LONG },
          { id: 's2', verdict: 'WHO_KNOWS', stats: { n: 1e12, winPct: 250, avgPct: -1e6, pf: 'NaN', maxDdPct: null } },
          null
        ],
        scorecard: { n: null, winPct: 'NaN', netRs: -1e15, recent: [{ sym: null, closedAt: -5, pnlRs: 'x', paper: 'maybe' }, null, { sym: 'OK', closedAt: 8.7e15, result: LONG, pnlRs: 1e14, pnlPct: 1e6, paper: true }] },
        watch: [{"sym": "POLYCAB", "name": "Polycab India", "ltp": 7421.5, "dayChgPct": 0.84, "ema10": 7310.18, "ema20": 7287.91, "ema50": 7050.42, "ema100": 6753.57, "ema200": 6234.06, "gapPct": 0.31, "daysSince": 0, "barDay": 20261111, "spark": [6793.67, 6831.83, 6881.61, 6954.13, 7047.55, 7023.8, 7049.12, 7034.39, 7113.22, 7064.86, 7013.98, 7045.74, 7137.69, 7131.28, 7199.21, 7258.65, 7341.03, 7304.14, 7394.78, 7488.31, 7564.42, 7669.29, 7598.78, 7540.88, 7630.58, 7723.86, 7834.68, 7790.09, 7868.05, 7966.51], "status": "CROSSED"}, {"sym": "CUMMINSIND", "name": "Cummins India", "ltp": 3980.1, "dayChgPct": 1.92, "ema10": 3920.4, "ema20": 3908.46, "ema50": 3781.09, "ema100": 3621.89, "ema200": 3343.28, "gapPct": 0.31, "daysSince": 0, "barDay": 20261111, "spark": [3639.8, 3687.02, 3737.32, 3724.68, 3720.53, 3745.94, 3713.11, 3681.23, 3723.49, 3706.23, 3727.53, 3701.36, 3702.01, 3698.98, 3670.37, 3683.35, 3726.91, 3747.97, 3776.0, 3778.39, 3791.95, 3787.94, 3823.6, 3876.73, 3931.37, 3902.19, 3946.06, 3956.24, 3922.06, 3908.4], "status": "CROSSED"}, {"sym": "FEDERALBNK", "name": "Federal Bank", "ltp": 212.4, "dayChgPct": -0.21, "ema10": 209.21, "ema20": 208.58, "ema50": 201.78, "ema100": 193.28, "ema200": 178.42, "gapPct": 0.31, "daysSince": 0, "barDay": 20261111, "spark": [195.44, 198.23, 199.73, 198.15, 198.96, 197.85, 196.22, 198.27, 201.11, 201.76, 202.97, 201.74, 200.29, 199.81, 198.28, 200.11, 199.02, 199.39, 197.78, 196.86, 196.64, 197.21, 196.76, 197.53, 198.55, 197.46, 198.27, 196.89, 198.15, 200.16], "status": "CROSSED"}, {"sym": "BEL", "name": "Bharat Electronics", "ltp": 412.3, "dayChgPct": 1.1, "ema10": 406.12, "ema20": 404.88, "ema50": 391.69, "ema100": 375.19, "ema200": 346.33, "gapPct": 0.31, "daysSince": 1, "barDay": 20261111, "spark": [378.39, 381.31, 378.29, 383.79, 381.26, 379.45, 377.69, 378.49, 375.61, 378.4, 378.06, 383.0, 384.12, 386.53, 385.62, 389.21, 389.31, 394.22, 393.7, 396.02, 394.42, 399.79, 402.83, 403.3, 408.73, 413.43, 410.0, 408.92, 406.58, 404.66], "status": "CROSSED"}, {"sym": "TVSMOTOR", "name": "TVS Motor Company", "ltp": 3105.0, "dayChgPct": 0.4, "ema10": 3058.43, "ema20": 3049.11, "ema50": 2949.75, "ema100": 2825.55, "ema200": 2608.2, "gapPct": 0.31, "daysSince": 2, "barDay": 20261111, "spark": [2862.71, 2847.25, 2879.3, 2855.93, 2895.02, 2913.89, 2953.09, 2941.98, 2956.18, 2954.82, 2980.74, 2985.24, 3014.99, 3046.99, 3083.29, 3097.81, 3108.35, 3142.0, 3159.08, 3187.24, 3231.81, 3278.73, 3275.25, 3293.51, 3302.84, 3292.95, 3292.89, 3314.85, 3342.59, 3363.38], "status": "CROSSED"}],
        myWatch: [
          { sym: 'SUPERLONGSYMBOLNAME-EQ', name: LONG, ltp: 123456789012.55, dayChgPct: 'NaN', spark: [1, 'x', null, 5, 9, 2, 7], strength: 1e9, stack: 'WHATEVER', crossText: LONG + ' ' + LONG, dataOk: true },
          { sym: 'NODATA', name: null, dataOk: false },
          { sym: '<img src=x onerror=alert(1)>', name: '<b>x</b>', ltp: 'abc', spark: 'no', stack: null, crossText: null },
          null, 'junk', { name: 'no symbol' },
          { sym: 'OKCO', name: 'Fine Company Ltd', ltp: 250.5, dayChgPct: -1.2, spark: [250, 251, 249, 248, 247, 246, 245], strength: 50, stack: 'MIXED', crossText: '10 EMA below 20 EMA for 4 days', dataOk: true }
        ],
        optOpen: [{ idx: 'NIFTY', side: 'CE', strike: 24850, entry: 118.6, limit: 119.8, stop: 83.0, target: 177.9, last: 121.0, lots: 1, spotStop: 24735, spotTgt: 25010, openedAt: Date.now() - 5 * 60000, lot: 65 }],
      optRecord: { trades: 12, wins: 5, netRs: 3925, proven: false },
      ideas: [
          { sym: 'SUPERLONGSYMBOLNAME-EQ', name: LONG, ltp: 1e12, dayChgPct: 'NaN', score: 1e9, label: 'MAYBE', headline: LONG, entryLow: 'x', entryHigh: null, stop: -1, t1: 1e18, t2: 0, rr: 'lots', horizonDays: 'x', spark: [1, 'x', null], barDay: 5 },
          null, 'junk', { name: 'no symbol' }, { sym: '<img src=x onerror=alert(1)>', name: '<b>x</b>', score: 'NaN', label: null }, { sym: 'OKIDEA', name: 'Fine Co', ltp: 250.5, dayChgPct: 1.2, score: 77, label: 'BUY', entryLow: 248, entryHigh: 252, stop: 238, t1: 270, t2: 285, rr: 1.7, horizonDays: 60, spark: [250, 251, 249, 248, 247, 246, 245], headline: 'Fine' }
        ],
        targets: [
          { sym: 'SUPERLONGSYMBOLNAME-EQ', name: LONG, ltp: 1e12, dayChgPct: 'NaN', target: 1e15, stop: -3, note: LONG, setAt: 'x', refPrice: 0, status: 'HIT_TARGET', hitAt: 8.7e15, toTargetPct: 'NaN', toStopPct: null, progressPct: 1e9 },
          null, 'junk', { name: 'no symbol' }, { sym: '<img src=x onerror=alert(1)>', name: '<b>x</b>', target: 'abc', status: 'WHATEVER' },
          { sym: 'OKTGT', name: 'Fine Co', ltp: 250.5, dayChgPct: -1.2, target: 270, stop: 238, note: 'ok', setAt: T0 - DAY, refPrice: 250, status: 'ACTIVE', hitAt: 0, toTargetPct: 7.8, toStopPct: -5, progressPct: 3 },
          { sym: 'OKSTOP', name: 'Stopped Co', ltp: 90, dayChgPct: -3, target: 120, stop: 95, note: '', setAt: T0 - 2 * DAY, refPrice: 100, status: 'HIT_STOP', hitAt: T0 - HR, toTargetPct: 33, toStopPct: 5.5, progressPct: 0 }
        ],
        track: { startedDay: 'x', live: { P1: { buy: { closed: 'NaN', avgPct: null }, control: 'junk' }, avoid: [], edgePct: 'abc', needText: 1 }, replay: null, recent: [null, 'junk', { sym: '<b>x</b>', group: null, status: 7 }, { sym: 'OK', group: 'BUY', day: 99, plan: 'P1', status: 'CLOSED', retPct: 1e12 }] },
        feed: [
          { ts: T0 - MIN, kind: 'explode', title: LONG, body: LONG + ' ' + LONG },
          { ts: 'NaN', kind: null, title: null, body: null },
          null,
          { ts: -1, kind: 'buy', title: '<i>html</i> & stuff' },
          { ts: 9e18, kind: 'sell', title: 'Far future' }
        ]
      };
    }
    return s;
  }

  var state = build();
  var device = { notifications: false, batteryUnrestricted: false, exactAlarms: true };
  if (scenario === 'closed') device = { notifications: true, batteryUnrestricted: true, exactAlarms: true };

  function touch() { if (typeof state.now === 'number') state.now = Date.now(); }
  function push(kind, title, body) {
    if (!Array.isArray(state.feed)) state.feed = [];
    state.feed.unshift({ ts: Date.now(), kind: kind, title: title, body: body || '' });
    if (state.feed.length > 100) state.feed.length = 100;
  }
  function notify() { try { if (typeof window.onStateChanged === 'function') window.onStateChanged(); } catch (e) { /* ignore */ } }
  /* ---------- markets terminal (markets dept) ---------- */
  function mkMock(a) {
    var now = Date.now(), j = function (b, k) { return Math.round((b + (Math.random() - 0.5) * b * (k || 0.0006)) * 100) / 100; };
    var iso = function (d) { var t = new Date(now + 19800000 + d * 864e5); return t.toISOString().slice(0, 10); };
    var sp = function (b, up) { var o = []; for (var i = 0; i < 30; i++) o.push(Math.round((b * (1 + (up ? 1 : -1) * i * 0.0004 + Math.sin(i / 3) * 0.002)) * 100) / 100); return o; };
    var G = [['YM=F', 'Dow fut', 'US futures', '', 44210, 0.21], ['ES=F', 'S&P 500 fut', 'US futures', '', 6012.5, 0.38], ['NQ=F', 'Nasdaq fut', 'US futures', '', 21540.25, 0.62],
      ['^N225', 'Nikkei 225', 'Asia', '', 38720.4, -0.41], ['^HSI', 'Hang Seng', 'Asia', '', 19650.2, 1.12], ['^TNX', 'US 10Y', 'Rates & FX', 'yld', 4.312, -0.55],
      ['DX-Y.NYB', 'Dollar index', 'Rates & FX', '', 106.42, 0.08], ['INR=X', 'USD/INR', 'Rates & FX', 'inr', 84.452, 0.05], ['BZ=F', 'Brent', 'Commodities', 'usd', 73.18, -1.24],
      ['CL=F', 'WTI crude', 'Commodities', 'usd', 69.42, -1.31], ['GC=F', 'Gold', 'Commodities', 'usd', 2648.3, 0.44], ['SI=F', 'Silver', 'Commodities', 'usd', 30.91, 0.87], ['BTC-USD', 'Bitcoin', 'Crypto', 'usd', 96250, 2.35]];
    var mv = function (s, n, ltp, pct, vx, mc) { return { sym: s, name: n, ltp: ltp, pct: pct, volX: vx, valCr: 40, mcapCr: mc }; };
    var res = { ok: true, seg: a.seg || 'overview', at: now, marketOpen: true, loading: false,
      india: [['Nifty 50', 25387.4, 0.38], ['Bank Nifty', 54110.2, -0.13], ['Fin Nifty', 25120, 0.15], ['Midcap Nifty', 13150, 0.42], ['Midcap 100', 58420.6, 0.71], ['Smallcap 100', 19105.3, 0.95], ['India VIX', 12.4, -1.6]]
        .map(function (x) { var l = j(x[1]); return { name: x[0], last: l, chg: Math.round(l * x[2]) / 100, pct: x[2], src: 'live' }; }),
      gift: { name: 'GIFT Nifty', last: j(25440.5), chg: 52, pct: 0.2 },
      global: G.map(function (g) { var l = j(g[4]); return { sym: g[0], name: g[1], grp: g[2], unit: g[3], last: l, chg: Math.round(l * g[5]) / 100, pct: g[5], ts: now - 60000, spark: sp(g[4], g[5] > 0) }; }),
      sectors: [['IT', 1.42, 8, 2], ['Pharma', 0.95, 14, 6], ['Auto', 0.61, 9, 6], ['Realty', 0.55, 7, 3], ['FMCG', 0.21, 8, 7], ['Financials', 0.05, 11, 9], ['Energy', -0.12, 18, 22], ['Bank', -0.13, 5, 7], ['PSU Bank', -0.84, 3, 9], ['Media', -1.12, 3, 7], ['Metal', -1.65, 2, 13], ['Oil & Gas', -0.31, 6, 9]]
        .map(function (x) { return { name: x[0], pct: x[1], adv: x[2], dec: x[3] }; }),
      sectorAgg: [['Information Technology', 1.21, 88, 31, 125], ['Healthcare', 0.84, 102, 61, 170], ['Automobile and Auto Components', 0.52, 70, 52, 128], ['Fast Moving Consumer Goods', 0.18, 61, 58, 125], ['Financial Services', 0.02, 180, 171, 360], ['Capital Goods', -0.22, 120, 131, 260], ['Metals & Mining', -1.4, 22, 71, 96]]
        .map(function (x) { return { name: x[0], pct: x[1], adv: x[2], dec: x[3], n: x[4] }; }),
      breadth: { adv: 1684, dec: 1102, unch: 88, total: 2874, adRatio: 1.53, above50: 58.4, n50: 2702, above200: 49.1, n200: 2511, hi52: 74, lo52: 21 },
      movers: { gainers: [mv('KAYNES', 'Kaynes Technology India Ltd', 6120.5, 9.84, 4.2, 39000), mv('BSE', 'BSE Ltd', 5480, 7.12, 3.1, 74000), mv('PERSISTENT', 'Persistent Systems Ltd', 6190, 5.4, 2.2, 96000), mv('SUZLON', 'Suzlon Energy Ltd', 61.2, 4.9, 1.8, 83000), mv('DIXON', 'Dixon Technologies (India) Ltd', 16200, 4.4, 1.6, 97000)],
        losers: [mv('VEDL', 'Vedanta Ltd', 448.3, -4.9, 2.1, 175000), mv('HINDZINC', 'Hindustan Zinc Ltd', 470.1, -4.2, 1.7, 198000), mv('NMDC', 'NMDC Ltd', 228.4, -3.6, 1.4, 67000), mv('SAIL', 'Steel Authority of India Ltd', 118.2, -3.1, 1.2, 49000), mv('IDEA', 'Vodafone Idea Ltd', 7.9, -2.9, 0.9, 55000)],
        volume: [mv('KAYNES', 'Kaynes Technology India Ltd', 6120.5, 9.84, 4.2, 39000), mv('VEDL', 'Vedanta Ltd', 448.3, -4.9, 3.6, 175000), mv('BSE', 'BSE Ltd', 5480, 7.12, 3.1, 74000)],
        highs: [mv('PERSISTENT', 'Persistent Systems Ltd', 6190, 5.4, 2.2, 96000), mv('BSE', 'BSE Ltd', 5480, 7.12, 3.1, 74000)], lows: [mv('HINDZINC', 'Hindustan Zinc Ltd', 470.1, -4.2, 1.7, 198000)] },
      fii: { ready: true, date: iso(-1), fii: -1842, dii: 2310, fii5: -6120, dii5: 8840, fii20: -21000, dii20: 30100, n: 20,
        days: [-1842, 950, -2400, -1300, -1528, 610, -880, 1500, -2100, 300].map(function (v, i) { return { date: iso(-1 - i), fii: v, dii: -v * 1.2 + 300 }; }) },
      src: { india: now - 2000, nse: now - 9000, global: now - 15000, stocks: 'tv', stocksAt: now - 120000, stocksAsof: '', delayMin: 15, lowApprox: false, files: now - 3600000, fiiLive: now - 600000, news: now - 120000, econ: now - 600000 } };
    if (res.seg === 'calendar' || res.seg === 'overview') {
      res.events = [[0, 'INFY', 'RESULTS', 'Financial Results'], [0, 'ITC', 'DIVIDEND', 'Ex-date: Interim Dividend - Rs 6.50 Per Share'], [1, 'TCS', 'BOARD', 'Buyback proposal'], [2, 'HDFCBANK', 'RESULTS', 'Quarterly results'],
        [3, 'POLYCAB', 'BONUS', 'Ex-date: Bonus 1:1'], [6, 'NESTLEIND', 'SPLIT', 'Ex-date: Face Value Split From Rs 10 To Rs 1']].map(function (x) { return { date: iso(x[0]), sym: x[1], name: x[1] + ' Ltd', kind: x[2], detail: x[3] }; });
      res.holidays = [{ date: iso(28), name: 'Christmas' }, { date: iso(60), name: 'Republic Day' }];
      res.econ = [[1, 'USD', 'ISM Manufacturing PMI', 'High', '48.6', ''], [3, 'USD', 'Non-Farm Employment Change', 'High', '150K', ''], [2, 'EUR', 'ECB President Speaks', 'Medium', '', ''], [0, 'CNY', 'Caixin Manufacturing PMI', 'Medium', '50.5', '51.2']]
        .map(function (x) { return { at: now + x[0] * 864e5 + 3600000, ccy: x[1], title: x[2], impact: x[3], forecast: x[4], previous: '', actual: x[5] }; }).sort(function (p, q) { return p.at - q.at; });
    }
    if (res.seg === 'news' || res.seg === 'overview') {
      var N = [['Sensex jumps 500 points, Nifty ends above 25,350 as IT stocks rally', 'Moneycontrol', 8], ['FIIs sell ₹1,842 crore; DIIs buy ₹2,310 crore on Friday', 'Business Standard', 25], ['Rupee settles 3 paise lower at 84.45 against US dollar', 'The Economic Times', 40],
        ['Metal stocks drag as China demand worries weigh on prices', 'Mint', 65], ['Stocks to watch: Infosys, ITC, TCS, Polycab, Nestle India', 'NDTV Profit', 120], ['RBI policy preview: economists see rates on hold in December', 'Reuters', 200], ['Kaynes Technology surges 10% on order win', 'CNBC-TV18', 230]];
      res.news = N.map(function (x, i) { return { title: x[0], src: x[1], at: now - x[2] * 60000, url: 'https://news.google.com/rss/articles/mock' + i }; });
      if (res.seg === 'overview') res.news = res.news.slice(0, 5);
    }
    if (scenario === 'broken') res = { ok: true, seg: a.seg, india: [{ name: '<b>x</b>', last: 'NaN' }, null], global: [{ name: null, last: 1e21, spark: [1, null, 'x'] }], breadth: { total: 'x' }, movers: { gainers: [null, { sym: '<i>' }] }, fii: { ready: true, days: 'x' }, events: [{ date: 'bad' }], news: [{ title: 'x', url: 'javascript:alert(1)' }] };
    if (scenario === 'empty') res = { ok: true, seg: a.seg, loading: true, india: [], global: [], sectors: [], src: {} };
    return res;
  }
  function mockRatings(fnoOnly) {
    if (scenario === 'empty') return { ok: true, none: true };
    var F = [['mom6', '6-month momentum', -0.021, -1.2, 0], ['mom3', '3-month momentum', -0.034, -2.1, -0.31], ['rev5', '1-week pullback', 0.041, 2.6, 0.42], ['hi52', 'Near 52-week high', 0.012, 0.7, 0], ['trend', 'Above 50-day average', -0.028, -1.8, -0.22],
      ['stack', '50 over 200-day average', 0.01, 0.5, 0], ['clen', 'Trend quality', 0.018, 1.1, 0], ['lowvol', 'Low volatility', 0.052, 3.4, 0.58], ['liq', 'Liquidity', 0.031, 2.2, 0.29], ['volx', 'Volume pick-up', -0.006, -0.4, 0],
      ['updv', 'Up-day volume', 0.022, 1.6, 0.17], ['rsi', 'RSI(14)', -0.03, -1.9, -0.25], ['dd', 'Small drawdown', 0.027, 1.7, 0.2], ['sect', 'Sector strength', 0.015, 0.9, 0], ['relsect', 'Beats its sector', -0.012, -0.8, 0]];
    var syms = ['HDFCBANK', 'ICICIBANK', 'ITC', 'HINDUNILVR', 'NESTLEIND', 'SBIN', 'TCS', 'INFY', 'RELIANCE', 'LT', 'BAJFINANCE', 'M&M', 'KOTAKBANK', 'AXISBANK', 'SUNPHARMA', 'TITAN', 'ASIANPAINT', 'MARUTI', 'POWERGRID', 'NTPC',
      'COALINDIA', 'ONGC', 'BEL', 'HAL', 'TATAMOTORS', 'TATASTEEL', 'JSWSTEEL', 'ADANIENT', 'WIPRO', 'TECHM', 'YESBANK', 'IDEA', 'SUZLON', 'RVNL', 'IRFC', 'ZOMATO', 'PAYTM', 'NYKAA', 'DIXON', 'POLYCAB'];
    var rows = syms.map(function (s, k) { return { sym: s, name: s + ' Ltd', sector: ['Banks', 'FMCG', 'IT', 'Energy', 'Auto', 'Metals'][k % 6], fno: k % 4 !== 3, close: 200 + (k * 137) % 3000, rating: 99 - k * 2.5 | 0, rank: k + 1, of: 1642, r1m: ((k * 7) % 13 - 6) / 1, r3m: ((k * 11) % 25 - 10) / 1,
      plus: ['Low volatility', '1-week pullback', 'Liquidity'].slice(k % 2), minus: ['RSI(14)', '3-month momentum'] }; });
    if (fnoOnly) rows = rows.filter(function (x) { return x.fno; });
    return { ok: true, none: false, count: rows.length, rows: rows, sectors: [], factors: F.map(function (q) { return { id: q[0], name: q[1], ic: q[2], t: q[3], weight: q[4], used: q[4] !== 0, text: q[1] }; }),
      meta: { asof: '2026-11-27', universe: 1642, h: 10, sessions: 259, oosDays: 54, oosSpreadPct: 0.41, oosHit: 61, oosIc: 0.034, oosTopPct: 0.92, oosAllPct: 0.51 } };
  }
  function finish(name, res, delay) {
    setTimeout(function () {
      try { if (typeof window.onActionResult === 'function') window.onActionResult(name, JSON.stringify(res)); } catch (e) { /* ignore */ }
      notify();
    }, delay == null ? 450 : delay);
  }
  function long(name, label, ms, done) {
    if (state.busy) { finish(name, { ok: false, error: 'Already busy: ' + (state.busy.label || 'working') }, 200); return; }
    var start = Date.now();
    state.busy = { label: label, pct: 0 };
    notify();
    var iv = setInterval(function () {
      var p = Math.min(100, Math.round((Date.now() - start) / ms * 100));
      state.busy = { label: label, pct: p };
      if (p >= 100) {
        clearInterval(iv);
        state.busy = null;
        var res = done() || { ok: true };
        finish(name, res, 0);
      }
    }, 300);
  }
  function parseImport(text) {
    var added = 0, skipped = [];
    String(text || '').split(/\r?\n/).forEach(function (line) {
      var raw = line.trim();
      if (!raw) return;
      var cells = raw.split(/[,\t;]+|\s{2,}|\s+(?=[\d.])/).map(function (c) { return c.trim(); }).filter(Boolean);
      var sym = (cells[0] || '').toUpperCase().replace(/[^A-Z0-9&\-]/g, '');
      var qty = parseFloat(cells[1]), avg = parseFloat(cells[2]);
      if (/^(SYMBOL|STOCK|INSTRUMENT|SCRIP)/.test(sym) && !(qty > 0)) return; // header
      if (!sym || !(qty > 0) || !(avg > 0)) { skipped.push(raw); return; }
      upsert(sym, qty, avg); added++;
    });
    return { ok: true, added: added, skipped: skipped };
  }
  function upsert(sym, qty, avg) {
    if (!Array.isArray(state.holdings)) state.holdings = [];
    state.holdings = state.holdings.filter(function (h) { return !h || h.sym !== sym; });
    state.holdings.push({ sym: sym, name: sym, qty: qty, avg: avg, ltp: 0, valueRs: 0, pnlRs: 0, pnlPct: 0, dayChgPct: 0,
      verdict: 'HOLD', strength: 70, headline: '', stop: 0, bookAt: 0, reasons: [], dataOk: false });
    try { state.portfolio = portfolioOf(state.holdings); } catch (e) { /* ignore */ }
  }

  /* ---------- live whole-market scan (LiveScan.kt): summary in state.liveScan, full reply for the liveScan action ---------- */
  var LIVE_BG = false;
  function liveScanMock(full) {
    var t = Date.now(), M = 60000;
    var ev = [['TATAMOTORS', 'BREAKOUT', 'New 52-week high above ₹1,012.40, volume 2.4× normal', 1018.6, 3.1, true],
      ['ITC', 'ZONE', 'In the buy zone ₹432.10–₹436.80', 433.5, 0.4, true], ['DIXON', 'VOL_SHOCK', 'Volume 3.1× a normal day by now', 17240, 4.2, false],
      ['SUZLON', 'UC_NEAR', 'Pressing the upper circuit (~5%)', 61.2, 4.9, false], ['PAYTM', 'GAP_DOWN', 'Opened 3.4% below the last close', 871.4, -3.9, false],
      ['HAL', 'BREAKOUT', 'New 52-week high above ₹5,120.00, volume 1.8× normal', 5161, 2.2, false], ['RELIANCE', 'TARGET', 'Reached target 1 ₹1,512.00', 1514.2, 1.1, true]
    ].map(function (x, i) { return { at: t - (i * 7 + 2) * M, sym: x[0], name: x[0] + ' Ltd', kind: x[1], label: { BREAKOUT: '52-week high breakout', ZONE: 'In buy zone', VOL_SHOCK: 'Volume shock', UC_NEAR: 'Near upper circuit', GAP_DOWN: 'Gap down', TARGET: 'Target 1 hit' }[x[1]], text: x[2], price: x[3], pct: x[4], rel: x[5] }; });
    var sum = { mode: 'live', running: true, at: t - 1500, swept: 3412, total: 5829, breakouts: 9, inZone: 4, events: ev.length, relevant: 3, lastSweepMs: 46000,
      source: 'Whole market: TradingView, 15 min delayed · real-time: 240 top and your stocks', bg: LIVE_BG, latest: ev.slice(0, 3) };
    if (!full) return sum;
    var r = {}; for (var k in sum) r[k] = sum[k];
    r.ok = true; r.eventList = ev; r.callsPerMin = 31; r.hot = 240; r.notify = true;
    r.movers = { up: [{ sym: 'SUZLON', ltp: 61.2, pct: 4.9 }, { sym: 'DIXON', ltp: 17240, pct: 4.2 }], down: [{ sym: 'PAYTM', ltp: 871.4, pct: -3.9 }] };
    r.liveTop = [{ sym: 'TATAMOTORS', score: 93.4, rank: 1, nightlyRank: 3, ltp: 1018.6 }, { sym: 'HAL', score: 91.0, rank: 2, nightlyRank: 1, ltp: 5161 }];
    return r;
  }

  var actions = {
    liveScan: function () { finish('liveScan', scenario === 'broken' ? { ok: false, error: 'live scan unavailable' } : liveScanMock(true), 150); },
    liveScanSet: function (a) { if (typeof a.bg === 'boolean') LIVE_BG = a.bg; state.liveScan = liveScanMock(false); finish('liveScanSet', { ok: true, bg: LIVE_BG, notify: true }, 150); },
    scanNow: function () {
      long('scanNow', 'Scanning 190 stocks…', 3200, function () {
        state.lastScanAt = Date.now(); state.nextScanAt = Date.now() + 15 * MIN;
        state.lastScanStatus = 'OK · 187/190 stocks';
        push('info', 'Scan finished', 'OK · 187/190 stocks.');
        return { ok: true };
      });
    },
    runBacktest: function () {
      long('runBacktest', 'Backtesting 4 strategies…', 8000, function () {
        (state.strategies || []).forEach(function (s) {
          if (!s) return;
          s.testedAt = Date.now();
          if (s.verdict === 'UNTESTED') {
            s.verdict = 'PAUSED';
            s.stats = { n: 37, winPct: 46, avgPct: -0.31, pf: 0.84, maxDdPct: 11.2, oosN: 9, oosAvgPct: -0.6 };
            s.why = 'Too few trades and negative after charges. Stays paused.';
          }
        });
        push('info', 'Backtest finished', 'Strategy verdicts updated.');
        return { ok: true };
      });
    },
    replayTrack: function () {
      long('replayTrack', 'Replaying past picks…', 4000, function () {
        if (state.track) { state.track.replayDone = true; state.track.busyReplay = false; }
        return { ok: true };
      });
      if (state.track) state.track.busyReplay = true;
    },
    resetTrack: function () {
      var keep = state.track && state.track.replay;
      state.track = emptyTrack(); state.track.startedDay = 20261112; state.track.lastDay = 20261112; state.track.replayDone = true;
      if (keep) state.track.replay = keep;
      finish('resetTrack', { ok: true });
    },
    addHolding: function (a) {
      var sym = String(a.sym || '').toUpperCase();
      if (!sym || !(a.qty > 0) || !(a.avg > 0)) return finish('addHolding', { ok: false, error: 'Symbol, quantity and average price are required' });
      if (sym === 'FAIL') return finish('addHolding', { ok: false, error: 'FAIL is not in the NSE list' });
      upsert(sym, Number(a.qty), Number(a.avg));
      finish('addHolding', { ok: true });
    },
    removeHolding: function (a) {
      state.holdings = (state.holdings || []).filter(function (h) { return !h || h.sym !== a.sym; });
      try { state.portfolio = portfolioOf(state.holdings); } catch (e) { /* ignore */ }
      finish('removeHolding', { ok: true });
    },
    importHoldings: function (a) { finish('importHoldings', parseImport(a.text), 700); },
    takeTrade: function (a) {
      var g = (state.signals || []).filter(function (x) { return x && x.id === a.signalId; })[0];
      if (!g) return finish('takeTrade', { ok: false, error: 'Signal not found or expired' });
      g.status = 'TAKEN';
      var price = a.price > 0 ? Number(a.price) : g.entry, qty = a.qty > 0 ? Number(a.qty) : g.qty;
      state.trades.unshift({ id: 'tr-' + Date.now(), sym: g.sym, name: g.name, strategyLabel: g.strategyLabel, status: 'OPEN', openedAt: Date.now(),
        entry: price, qty: qty, sl: g.sl, t1: g.t1, t2: g.t2, day: 1, maxDays: g.holdDays, ltp: g.ltp,
        pnlRs: Math.round((g.ltp - price) * qty), pnlPct: Math.round((g.ltp - price) / price * 10000) / 100,
        action: 'HOLD', actionNote: 'Just opened. Stop-loss at ₹' + g.sl + '.', t1Done: false, closedAt: 0, exitPrice: 0, result: '' });
      finish('takeTrade', { ok: true });
    },
    skipSignal: function (a) {
      (state.signals || []).forEach(function (x) { if (x && x.id === a.signalId) x.status = 'SKIPPED'; });
      finish('skipSignal', { ok: true });
    },
    closeTrade: function (a) {
      var t = (state.trades || []).filter(function (x) { return x && x.id === a.tradeId; })[0];
      if (!t) return finish('closeTrade', { ok: false, error: 'Trade not found' });
      if (!(a.price > 0)) return finish('closeTrade', { ok: false, error: 'Exit price is required' });
      t.status = 'CLOSED'; t.closedAt = Date.now(); t.exitPrice = Number(a.price);
      t.pnlRs = Math.round((t.exitPrice - t.entry) * t.qty); t.pnlPct = Math.round((t.exitPrice - t.entry) / t.entry * 10000) / 100;
      t.result = 'Closed by you';
      if (state.scorecard && Array.isArray(state.scorecard.recent)) {
        state.scorecard.recent.unshift({ sym: t.sym, closedAt: t.closedAt, result: t.result, pnlRs: t.pnlRs, pnlPct: t.pnlPct, paper: false });
        state.scorecard.n = (state.scorecard.n || 0) + 1; state.scorecard.netRs = (state.scorecard.netRs || 0) + t.pnlRs;
      }
      finish('closeTrade', { ok: true });
    },
    saveSettings: function (a) {
      if (!(a.capital > 0)) return finish('saveSettings', { ok: false, error: 'Capital must be more than zero' });
      state.settings = { capital: a.capital, riskPct: a.riskPct, maxOpenTrades: a.maxOpenTrades, costPct: a.costPct,
        notifyBuy: !!a.notifyBuy, notifySell: !!a.notifySell, notifyBrief: !!a.notifyBrief };
      finish('saveSettings', { ok: true });
    },
    clearFeed: function () { state.feed = []; finish('clearFeed', { ok: true }); },
    search: function (a) {
      var q = String(a.q == null ? '' : a.q);
      setTimeout(function () { finish('search', { ok: true, q: q, results: doSearch(q), list: listMeta() }, 0); }, 70);
    },
    liveQuotes: function (a) {
      var q = {}; (Array.isArray(a.syms) ? a.syms : []).forEach(function (sym) { if (!validSym(sym)) return; var m = model(sym), l = m.info.ltp * (1 + (Math.random() - 0.5) * 0.002); q[sym] = { ltp: Math.round(l * 20) / 20, chg: 0, pct: m.info.dayChgPct, ts: Date.now() }; });
      setTimeout(function () { finish('liveQuotes', { ok: true, at: Date.now(), quotes: q }, 0); }, 60);
    },
    brokerStatus: function () { setTimeout(function () { finish('brokerStatus', { ok: true, connected: !!window.__brk, otpPending: !!window.__otp, apiKeySaved: !!window.__brk, clientCode: window.__brk ? 'MA12345' : '', lastSync: window.__brk ? Date.now() : 0, message: '', auto: window.__auto || { on: false }, prices: window.__brk ? { source: 'mstock', label: 'm.Stock', state: 'ok', glitchesRejected: 2, text: 'Live prices from m.Stock · 140 ms · 2 bad ticks blocked' } : { source: 'groww', label: 'Groww', state: 'ok', glitchesRejected: 0, text: 'Live prices from Groww · 210 ms' } }, 0); }, 50); },
    brokerAutoSave: function (a) { setTimeout(function () { if (!a.password || a.password === 'wrong') { finish('brokerAutoSave', { ok: false, error: 'm.Stock: Invalid username or password' }, 0); return; } window.__brk = true; window.__auto = { on: true, clientId: 'MA•••45', lastOkAt: Date.now(), lastError: '', secure: true }; finish('brokerAutoSave', { ok: true, connected: true, clientCode: 'MA12345', auto: window.__auto, message: 'Auto-login is on. SwingEdge logs in to m.Stock by itself every day.' }, 0); }, 200); },
    brokerAutoClear: function () { setTimeout(function () { window.__auto = null; finish('brokerAutoClear', { ok: true, connected: !!window.__brk, auto: { on: false }, message: 'Auto-login is off and the saved details are deleted from this phone.' }, 0); }, 80); },
    brokerConnect: function (a) { setTimeout(function () { if (a.otp || a.totp) { window.__brk = true; window.__otp = false; finish('brokerConnect', { ok: true, connected: true }, 0); } else if (!a.password) finish('brokerConnect', { ok: false, error: 'Enter your password' }, 0); else { window.__otp = true; finish('brokerConnect', { ok: true, needsOtp: true }, 0); } }, 120); },
    brokerSync: function () { setTimeout(function () { finish('brokerSync', { ok: true, holdings: 7, added: 2, updated: 5, removed: 0 }, 0); }, 150); },
    ratings: function () { setTimeout(function () { finish('ratings', mockRatings(false), 0); }, 150); },
    ratingsFno: function () { setTimeout(function () { finish('ratingsFno', mockRatings(true), 0); }, 150); },
    ratingOf: function (a) { setTimeout(function () { var sym = String((a && a.sym) || '').toUpperCase(), r = mockRatings(false), x = r.rows.filter(function (y) { return y.sym === sym; })[0] || r.rows[3];
      var f = r.factors.map(function (q, k) { var p = (k * 37 + sym.length * 11) % 100; return { id: q.id, name: q.name, pct: p, weight: q.weight, contrib: q.used ? Math.round(q.weight * (p / 100 - 0.5) * 1000) / 1000 : 0 }; });
      finish('ratingOf', Object.assign({}, x, { sym: sym, ok: true, none: false, rated: true, of: 1642, factors: f, meta: r.meta }), 0); }, 160); },
    updateCheck: function () { setTimeout(function () { finish('updateCheck', scenario === 'empty' ? { ok: true, current: 212, latest: 212, available: false } : { ok: true, current: 211, latest: 214, available: true, sizeMb: 6.4, notes: '- Charts: Darvas boxes, flags and trendlines on every chart\n- In-app updates\n- Terminal-style look', at: '2026-11-27T13:00:00Z' }, 0); }, 120); },
    updateInstall: function () { var p = 0, t = setInterval(function () { p += 20; finish('updateProgress', { ok: true, pct: p, got: p * 67000, total: 6700000 }, 0); if (p >= 100) { clearInterval(t); finish('updateInstall', { ok: true, installing: true, latest: 214 }, 0); } }, 150); },
    updatePermission: function () { finish('updatePermission', { ok: true }, 0); },
    brokerDisconnect: function () { window.__brk = false; setTimeout(function () { finish('brokerDisconnect', { ok: true }, 0); }, 50); },
    fnoTicker: function () { var j = function (b) { return Math.round((b + (Math.random() - 0.5) * b * 0.0006) * 100) / 100; };
      setTimeout(function () { finish('fnoTicker', { ok: true, at: Date.now(), ticker: [{ name: 'Nifty 50', last: j(25387.4), chg: 96.3, pct: 0.38 }, { name: 'Bank Nifty', last: j(62110.2), chg: -80.5, pct: -0.13 }, { name: 'Fin Nifty', last: j(27120), chg: 40, pct: 0.15 }, { name: 'Midcap Nifty', last: j(13150), chg: 55, pct: 0.42 }, { name: 'India VIX', last: j(12.4), chg: -0.2, pct: -1.6 }] }, 0); }, 80); },
    intraday: function () {
      var t = new Date(Date.now() + 19800000), d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate())), k = 0;
      do { d = new Date(d.getTime() + DAY); k = d.getUTCDay(); } while (k === 0 || k === 6);
      var WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      if (scenario === 'empty') { finish('intraday', { ok: true, none: true }, 200); return; }
      var R = function (id, kind, name, n, w, r, wr) { return { id: id, kind: kind, name: name, text: name + ' rule text', trades: n, winPct: w, avgR: r, avgPct: wr, status: n < 30 ? 'FEW' : wr > 0 ? 'TESTED+' : 'TESTED-' }; };
      var S = function (sym, name, rule, rn, side, trg, stp, tgt, qty, fno, when, kind, n, w, r) { return { sym: sym, name: name, rule: rule, ruleName: rn, kind: kind || 'intraday', side: side, trigger: trg, stop: stp, target: tgt, exit: kind === 'swing' ? 'max 20 days' : '15:15', qty: qty, riskRs: qty * Math.abs(trg - stp), fno: fno, when: when, trades: n, winPct: w, avgR: r, group: true, ok: rule === 'leadip' || rule === 'bwash', hc: rule === 'bwash', why: '' }; };
      finish('intraday', { ok: true, none: false, asof: '', forDay: d.toISOString().slice(0, 10), forLabel: WD[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MO[d.getUTCMonth()], isToday: false, stale: false,
        builtAt: Date.now() - 2 * HR, sessions: 259, stocks: 5254, notified: false, capital: 100000, riskPct: 1,
        rules: [R('nr7id', 'intraday', 'NR7 inside-day breakout', 8828, 26.2, -0.5, null), R('nr7', 'intraday', 'NR7 breakout', 16177, 28.3, -0.46, null), R('cpr', 'intraday', 'Narrow CPR breakout', 14051, 30.6, -0.37, null),
          R('pdh', 'intraday', 'Previous-day high break', 43471, 41.5, -0.11, null), R('gapfade', 'intraday', 'Small-gap fade', 12543, 48.2, -0.33, null), R('gapgo', 'intraday', 'Gap-and-go', 2540, 36.4, -0.14, null), R('bwash', 'swing', 'Market sell-off dip (swing)', 1968, 65, 0.18, 4.09), R('washout', 'swing', 'Sharp market dip (swing)', 2816, 55.7, 0.07, 2.03), R('leadip', 'swing', 'Leader on a dip (swing)', 11023, 53.5, 0.08, 1.69), R('brk', 'swing', '55-day breakout (swing)', 24130, 39.1, -0.06, null), R('darvas', 'swing', 'Darvas / tight-base breakout (swing)', 17879, 46.4, 0.02, null), R('pb20', 'swing', 'Pullback to 20-day average (swing)', 27731, 41.9, -0.01, null), R('hi52', 'swing', '52-week high on volume (swing)', 36335, 42.4, 0, null), R('vols', 'swing', 'Volume surge (swing)', 14642, 40.1, -0.03, null)],
        live: { closed: 3, wins: 2, avgPct: 1.2, open: 4, since: 'Mon 21 Dec' },
        setups: [S('CGPOWER', 'CG Power and Industrial Solutions Ltd', 'bwash', 'Market sell-off dip (swing)', 'BUY', 742.5, 594.2, 979.8, 6, true, 'Buy at the open (near ₹742.50)', 'swing', 1968, 65, 0.18),
          S('WELSPUNLIV', 'Welspun Living Ltd', 'leadip', 'Leader on a dip (swing)', 'BUY', 275.35, 213.9, 373.7, 16, false, 'Buy at the open (near ₹275.35)', 'swing', 11023, 53.5, 0.08),
          S('GLAND', 'Gland Pharma Ltd', 'leadip', 'Leader on a dip (swing)', 'BUY', 3289, 2798.95, 4073.1, 2, false, 'Buy at the open (near ₹3,289)', 'swing', 11023, 53.5, 0.08),
          S('M&M', 'Mahindra & Mahindra Ltd', 'gapgo', 'Gap-and-go', 'IF GAP', 3188, 0, 0, 0, true, 'If it opens at or above ₹3,188: buy above open + ₹6.10 after 9:30, stop open − ₹18.30, target 2R, exit 15:15.', 'intraday', 67, 47.8, 0.25),
          S('TATAPOWER', 'Tata Power Co Ltd', 'nr7id', 'NR7 inside-day breakout', 'BUY', 436.5, 431.2, 447.1, 188, true, 'After 9:30: buy above ₹436.50, stop ₹431.20, target ₹447.10, exit 15:15', 'intraday', 228, 50.4, 0.22),
          S('POLYCAB', 'Polycab India Ltd', 'nr7', 'NR7 breakout', 'BUY', 7012, 6951, 7134, 16, true, 'After 9:30: buy above ₹7,012, stop ₹6,951, target ₹7,134, exit 15:15', 'intraday', 389, 50.1, 0.14),
          S('YESBANK', 'Yes Bank Ltd', 'nr7', 'NR7 breakout', 'SELL', 21.35, 21.6, 20.85, 4000, true, 'After 9:30: sell below ₹21.35, stop ₹21.60, target ₹20.85, exit 15:15', 'intraday', 389, 50.1, 0.14),
          S('KPIL', 'Kalpataru Projects International Ltd', 'cpr', 'Narrow CPR breakout', 'BUY', 1265, 1251, 1293, 71, false, 'After 9:30: buy above ₹1,265, stop ₹1,251, target ₹1,293, exit 15:15', 'intraday', 337, 50.4, 0.12),
          S('IRB', 'IRB Infrastructure Developers Ltd', 'pdh', 'Previous-day high break', 'BUY', 48.9, 48.1, 50.5, 1250, false, 'After 9:30: buy above ₹48.90, stop ₹48.10, target ₹50.50, exit 15:15', 'intraday', 1024, 45.7, 0.01),
          S('TECHM', 'Tech Mahindra Ltd', 'pdh', 'Previous-day high break', 'BUY', 1688, 1671, 1722, 58, true, 'After 9:30: buy above ₹1,688, stop ₹1,671, target ₹1,722, exit 15:15', 'intraday', 1024, 45.7, 0.01),
          S('TRENT', 'Trent Ltd', 'leadip', 'Leader on a dip (swing)', 'BUY', 742.5, 711.2, 805.1, 31, true, 'Buy at the open (near ₹742.50)', 'swing', 412, 46.1, 0.31),
          S('KAYNES', 'Kaynes Technology India Ltd', 'leadip', 'Leader on a dip (swing)', 'BUY', 5812, 5560, 6316, 3, false, 'Buy at the open (near ₹5,812)', 'swing', 412, 46.1, 0.31),
          S('BSE', 'BSE Ltd', 'leadip', 'Leader on a dip (swing)', 'BUY', 2810, 2655, 3120, 6, true, 'Buy at the open (near ₹2,810)', 'swing', 1630, 41.3, 0.27),
          S('PERSISTENT', 'Persistent Systems Ltd', 'leadip', 'Leader on a dip (swing)', 'BUY', 6420, 6205, 6850, 4, true, 'Buy at the open (near ₹6,420)', 'swing', 2410, 39.8, 0.12),
          S('RVNL', 'Rail Vikas Nigam Ltd', 'vols', 'Volume surge (swing)', 'BUY', 412.3, 389.6, 457.7, 44, true, 'Buy at the open (near ₹412.30)', 'swing', 905, 43.0, 0.09),
          S('DIXON', 'Dixon Technologies (India) Ltd', 'pb20', 'Pullback to 20-day average (swing)', 'BUY', 15890, 15320, 17030, 1, true, 'Buy at the open (near ₹15,890)', 'swing', 3120, 38.2, -0.06)],
        index: [{ name: 'NIFTY', pdh: 26310.5, pdl: 26100.25, pdc: 26250, pivot: 26220.25, bc: 26205.38, tc: 26235.12, r1: 26340.25, s1: 26130, cprPct: 0.113 }, { name: 'BANKNIFTY', pdh: 59400, pdl: 58800, pdc: 59210, pivot: 59136.67, bc: 59100, tc: 59173.33, r1: 59473.33, s1: 58873.33, cprPct: 0.124 }],
        notes: ['Swing rules: tested on 2012–2026 NSE daily prices.', 'Intraday rules: replayed on real intraday bars.'] }, 250);
    },
    fnoLab: function () { var now = Date.now();
      var call = function (id, strat, nm, sym, k, side, e, now2, st, ss, why) { return { id: id, strat: strat, stratName: nm, sym: sym, expiry: '25-Nov-2026', strike: k, side: side, entry: e, at: now - 3600e3, why: why, stop: e * 0.7, target: e * 1.5, stopPct: 30, tgtPct: 50, lot: sym === 'NIFTY' ? 65 : 30, lots: 1, now: now2, status: st, liveHit: '', exitPx: 0, pnl: Math.round((now2 - e) * (sym === 'NIFTY' ? 65 : 30) - 60), spot: 25400, stratStatus: ss, day: 0 }; };
      setTimeout(function () { finish('fnoLab', { ok: true, at: now, ticker: [], universe: ['NIFTY','BANKNIFTY','FINNIFTY','MIDCPNIFTY','RELIANCE','HDFCBANK','M&M','TCS'], movers: { up: [{ sym: 'M&M', pct: 4.4 }, { sym: 'BAJAJ-AUTO', pct: 2.3 }, { sym: 'TATAMOTORS', pct: 1.9 }], down: [{ sym: 'INFY', pct: -2.1 }, { sym: 'TCS', pct: -1.6 }, { sym: 'WIPRO', pct: -1.2 }] }, views: [{ sym: 'NIFTY', bias: 'BULLISH', plan: 'Calls only. Buy a call on a 5-min close above 25,412; wrong if it falls below 25,360.', open: 25186, dayHigh: 25412, dayLow: 25104, orHigh: 25240, orLow: 25150, why: ['Up 0.5% from today\'s open (0.3% on the day)', 'Above its 20-bar average', 'Broke above the 9:15–9:30 high'] }, { sym: 'BANKNIFTY', bias: 'SIDEWAYS', plan: 'No clear side: wait. A call above 62,626 or a put below 61,980 (5-min close).', open: 62100, dayHigh: 62626, dayLow: 61980, why: ['Up 0.1% from today\'s open', 'Below its 20-bar average', 'Still inside the 9:15–9:30 range'] }], record: { n: 14, wins: 6, total: -1840, avg: -131 },
        scan: { at: now - 20000, info: 'BANKNIFTY: 22 five-minute bars, last 62419.6', nseOk: now - 3000, nseFail: 0 }, shadowToday: 5, lessons: ['Opening-range breakout on NIFTY: best so far is range ≤ 0.4% with stop −20% / target +50% (avg ₹310/lot over 6 trades)'],
        today: [call('L3', 'ORB', 'Opening-range breakout', 'NIFTY', 25400, 'CE', 118.5, 131.2, 'OPEN', 'LEARNING', '5-min close 25412 above the 9:15–9:30 high 25398'), call('L2', 'GAPFADE', 'Gap fade', 'BANKNIFTY', 62100, 'PE', 310, 236, 'STOP', 'FAILING', 'Gap up 0.8% is failing: now below the open')],
        strategies: [['ORB','Opening-range breakout','NIFTY',6,-90],['FIRSTHR','First-hour momentum','NIFTY',3,210],['TREND','Trend day','BANKNIFTY',2,-400],['GAPFADE','Gap fade','BANKNIFTY',3,-610]].map(function (x) { return { id: x[0], name: x[1], sym: x[2], n: x[3], wins: 2, avg: x[4], total: x[4] * x[3], t: 0.2, status: 'LEARNING', stopPct: 30, tgtPct: 50, tested: x[3] * 3, champion: 'range ≤ 0.6%', variants: [{ param: 'range ≤ 0.4%', n: 2, avg: 120 }, { param: 'range ≤ 0.6%', n: x[3], avg: x[4], champ: true }, { param: 'range ≤ 0.9%', n: 3, avg: -200 }] }; }) }, 0); }, 150); },
    fno: function (a) { mockFno('fno', a); }, fnoOrder: function (a) { mockFno('fnoOrder', a); }, fnoCancel: function (a) { mockFno('fnoCancel', a); }, fnoReset: function (a) { mockFno('fnoReset', a); },
    options: function (a) { setTimeout(function () {
      var now = Date.now(), d = 86400000;
      finish('options', { ok: true, vix: 13.8, open: [{ idx: 'NIFTY', side: 'CE', strike: 24850, entry: 118.6, stop: 83.0, target: 177.9, last: 131.2, openedAt: now - 3600000, lot: 65 }],
        closed: [{ idx: 'NIFTY', side: 'PE', strike: 24700, entry: 102.4, exit: 70.1, pnlRs: -2195, reason: 'Stop-loss', openedAt: now - 2 * d, lot: 65 }, { idx: 'BANKNIFTY', side: 'CE', strike: 53600, entry: 410.0, exit: 618.2, pnlRs: 6120, reason: 'Target', openedAt: now - 3 * d, lot: 30 }],
        stats: { trades: 2, wins: 1, netRs: 3925, avgRs: 1962, worstRs: -2195, proven: false, verdict: 'Paper only. 2 of 40 trades needed before judging.' },
        rules: ['Paper only, estimated premiums.', 'Buys 09:45–2:30 pm, max 1 per index per day, never on expiry day.', 'Stop −30%, target +50%, exit by 3:15 pm.', 'Acts only at the app’s 15-minute scans.'] }, 0); }, 200); },
    indexView: function (a) { setTimeout(function () {
      var IX = { 'Nifty 50': ['RELIANCE', 'HDFCBANK', 'ICICIBANK', 'INFY', 'TCS', 'LT', 'ITC', 'MARUTI', 'TITAN', 'BAJFINANCE', 'TATAMOTORS', 'HAL'], 'Nifty Bank': ['HDFCBANK', 'ICICIBANK', 'KOTAKBANK', 'AXISBANK', 'SBIN', 'INDUSINDBK'], 'Nifty Midcap 150': ['POLYCAB', 'MCX', 'BHEL', 'CUMMINSIND', 'MOTILALOFS', 'SANSERA'] };
      var nm = IX[a.index] ? a.index : 'Nifty 50', calls = ['BUY', 'WAIT', 'AVOID', 'NA'];
      var st = IX[nm].map(function (s, i) { return { sym: s, name: s + ' Ltd', close: model(s).info.ltp, r1: (i % 5) - 2.1, r20: 8 - i * 1.3, score: 95 - i * 6, call: calls[Math.min(3, Math.floor(i / 3))] }; });
      finish('indexView', { ok: true, ready: true, index: nm, gateOpen: true, buys: st.filter(function (x) { return x.call === 'BUY'; }).length, stocks: st,
        indices: Object.keys(IX).map(function (k) { return { name: k, n: IX[k].length }; }) }, 0); }, 200); },
    funds: function (a) { setTimeout(function () { finish('funds', mfFunds(), 0); }, 300); },
    fundInfo: function (a) { setTimeout(function () { finish('fundInfo', mfInfo(String(a.code || '')), 0); }, 200); },
    markets: function (a) { setTimeout(function () { finish('markets', mkMock(a || {}), 0); }, 150); },
    moneyFlow: function (a) { setTimeout(function () { finish('moneyFlow', mfView(), 0); }, 350); },
    flowSector: function (a) { setTimeout(function () { finish('flowSector', mfSector(String(a.name || '')), 0); }, 250); },
    newListings: function (a) { setTimeout(function () { finish('newListings', { ok: true, results: newListingsList() }, 0); }, 120); },
    refreshSymbols: function () { setTimeout(function () { listFresh = true; finish('refreshSymbols', { ok: true, list: listMeta() }, 0); }, 900); },
    stockInfo: function (a) {
      var sym = String(a.sym || '').toUpperCase();
      if (/^ZZ/.test(sym) || !/^[A-Z0-9&\-]{1,20}$/.test(sym)) return finish('stockInfo', { ok: false, sym: sym, error: 'No price data found for ' + sym + '. Check the symbol.' }, 500);
      var res = JSON.parse(JSON.stringify(model(sym).info));
      res.asOf = Date.now(); res.live = scenario !== 'closed';
      res.call = callOf(sym, /^(buy|wait|avoid)$/.test(qs.call || '') ? qs.call : '');
      res.panel = scenario === 'broken' ? { tally: 'x', managers: [null, 5, { id: '<b>trend</b>', name: '<script>alert(1)</script>', stance: 'MAYBE', strength: 'NaN', evidence: 42, text: null, answers: 'ghost', rebuttal: { a: 1 }, metrics: 'none' },
        { id: 'risk', name: 'R'.repeat(300), stance: 'FOR', strength: 99, evidence: 'x', text: 'y'.repeat(500), metrics: [{ label: 'a' }, null, { label: 'b', value: 'NaN' }] }], chair: { label: 'MAYBE', proven: 'yes', text: ['no'], pros: 'p', cons: [null, 4], flipUp: {}, flipDown: 9 }, asOfDay: 'x' } : panelOf(sym, res.call);
      if (scenario === 'broken' && res.listing) res.listing = { isNew: 'yes', listedDay: 'x', daysListed: -4, bars: 'many', listPrice: 0, ltp: 'NaN', sinceListingPct: null, highSince: 0, highDay: 0, lowSince: 'z', lowDay: null, rangePos: 'mid', maxDdPct: 'big', avgValueCr: 0, barsToRated: 'NaN', baseRate: 123 };
      var mt = (state.targets || []).filter(function (x) { return x && x.sym === sym; })[0];
      res.myTarget = mt ? { target: mt.target, stop: mt.stop, note: mt.note, status: mt.status } : { target: 0, stop: 0, note: '', status: '' };
      res.isHolding = (state.holdings || []).some(function (h) { return h && h.sym === sym; });
      res.inWatch = (state.myWatch || []).some(function (w) { return w && w.sym === sym; });
      res.money = sym === 'NEWSYM' ? null : { asof: '2026-11-13', flow: mfStock(sym, sym, 'Capital Goods', 'Cables - Electricals', 0, 1), sector: 'Capital Goods', industry: 'Cables - Electricals', sectorRank: 2, sectorOf: 9, sectorFlowPct: 2.1,
        holders: { sym: sym, name: sym, qdate: '2026-09-30', pqdate: '2026-06-30', filed: '2026-10-21', now: [63.1, 14.2, 9.8, 3.4, 6.1], prev: [63.0, 12.8, 8.9, 3.1, 7.3], delta: [0.1, 1.4, 0.9, 0.3, -1.2], has: [true, true, true, true, true], close: 0 },
        deals: [{ date: '2026-11-11', kind: 'BLOCK', sym: sym, client: 'SBI MUTUAL FUND', side: 'BUY', qty: 300000, price: 7100, valueCr: 213 }],
        line: 'Money coming in strongly (top 10% of liquid stocks): net +₹412.0 cr delivered in 20 sessions. Capital Goods is #2 of 9 sectors for money coming in. FIIs, Mutual funds raised their stake last quarter.' };
      finish('stockInfo', res, sym === 'SLOW' ? 6000 : 400);
    },
    getChart: function (a) {
      var sym = String(a.sym || '').toUpperCase();
      if (/^ZZ/.test(sym) || !/^[A-Z0-9&\-]{1,20}$/.test(sym)) return finish('getChart', { ok: false, sym: sym, error: 'No price data found for ' + sym + '. Check the symbol.' }, 350);
      var m = model(sym), nb = [130, 260, 500].indexOf(Number(a.bars)) >= 0 ? Number(a.bars) : 130, tl = function (arr) { return arr.slice(-nb); };
      var h0 = (state.holdings || []).filter(function (x) { return x.sym === sym; })[0];
      var g0 = (state.signals || []).filter(function (x) { return x.sym === sym; })[0];
      var t0 = (state.trades || []).filter(function (x) { return x.sym === sym; })[0];
      var lv = [];
      if (t0 && t0.status === 'OPEN') lv = [{ kind: 'entry', label: 'Bought', v: t0.entry }, { kind: 'stop', label: 'Stop-loss', v: t0.sl }, { kind: 'target', label: 'Target 1', v: t0.t1 }, { kind: 'target', label: 'Target 2', v: t0.t2 }];
      else if (g0) lv = [{ kind: 'entry', label: 'Entry', v: g0.entry }, { kind: 'stop', label: 'Stop-loss', v: g0.sl }, { kind: 'target', label: 'Target 1', v: g0.t1 }, { kind: 'target', label: 'Target 2', v: g0.t2 }];
      else if (h0) lv = [{ kind: 'entry', label: 'Your avg', v: h0.avg }, { kind: 'stop', label: 'Trailing stop', v: h0.stop }, { kind: 'target', label: 'Book near', v: h0.bookAt }];
      var i = m.info;
      setTimeout(function () {
        finish('getChart', { ok: true, sym: sym, name: i.name, d: tl(m.d), o: tl(m.o), h: tl(m.h), l: tl(m.l), c: tl(m.c), v: tl(m.v),
          ema10: tl(m.E[10]), ema20: tl(m.E[20]), ema50: tl(m.E[50]), ema100: tl(m.E[100]), ema200: tl(m.E[200]), sma50: tl(m.E[50]), sma200: tl(m.E[200]), levels: lv,
          stats: { ltp: i.ltp, ret5: i.ret.d5, ret21: i.ret.d21, ret63: i.ret.d63, ret126: i.ret.d126, sma50: i.ema.e50, sma200: i.ema.e200, rsi14: i.rsi14, high52: i.high52, low52: i.low52 } }, 0);
      }, 300);
    },
    addWatch: function (a) {
      var sym = String(a.sym || '').toUpperCase();
      if (!validSym(sym)) return finish('addWatch', { ok: false, error: sym + ' is not an NSE symbol I can find' });
      if (sym === 'FAILWATCH') return finish('addWatch', { ok: false, error: 'Your watchlist is full (50 stocks). Remove one first.' });
      if (!Array.isArray(state.myWatch)) state.myWatch = [];
      if (state.myWatch.some(function (w) { return w && w.sym === sym; })) return finish('addWatch', { ok: true });
      if (state.myWatch.length >= 50) return finish('addWatch', { ok: false, error: 'Your watchlist is full (50 stocks). Remove one first.' });
      state.myWatch.push(watchRow(sym));
      finish('addWatch', { ok: true });
    },
    setTarget: function (a) {
      var sym = String(a.sym || '').toUpperCase(), t = Number(a.target) || 0, sp = Number(a.stop) || 0;
      if (!validSym(sym)) return finish('setTarget', { ok: false, error: sym + ' is not an NSE symbol I can find' });
      if (sym === 'FAILWATCH') return finish('setTarget', { ok: false, error: 'You already have 50 targets. Remove one first.' });
      if (!(t > 0 || sp > 0)) return finish('setTarget', { ok: false, error: 'Enter a target price or a stop price' });
      if (t < 0 || sp < 0 || t > 1e7 || sp > 1e7) return finish('setTarget', { ok: false, error: 'Prices must be above 0' });
      if (!Array.isArray(state.targets)) state.targets = [];
      state.targets = state.targets.filter(function (x) { return !x || x.sym !== sym; });
      if (state.targets.length >= 50) return finish('setTarget', { ok: false, error: 'You already have 50 targets. Remove one first.' });
      state.targets.unshift(targetRow(sym, t, sp, String(a.note || '').slice(0, 80), model(sym).info.ltp, Date.now(), 'ACTIVE', 0));
      finish('setTarget', { ok: true });
    },
    clearTarget: function (a) {
      var sym = String(a.sym || '').toUpperCase();
      state.targets = (state.targets || []).filter(function (x) { return !x || x.sym !== sym; });
      finish('clearTarget', { ok: true });
    },
    removeWatch: function (a) {
      var sym = String(a.sym || '').toUpperCase();
      state.myWatch = (state.myWatch || []).filter(function (w) { return !w || w.sym !== sym; });
      finish('removeWatch', { ok: true });
    }
  };

  window.Android = {
    __mock: true,
    getState: function () { touch(); return JSON.stringify(state); },
    action: function (name, argsJson) {
      var a = {};
      try { a = JSON.parse(argsJson || '{}') || {}; } catch (e) { a = {}; }
      if (actions[name]) {
        try { actions[name](a); } catch (e) { finish(name, { ok: false, error: 'Mock error: ' + (e && e.message) }); }
      } else finish(name, { ok: false, error: 'Unknown action ' + name });
    },
    pickHoldingsFile: function () {
      setTimeout(function () {
        window.Android.action('importHoldings', JSON.stringify({ text: 'Symbol,Qty,Avg\nWIPRO,40,512.3\nAXISBANK,18,1104\nTotal,,\nbad line here\nLT,6,3540.5' }));
      }, 500);
    },
    requestNotifications: function () { setTimeout(function () { device.notifications = true; }, 400); },
    openBatterySettings: function () { setTimeout(function () { device.batteryUnrestricted = true; }, 400); },
    openExactAlarmSettings: function () { setTimeout(function () { device.exactAlarms = true; }, 400); },
    deviceStatus: function () { return JSON.stringify(device); }
  };

  if (qs.busy === 'scan') setTimeout(function () { state.busy = { label: 'Scanning 190 stocks…', pct: 42 }; notify(); }, 0);
  if (qs.busy === 'backtest') setTimeout(function () { state.busy = { label: 'Backtesting 4 strategies…', pct: 67 }; notify(); }, 0);
})();
