/* SwingEdge — pure rendering. No DOM access in this file: every function takes data and returns an HTML string,
   so it can be fuzz-tested in plain node. All text from state is escaped; any missing/odd value renders as "—". */
(function (root) {
  'use strict';

  var DASH = '—';
  var IST = 19800000, DAYMS = 86400000;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  /* ---------- safe value helpers ---------- */
  function N(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (typeof v === 'string') { var t = v.trim(); if (!t) return null; var n = Number(t); return isFinite(n) ? n : null; }
    return null;
  }
  function T(v) {
    if (typeof v === 'string') return /^\s*(nan|undefined|null|-?infinity)\s*$/i.test(v) ? '' : v;
    if (typeof v === 'number' && isFinite(v)) return String(v);
    return '';
  }
  function O(v) { return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {}; }
  function A(v) { return Array.isArray(v) ? v.filter(function (x) { return x && typeof x === 'object' && !Array.isArray(x); }) : []; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"'`]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c];
    });
  }
  function tx(v, fb) { var s = T(v).trim(); return s ? esc(s) : (fb == null ? DASH : fb); }
  function texts(v) { return Array.isArray(v) ? v.map(function (x) { return T(x).trim(); }).filter(Boolean) : []; }

  /* ---------- number formatting (Indian grouping) ---------- */
  function grp(d) {
    if (d.length <= 3) return d;
    return d.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + d.slice(-3);
  }
  function big(a) { // a >= 1e7
    if (a < 1e12) return (a / 1e7).toFixed(2) + ' Cr';
    return a.toExponential(2).replace('e+', 'e');
  }
  function sgn(n, show) { return n < 0 ? '−' : (show && n > 0 ? '+' : ''); }
  function rs(v, signed) {
    var n = N(v); if (n === null) return DASH;
    var a = Math.abs(n), body;
    if (a >= 1e7) body = big(a); else { a = Math.round(a); body = grp(String(a)); if (a === 0) n = 0; }
    return sgn(n, signed) + '₹' + body;
  }
  function pxNum(n) {
    var a = Math.abs(n);
    if (a >= 1e7) return big(a);
    if (a >= 1e5) return grp(String(Math.round(a)));
    var f = a.toFixed(2).split('.');
    return grp(f[0]) + '.' + f[1];
  }
  function px(v) { var n = N(v); if (n === null || n <= 0) return DASH; return '₹' + pxNum(n); }
  function pxBare(v) { var n = N(v); if (n === null || n <= 0) return DASH; return pxNum(n); }
  function pc(v, signed, fixed) {
    var n = N(v); if (n === null) return DASH;
    var a = Math.abs(n), body;
    if (a >= 10000) return sgn(n, signed) + '9,999%+';
    else if (a >= 100) body = grp(String(Math.round(a)));
    else { body = a.toFixed(2); if (!fixed) body = body.replace(/\.?0+$/, ''); if (Number(body) === 0) n = 0; }
    return sgn(n, signed) + body + '%';
  }
  function cnt(v) {
    var n = N(v); if (n === null) return DASH;
    var a = Math.abs(Math.round(n));
    return (n < 0 ? '−' : '') + (a >= 1e7 ? big(a) : grp(String(a)));
  }
  function qtyStr(v) {
    var n = N(v); if (n === null || n <= 0) return DASH;
    if (n >= 1e7) return big(n);
    if (Math.round(n) === n) return grp(String(n));
    return String(Math.round(n * 1000) / 1000);
  }
  function tone(v) { var n = N(v); if (n === null || n === 0) return 'flat'; return n > 0 ? 'up' : 'down'; }
  function inputNum(v) { var n = N(v); if (n === null || n <= 0) return ''; return String(Math.round(n * 100) / 100); }

  /* ---------- time (always IST) ---------- */
  function ts(v) { var n = N(v); return (n !== null && n > 1e11 && n < 4.2e12) ? n : null; }
  function ist(t) { return new Date(t + IST); }
  function p2(n) { return n < 10 ? '0' + n : String(n); }
  function hm(v) { var t = ts(v); if (t === null) return DASH; var d = ist(t); return p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()); }
  function dm(v, now) {
    var t = ts(v); if (t === null) return DASH; var d = ist(t);
    var s = d.getUTCDate() + ' ' + MON[d.getUTCMonth()];
    var n = ts(now);
    if (n !== null && ist(n).getUTCFullYear() !== d.getUTCFullYear()) s += ' ' + d.getUTCFullYear();
    return s;
  }
  function dayNo(t) { return Math.floor((t + IST) / DAYMS); }
  function rel(v, now) {
    var t = ts(v), n = ts(now); if (t === null || n === null) return DASH;
    var d = n - t;
    if (d < 0) return upcoming(t, n);
    if (d < 45000) return 'just now';
    if (d < 3600000) return Math.max(1, Math.round(d / 60000)) + ' min ago';
    var dd = dayNo(n) - dayNo(t);
    if (d < 6 * 3600000 || dd === 0) return Math.round(d / 3600000) + ' h ago';
    if (dd === 1) return 'yesterday ' + hm(t);
    if (dd < 7) return dd + ' days ago';
    return dm(t, n);
  }
  function upcoming(t, n) {
    var d = t - n;
    if (d < 60000) return 'in under a minute';
    if (d < 3600000) return 'in ' + Math.round(d / 60000) + ' min';
    var dd = dayNo(t) - dayNo(n);
    if (dd === 0) return 'at ' + hm(t);
    if (dd === 1) return 'tomorrow ' + hm(t);
    if (dd < 7) return WD[ist(t).getUTCDay()] + ' ' + hm(t);
    return dm(t, n);
  }
  function dayLabel(v, now) {
    var t = ts(v), n = ts(now); if (t === null || n === null) return 'Earlier';
    var dd = dayNo(n) - dayNo(t);
    if (dd === 0) return 'Today';
    if (dd === 1) return 'Yesterday';
    if (dd < 0) return dm(t, n);
    return WD[ist(t).getUTCDay()] + ', ' + dm(t, n);
  }

  /* ---------- icons ---------- */
  var IC = {
    today: '<path d="M4 13h3l2.5-7 4 13 2.5-6H20"/>',
    trades: '<path d="M4 19V9M10 19V5M16 19v-8M21 19H3"/>',
    setups: '<path d="M3 17c4 0 5-9 9-9s4 6 9 6"/><path d="M3 9c5 0 6 7 10 7s4-5 8-5"/>',
    calls: '<path d="M4 12.5l5 5L20 6.5"/>',
    chart: '<path d="M4 4.5v15h16"/><path d="M7.5 14.5l3.5-4 3 2.5 4.5-6"/>',
    portfolio: '<rect x="3.5" y="7" width="17" height="12.5" rx="2.5"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3.5 12.5h17"/>',
    alerts: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" transform="translate(1.2 1.2) scale(.9)"/>',
    up: '<path d="M7 17 17 7M9 7h8v8"/>',
    dl: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    down: '<path d="M7 7l10 10M17 9v8H9"/>',
    half: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 0 0 17z" fill="currentColor"/>',
    scissors: '<circle cx="6.5" cy="7" r="2.5"/><circle cx="6.5" cy="17" r="2.5"/><path d="M8.6 8.4 20 17M8.6 15.6 20 7"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    chev: '<path d="M9 6l6 6-6 6"/>',
    warn: '<path d="M12 4 2.8 19.5h18.4zM12 10v4.5M12 17.2v.3"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.3"/>',
    sun: '<circle cx="12" cy="12" r="3.6"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
    refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5M19.5 4.5v4h-4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.500 5.500"/>',
    star: '<path d="M12 3.800l2.600 5.300 5.800.8-4.200 4.100 1 5.800-5.200-2.700-5.200 2.700 1-5.800-4.200-4.100 5.800-.8z"/>',
    file: '<path d="M7 3.5h7l4 4V20.500H7zM14 3.500V8h4"/><path d="M12 11.500v5M9.8 14.500l2.2 2.2 2.2-2.2"/>',
    paste: '<rect x="5.5" y="5" width="13" height="15.5" rx="2"/><path d="M9 5V3.500h6V5M9 11h6M9 15h4"/>',
    trash: '<path d="M5 7h14M9.5 7V4.500h5V7M7 7l.8 12.500h8.400L17 7"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    pause: '<path d="M9 6v12M15 6v12"/>',
    flask: '<path d="M9.5 3.500h5M10.5 3.500v6L5 19a1 1 0 0 0 .9 1.500h12.200A1 1 0 0 0 19 19l-5.5-9.500v-6"/>',
    shield: '<path d="M12 3.5 5 6v5.500c0 4.2 3 7.4 7 9 4-1.6 7-4.8 7-9V6z"/>',
    moon: '<path d="M19.5 14.500A8 8 0 0 1 9.5 4.500a8 8 0 1 0 10 10z"/>',
    minus: '<path d="M6 12h12"/>',
    expand: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>',
    candle: '<path d="M7 3.500v3M7 17.500v3M17 6.500v3M17 17.500v3"/><rect x="5" y="6.500" width="4" height="11" rx=".6"/><rect x="15" y="9.500" width="4" height="8" rx=".6"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>',
    reset: '<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4.5 4.5v4h4"/>',
    layers: '<path d="M4 8l8-4 8 4-8 4zM4 12.500l8 4 8-4M4 16.500l8 4 8-4"/>',
    bot: '<rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 3v4M9 12h.01M15 12h.01M9 16h6"/>',
    funds: '<circle cx="12" cy="12" r="8"/><path d="M12 4v8l6 4"/>',
    money: '<path d="M3 17l5-5 4 3 8-8"/><path d="M15 7h5v5"/><path d="M3 21h18"/>',
    logo: '<path d="M3 17.500l5-6 4 3.5 8.5-10" stroke="#4B8BF5" stroke-width="2.4"/><path d="M15.5 5h5v5" stroke="#4B8BF5" stroke-width="2.4"/><path d="M3 21h18" stroke="#34373C" stroke-width="2"/>'
  };
  function ic(name) { return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + (IC[name] || IC.info) + '</svg>'; }

  /* ---------- small shared pieces ---------- */
  function tag(kind, label, icon) {
    return '<span class="tag ' + kind + (icon ? '' : ' plain') + '">' + (icon ? ic(icon) : '') + esc(label) + '</span>';
  }
  function symBtn(sym, name) {
    var x = T(sym).trim();
    if (!x) return '<b>' + DASH + '</b>';
    return '<button type="button" class="symbtn" data-c="stock" data-id="' + esc(x) + '"' + (T(name).trim() ? ' data-name="' + esc(T(name).trim()) + '"' : '') + ' aria-label="Open ' + esc(x) + '"><b>' + esc(x) + '</b>' + ic('chart') + '</button>';
  }
  function btn(cmd, id, label, cls, o) {
    o = o || {};
    var dis = o.disabled || o.busy;
    return '<button type="button" class="btn ' + (cls || '') + '" data-c="' + cmd + '"' + (id != null ? ' data-id="' + esc(id) + '"' : '') +
      (dis ? ' disabled' : '') + '>' + (o.busy ? '<span class="spin"></span>' : (o.icon ? ic(o.icon) : '')) + esc(label) + '</button>';
  }
  function reasonsBlock(key, list, ui, label) {
    var r = texts(list);
    if (!r.length) return '';
    var on = !!O(ui.expanded)[key];
    var h = '<button type="button" class="more' + (on ? ' on' : '') + '" data-c="toggle" data-id="' + esc(key) + '" aria-expanded="' + on + '">' +
      ic('chev') + esc(label || 'Why') + ' (' + r.length + ')</button>';
    if (on) h += '<ul class="reasons">' + r.slice(0, 12).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    return h;
  }
  /* (i) toggle + its caption: explainer copy sits one tap away instead of on the screen (app.js 'info' flips it in place) */
  function iOn(ui, key) { return !!O(O(ui).expanded)['i:' + key]; }
  function ib(key, ui, label) {
    var on = iOn(ui, key);
    return '<button type="button" class="ib' + (on ? ' on' : '') + '" data-c="info" data-id="' + esc(key) + '" aria-expanded="' + on + '" aria-label="' + esc(label || 'What this means') + '">' + ic('info') + '</button>';
  }
  function icap(key, text, ui, isHtml) {
    var t = isHtml ? T(text) : esc(T(text).trim());
    if (!t) return '';
    return '<p class="icap" data-i="' + esc(key) + '"' + (iOn(ui, key) ? '' : ' hidden') + '>' + t + '</p>';
  }
  /* section header: title (trusted html), optional count, (i) caption, right-hand slot */
  function sech(title, o, ui) {
    o = o || {};
    var hasCnt = o.cnt !== undefined && o.cnt !== null && o.cnt !== '';
    return '<div class="sec' + (o.cls ? ' ' + o.cls : '') + '"' + (o.id ? ' id="' + o.id + '"' : '') + '><h2>' + title + '</h2>' + (hasCnt ? '<span class="cnt">' + o.cnt + '</span>' : '') +
      (o.info ? ib(o.info[0], ui, o.info[2]) : '') + '<span class="sp"></span>' + (o.right || '') + '</div>' + (o.info ? icap(o.info[0], o.info[1], ui) : '');
  }
  /* page title row for data screens (Money, Funds): title, freshness, (i), refresh */
  function pageHead(title, sub, key, info, cmd, loading, ui) {
    return '<div class="phead"><div class="pt"><h1>' + esc(title) + '</h1><span class="ps">' + sub + '</span></div>' + ib(key, ui, 'About ' + title) +
      '<button type="button" class="iconbtn" data-c="' + cmd + '" aria-label="Refresh ' + esc(title) + '"' + (loading ? ' disabled' : '') + '>' + (loading ? '<span class="spin"></span>' : ic('refresh')) + '</button></div>' + icap(key, info, ui);
  }
  function progress(busy) {
    var b = O(busy), p = N(b.pct);
    var indet = p === null;
    if (!indet) p = Math.max(0, Math.min(100, p));
    return '<div class="prog"><div class="pl"><span>' + tx(b.label, 'Working…') + '</span><span class="num">' + (indet ? '' : Math.round(p) + '%') + '</span></div>' +
      '<div class="pb' + (indet ? ' indet' : '') + '"><i' + (indet ? '' : ' style="width:' + p + '%"') + '></i></div></div>';
  }
  function isBusy(S) { return !!(S.busy && typeof S.busy === 'object'); }
  function pend(ui, k) { return !!O(ui.pending)[k]; }

  var VERDICT = {
    SELL: { cls: 'sell', icon: 'down', label: 'SELL', rank: 0 },
    TRIM: { cls: 'trim', icon: 'scissors', label: 'TRIM', rank: 1 },
    WATCH: { cls: 'watch', icon: 'eye', label: 'WATCH', rank: 2 },
    HOLD: { cls: 'hold', icon: 'check', label: 'HOLD', rank: 3 }
  };
  var TACT = {
    EXIT: { cls: 'sell', icon: 'down', label: 'EXIT NOW', rank: 0 },
    TIME_EXIT: { cls: 'sell', icon: 'clock', label: 'TIME EXIT', rank: 1 },
    BOOK_HALF: { cls: 'trim', icon: 'half', label: 'BOOK HALF', rank: 2 },
    HOLD: { cls: 'hold', icon: 'check', label: 'HOLD', rank: 3 }
  };
  var SVERD = {
    LIVE: { cls: 'live', icon: 'check', label: 'LIVE' },
    PAUSED: { cls: 'paused', icon: 'pause', label: 'PAUSED' },
    UNTESTED: { cls: 'untested', icon: 'flask', label: 'UNTESTED' }
  };

  /* ---------- derived lists ---------- */
  function openTrades(S) { return A(S.trades).filter(function (t) { return t.status === 'OPEN'; }); }
  function newSignals(S) { return A(S.signals).filter(function (g) { return g.status === 'NEW'; }); }
  function sortedHoldings(S, key) {
    var num = function (v) { var n = N(v); return n === null ? -Infinity : n; };
    if (key === 'pnl' || key === 'value' || key === 'day' || key === 'strength') {
      var f = key === 'pnl' ? 'pnlPct' : key === 'value' ? 'valueRs' : key === 'strength' ? 'strength' : 'dayChgPct';
      return A(S.holdings).map(function (h, i) { return { h: h, i: i }; }).sort(function (a, b) {
        var na = a.h.dataOk === false ? -Infinity : num(a.h[f]), nb = b.h.dataOk === false ? -Infinity : num(b.h[f]);
        return (nb > na ? 1 : nb < na ? -1 : 0) || a.i - b.i;
      }).map(function (x) { return x.h; });
    }
    return A(S.holdings).map(function (h, i) { return { h: h, i: i }; }).sort(function (a, b) {
      var ra = a.h.dataOk === false ? 4 : (VERDICT[a.h.verdict] ? VERDICT[a.h.verdict].rank : 3.5);
      var rb = b.h.dataOk === false ? 4 : (VERDICT[b.h.verdict] ? VERDICT[b.h.verdict].rank : 3.5);
      return ra - rb || a.i - b.i;
    }).map(function (x) { return x.h; });
  }
  function actItems(S) {
    var out = [];
    openTrades(S).filter(function (t) { return t.action === 'EXIT' || t.action === 'TIME_EXIT' || t.action === 'BOOK_HALF'; })
      .map(function (t, i) { return { t: t, i: i }; })
      .sort(function (a, b) { return TACT[a.t.action].rank - TACT[b.t.action].rank || a.i - b.i; })
      .forEach(function (x) { out.push({ type: 'trade', it: x.t }); });
    ['SELL', 'TRIM'].forEach(function (v) {
      A(S.holdings).forEach(function (h) { if (h.verdict === v && h.dataOk !== false) out.push({ type: 'holding', it: h }); });
    });
    hitTargets(S).forEach(function (t) { out.push({ type: 'target', it: t }); });
    newSignals(S).forEach(function (g) { out.push({ type: 'signal', it: g }); });
    return out;
  }
  function counts(S) {
    var items = actItems(S), c = { sell: 0, buy: 0, tgt: 0, tradeActs: 0, holdActs: 0 };
    items.forEach(function (x) {
      if (x.type === 'target') c.tgt++;
      else if (x.type === 'signal') c.buy++; else { c.sell++; if (x.type === 'trade') c.tradeActs++; else c.holdActs++; }
    });
    return c;
  }
  function deviceIssues(dev) {
    if (!dev || typeof dev !== 'object') return [];
    var out = [];
    if (dev.notifications !== true) out.push('notifications');
    if (dev.batteryUnrestricted !== true) out.push('battery');
    if (dev.exactAlarms !== true) out.push('alarms');
    return out;
  }
  function buyStatus(S, now) {
    var st = A(S.strategies);
    var live = st.filter(function (s) { return s.verdict === 'LIVE'; }).length;
    var tested = st.filter(function (s) { return s.verdict === 'LIVE' || s.verdict === 'PAUSED'; }).length;
    if (!live && !tested) return { kind: 'untested', icon: 'flask', title: 'Strategies are not tested yet',
      text: 'Buy ideas start only after a strategy passes its test on past prices. Run the test once from Strategies; it takes a few minutes.',
      short: 'No buy ideas yet: strategies have not been tested.', link: 'Open Strategies' };
    if (!live) return { kind: 'paused', icon: 'pause', title: 'All strategies are paused',
      text: 'None of them made money after charges in the latest test, so no new buy ideas are being sent. Exit calls and portfolio checks keep running.',
      short: 'No new buys: all strategies are paused after their latest test.', link: 'See why in Strategies' };
    if (S.marketOpen === false) {
      var nx = ts(S.nextScanAt) !== null && ts(now) !== null && ts(S.nextScanAt) > ts(now) ? ' Next scan ' + upcoming(ts(S.nextScanAt), ts(now)) + '.' : '';
      return { kind: 'closed', icon: 'moon', title: 'Market is closed',
        text: (T(S.marketNote).trim() ? T(S.marketNote).trim() + '. ' : '') + 'Nothing to act on until it reopens.' + nx,
        short: 'Market is closed. Buy ideas resume on the next trading day.' };
    }
    var liveNames = st.filter(function (s) { return s.verdict === 'LIVE'; }).map(function (s) { return T(s.label).trim(); }).filter(Boolean);
    var rare = liveNames.length === 1 && /sell-off/i.test(liveNames[0]);
    return { kind: 'waiting', icon: 'clock', title: 'Nothing to act on right now',
      text: (rare ? 'The one rule that passed its test (' + liveNames[0] + ') only buys during market-wide sell-offs, a few weeks a year. ' : '') +
        'Buy and test ideas are checked around 2:45 pm, when the day\'s price bar is nearly complete. Exits and your portfolio are checked every 15 minutes.',
      short: rare ? 'No buy calls: the sell-off bounce rule is waiting for a market-wide sell-off. Test ideas come around 2:45 pm.' : 'No buy ideas right now. They usually arrive around 2:45 pm.' };
  }

  /* ---------- header + tab bar ---------- */
  function header(S, ui) {
    var open = S.marketOpen === true, closed = S.marketOpen === false;
    var note = T(S.marketNote).trim() || (open ? 'Market open' : closed ? 'Market closed' : 'Market status unknown');
    var parts = note.split(' \u00b7 '); /* header keeps status (line 1) + time (line 2); the rest is shown on Today */
    var issues = deviceIssues(ui.device).length;
    var h = '<div class="topbar"><div class="brand">' + ic('logo') + '<span>SwingEdge</span></div>' +
      '<div class="mkt ' + (open ? 'open' : closed ? 'closed' : '') + '"><i class="dot"></i><span class="mt"><b class="clip">' + esc(parts[0]) + '</b>' + (parts[1] ? '<small class="clip">' + esc(parts[1]) + '</small>' : '') + '</span></div>' +
      '<button type="button" class="iconbtn" data-c="search" aria-label="Search stocks">' + ic('search') + '</button>' +
      '<button type="button" class="iconbtn' + (ui.tab === 'alerts' ? ' on' : '') + '" data-c="tab" data-id="alerts" aria-label="Alerts"' + (ui.tab === 'alerts' ? ' aria-current="page"' : '') + '>' + ic('alerts') + '</button>' +
      '<button type="button" class="iconbtn" data-c="settings" aria-label="Settings' + (issues ? ', phone setup needs attention' : '') + '">' + ic('gear') + (issues ? '<i class="pip"></i>' : '') + '</button></div>';
    if (isBusy(S)) {
      var p = N(S.busy.pct);
      h += '<div class="busyline' + (p === null ? ' indet' : '') + '"><i' + (p === null ? '' : ' style="width:' + Math.max(0, Math.min(100, p)) + '%"') + '></i></div>';
    }
    return h;
  }
  var TABS = [['today', 'Today'], ['calls', 'Calls'], ['setups', 'Setups'], ['markets', 'Markets'], ['portfolio', 'Portfolio'], ['fno', 'F&O']];
  function tabbar(S, ui) {
    var c = counts(S);
    return TABS.map(function (t) {
      var dot = (t[0] === 'today' && (c.sell + c.buy + c.tgt) > 0) || (t[0] === 'portfolio' && (c.holdActs + c.tradeActs) > 0);
      var on = ui.tab === t[0] || (t[0] === 'portfolio' && ui.tab === 'trades') || (t[0] === 'markets' && ui.tab === 'funds');
      return '<button type="button" class="tab' + (on ? ' on' : '') + '" data-c="tab" data-id="' + t[0] + '"' + (on ? ' aria-current="page"' : '') + '>' +
        ic(t[0] === 'fno' ? 'chart' : t[0]) + '<span>' + esc(t[1]) + '</span>' + (dot ? '<i class="tdot" aria-label="Needs action"></i>' : '') + '</button>';
    }).join('');
  }

  /* ---------- Today ---------- */
  /* ---------- in-app update (Updater.kt) ---------- */
  function updNotes(u) { return texts(T(u.notes).split('\n')).map(function (x) { return x.replace(/^[-*]\s*/, '').trim(); }).filter(function (x) { return x; }).slice(0, 5); }
  function updRow(ui) {
    var u = O(ui.upd), cur = N(u.current), lat = N(u.latest);
    if (u.dl) {
      var pct = N(u.pct);
      return '<div class="brow"><div><b>Downloading build ' + (lat || '') + '</b><span class="mut num">' + (pct !== null && pct >= 0 ? pct + '% · ' : '') + (N(u.got) ? (N(u.got) / 1048576).toFixed(1) + ' of ' + (N(u.total) / 1048576).toFixed(1) + ' MB' : 'starting…') + '</span></div></div>' +
        '<div class="updbar"><i style="width:' + Math.max(2, Math.min(100, pct || 0)) + '%"></i></div>';
    }
    if (u.available) {
      var nl = updNotes(u);
      return '<div class="brow"><div><b>Update ready · build ' + lat + '</b><span class="mut">You have build ' + (cur || '?') + (N(u.sizeMb) ? ' · ' + N(u.sizeMb) + ' MB' : '') + '</span></div></div>' +
        (nl.length ? '<ul class="updn">' + nl.map(function (x) { return '<li>' + esc(x.length > 90 ? x.slice(0, 88) + '…' : x) + '</li>'; }).join('') + '</ul>' : '') +
        (T(u.error) ? '<p class="formerr">' + esc(T(u.error)) + '</p>' : '') +
        '<div class="btns">' + btn('upd-go', null, 'Update now', 'sm', { icon: 'dl' }) + (u.needPermission ? btn('upd-perm', null, 'Allow installs', 'sm ghost', {}) : '') + '</div>';
    }
    return '<div class="brow"><div><b>SwingEdge' + (cur ? ' · build ' + cur : '') + '</b><span class="mut">' + (T(u.error) ? esc(T(u.error)) : u.checked ? 'You have the latest build.' : 'Updates install from here, no GitHub needed.') + '</span></div></div>' +
      '<div class="btns">' + btn('upd-check', null, 'Check for updates', 'sm ghost', { busy: !!u.checking }) + '</div>';
  }
  function updBanner(ui) {
    var u = O(ui.upd);
    if (!(u.available || u.dl) || ui.updHidden) return '';
    if (u.dl) return '<div class="banner upd"><div class="bh">' + ic('dl') + '<div class="bt"><b>Downloading update</b><span class="num">' + (N(u.pct) >= 0 ? N(u.pct) + '%' : 'starting…') + '</span></div></div><div class="updbar"><i style="width:' + Math.max(2, N(u.pct) || 0) + '%"></i></div></div>';
    return '<div class="banner upd"><div class="bh">' + ic('dl') + '<div class="bt"><b>New version · build ' + N(u.latest) + '</b><span>' + esc(updNotes(u)[0] || 'Tap Update; Android asks you to confirm.') + '</span></div>' +
      '<button type="button" class="x" data-c="upd-hide" aria-label="Later">' + ic('x') + '</button></div>' +
      '<div class="btns">' + btn('upd-go', null, 'Update now', 'sm', {}) + '</div></div>';
  }
  function banner(ui) {
    return updBanner(ui) + phoneBanner(ui);
  }
  function phoneBanner(ui) {
    var iss = deviceIssues(ui.device);
    if (!iss.length || ui.bannerDismissed) return '';
    return '<div class="banner line"><button type="button" class="bl" data-c="settings">' + ic('warn') + '<span>Alerts may not reach you · ' + iss.length + ' phone setting' + (iss.length > 1 ? 's' : '') + ' to fix</span><span class="lnk">Fix</span></button>' +
      '<button type="button" class="x" data-c="dismiss-banner" aria-label="Hide this">' + ic('x') + '</button></div>';
  }
  function statusPanel(S, ui, now) {
    var r = O(S.regime), lab = T(r.label).trim().toUpperCase();
    var rc = lab === 'BULL' ? 'bull' : lab === 'BEAR' ? 'bear' : 'neutral';
    var ri = lab === 'BULL' ? 'up' : lab === 'BEAR' ? 'down' : 'minus';
    var busy = isBusy(S), scanning = pend(ui, 'scanNow');
    var chg = N(r.niftyChgPct);
    var h = '<div class="status"><div class="r1"><span class="nifty"><span class="nl">Nifty 50</span><b class="num">' + pxBare(r.niftyLtp) + '</b><span class="num ' + tone(chg) + '">' + pc(chg, true, true) + '</span></span>' +
      '<span class="regime ' + rc + '" title="Market trend">' + ic(ri) + '<span>' + (lab ? esc(lab.charAt(0) + lab.slice(1).toLowerCase()) : 'No trend') + '</span></span>' +
      (T(r.note).trim() ? ib('regime', ui, 'About the market trend') : '') + '</div>';
    if (T(r.note).trim()) h += icap('regime', T(r.note).trim().replace(/\b(\d+)\s*&\s*(\d+)\s*DMA\b/g, '$1- & $2-day averages').replace(/\bDMA\b/g, 'day average'), ui);
    var last = ts(S.lastScanAt), next = ts(S.nextScanAt);
    var a = last !== null ? 'Scanned <b>' + esc(rel(last, now)) + '</b>' : '<b>Not scanned yet</b>';
    var nx = next !== null && next > now ? 'Next ' + esc(upcoming(next, now)) : '';
    var stt = T(S.lastScanStatus).trim();
    if (last === null && (!stt || /^not scanned/i.test(stt))) stt = nx ? '' : 'Tap Scan now to run the first scan';
    h += '<div class="r2"><div class="scan"><div class="a">' + a + (nx ? ' · ' + nx : '') + '</div>' + (stt ? '<div class="b">' + esc(stt) + '</div>' : '') + '</div>' +
      btn('scan', null, busy || scanning ? 'Working' : 'Scan now', 'sm ghost', { busy: busy || scanning, icon: 'refresh' }) + '</div>';
    if (busy) h += progress(S.busy);
    return h + '</div>';
  }
  function glance(S) {
    var c = counts(S), p = O(S.portfolio), hasH = A(S.holdings).length > 0;
    var day = N(p.dayPnlRs);
    return '<div class="glance">' +
      '<button type="button" class="g" data-c="jump" data-id="first-sell"' + (c.sell ? '' : ' disabled') + '><div class="k ' + (c.sell ? 'down' : '') + '">' + ic('down') + 'To sell</div><div class="v ' + (c.sell ? 'down' : 'z') + '">' + c.sell + '</div></button>' +
      '<button type="button" class="g" data-c="jump" data-id="first-buy"' + (c.buy ? '' : ' disabled') + '><div class="k ' + (c.buy ? 'up' : '') + '">' + ic('up') + 'To buy</div><div class="v ' + (c.buy ? 'up' : 'z') + '">' + c.buy + '</div></button>' +
      '<button type="button" class="g wide" data-c="tab" data-id="portfolio"><div class="k">Portfolio today</div>' +
      (hasH ? '<div class="v s ' + tone(day) + '">' + rs(day, true) + '</div><div class="d">Overall ' + pc(p.pnlPct, true) + '</div>'
        : '<div class="v s z">' + DASH + '</div><div class="d">Add your holdings</div>') +
      '</button></div>';
  }
  function edgeLine(e) {
    e = O(e);
    var n = N(e.n);
    if (n === null || n <= 0) return '<div class="edge none">' + ic('info') + '<span>No tested track record available for this idea. Treat it with extra care.</span></div>';
    return '<div class="edge">' + ic('flask') + '<span>Tested: <b>' + cnt(n) + ' trades</b> · <b>' + pc(e.winPct) + ' won</b> · <b>' + pc(e.avgPct, true) + '</b> avg after charges' +
      (N(e.pf) !== null && N(e.pf) > 0 ? ' · ₹' + (Math.round(N(e.pf) * 100) / 100 > 99 ? '>99' : (Math.round(N(e.pf) * 100) / 100)) + ' won per ₹1 lost' : '') + '</span></div>';
  }
  function rrBar(g) {
    var risk = N(g.riskRs), rew = N(g.rewardRs);
    if (risk === null || rew === null || risk <= 0 || rew <= 0) {
      return '<div class="rr"><div class="lab"><span>Risk <b class="down">' + (risk !== null && risk > 0 ? rs(risk) : DASH) + '</b></span><span>Gain at target 2 <b class="up">' + (rew !== null && rew > 0 ? rs(rew) : DASH) + '</b></span></div></div>';
    }
    var rp = Math.max(8, Math.min(92, risk / (risk + rew) * 100));
    var ratio = rew / risk;
    return '<div class="rr"><div class="bar" role="img" aria-label="Risk versus reward"><i class="r" style="width:' + rp.toFixed(1) + '%"></i><i class="w" style="width:' + (100 - rp).toFixed(1) + '%"></i></div>' +
      '<div class="lab"><span>Risk <b class="down">' + rs(risk) + '</b></span><span>Gain at target 2 <b class="up">' + rs(rew) + '</b> <span class="num mut">1 : ' + (ratio > 99 ? '>99' : ratio.toFixed(1)) + '</span></span></div></div>';
  }
  function signalCard(g, ui, now) {
    var id = T(g.id), busyTake = pend(ui, 'takeTrade:' + id), busySkip = pend(ui, 'skipSignal:' + id);
    var e1 = px(g.entry), e2 = px(g.entryMax);
    var zone = e1 === DASH && e2 === DASH ? DASH : (e2 === DASH || e2 === e1 ? e1 : e1 + ' – ' + pxBare(g.entryMax));
    var vt = ts(g.validTill), hold = N(g.holdDays);
    var facts = '<span><b>' + qtyStr(g.qty) + '</b> shares</span><span>Invest <b>' + rs(g.investRs) + '</b></span>' +
      '<span>Hold up to <b>' + (hold !== null && hold > 0 ? cnt(hold) : DASH) + '</b> days</span>';
    if (vt !== null) facts += vt > now ? '<span>Valid till <b>' + hm(vt) + '</b></span>' : '<span class="mut">Validity passed ' + esc(rel(vt, now)) + '</span>';
    var exp = /^EXPERIMENTAL/i.test(T(g.strategyLabel)); /* strategy failed its test: shown as a paper idea, not a buy call */
    return '<article class="card rail ' + (exp ? 'k-trim' : 'k-buy') + '"><div class="cb">' +
      '<div class="hd"><div class="who"><div class="sym">' + (exp ? tag('trim', 'TEST IDEA') : tag('buy', 'BUY', 'up')) + symBtn(g.sym, g.name) + '</div>' +
      '<div class="sub">' + tx(g.name, '') + (T(g.name).trim() && T(g.strategyLabel).trim() ? ' · ' : '') + tx(g.strategyLabel, '') + '</div></div>' +
      '<div class="px"><div class="ltp">' + px(g.ltp) + '</div><div class="ltpl">last price</div></div></div>' +
      '<div class="zone"><span class="k">Buy between</span><span class="v">' + zone + '</span></div>' +
      '<div class="lv"><div><div class="k">Stop-loss</div><div class="v down">' + pxBare(g.sl) + '</div></div>' +
      '<div><div class="k">Target 1</div><div class="v">' + pxBare(g.t1) + '</div></div>' +
      '<div><div class="k">Target 2</div><div class="v">' + pxBare(g.t2) + '</div></div></div>' +
      '<div class="facts">' + facts + '</div>' +
      rrBar(g) + edgeLine(g.edge) +
      reasonsBlock('sig:' + id, g.reasons, ui, 'Why this stock') +
      '<div class="btns">' + btn('take', id, exp ? 'I bought it anyway' : 'I bought it', (exp ? '' : 'pri ') + 'grow', { disabled: !id || busySkip, busy: busyTake, icon: 'check' }) +
      btn('skip', id, 'Skip', 'ghost', { disabled: !id || busyTake, busy: busySkip }) + '</div>' +
      '</div></article>';
  }
  function tradeActCard(t, ui) {
    var a = TACT[t.action] || TACT.HOLD, id = T(t.id);
    var exit = t.action === 'EXIT' || t.action === 'TIME_EXIT';
    return '<article class="card rail k-' + (a.cls === 'sell' ? 'sell' : 'trim') + '"><div class="cb">' +
      '<div class="hd"><div class="who"><div class="sym">' + tag(a.cls, a.label, a.icon) + symBtn(t.sym, t.name) + '</div>' +
      '<div class="sub">Your trade · ' + qtyStr(t.qty) + ' shares at ' + px(t.entry) + '</div></div>' +
      '<div class="px"><div class="ltp">' + px(t.ltp) + '</div><div class="ltpl num ' + tone(t.pnlRs) + '">' + rs(t.pnlRs, true) + ' (' + pc(t.pnlPct, true) + ')</div></div></div>' +
      '<div class="note">' + tx(t.actionNote, exit ? 'Sell this position now.' : 'Target 1 reached. Sell half and hold the rest.') + '</div>' +
      '<div class="btns">' + (exit ? btn('close', id, 'Close trade', 'dan grow', { disabled: !id, busy: pend(ui, 'closeTrade:' + id) }) : '') +
      btn('tab', 'trades', 'See trade', exit ? 'ghost' : 'grow') + '</div>' +
      '</div></article>';
  }
  function holdingActCard(h, ui) {
    var v = VERDICT[h.verdict] || VERDICT.HOLD, sym = T(h.sym);
    var sell = h.verdict === 'SELL';
    var facts = '<span><b>' + qtyStr(h.qty) + '</b> shares</span><span>Value <b>' + rs(h.valueRs) + '</b></span>';
    if (N(h.bookAt) > 0) facts += '<span>Book near <b>' + px(h.bookAt) + '</b></span>';
    if (N(h.stop) > 0) facts += '<span>Stop <b>' + px(h.stop) + '</b></span>';
    return '<article class="card rail k-' + v.cls + '"><div class="cb">' +
      '<div class="hd"><div class="who"><div class="sym">' + tag(v.cls, v.label, v.icon) + symBtn(h.sym, h.name) + '</div>' +
      '<div class="sub">Your holding' + (T(h.name).trim() ? ' · ' + esc(T(h.name).trim()) : '') + '</div></div>' +
      '<div class="px"><div class="ltp">' + px(h.ltp) + '</div><div class="ltpl num ' + tone(h.pnlRs) + '">' + rs(h.pnlRs, true) + ' (' + pc(h.pnlPct, true) + ')</div></div></div>' +
      '<div class="note">' + tx(h.headline, sell ? 'The checks say sell this holding.' : 'The checks say reduce this holding.') + '</div>' +
      '<div class="facts">' + facts + '</div>' +
      reasonsBlock('act-hold:' + sym, h.reasons, ui, 'Why') +
      '<div class="btns">' + (sell ? btn('sold', sym, 'I sold it', 'dan grow', { disabled: !sym, busy: pend(ui, 'removeHolding:' + sym) }) : '') +
      btn('tab', 'portfolio', 'See in portfolio', sell ? 'ghost' : 'grow') + '</div>' +
      '</div></article>';
  }
  function hintLine(bs) {
    return '<div class="hint hintpad">' + ic(bs.icon) + '<span class="t">' + esc(bs.short) +
      (bs.link ? ' <button type="button" class="linkbtn" data-c="strategies">' + esc(bs.link) + '</button>' : '') + '</span></div>';
  }
  function plan(S, items, bs) {
    var hs = A(S.holdings).filter(function (x) { return x.dataOk !== false; });
    var sells = 0, exits = 0, buys = 0, tests = 0, tgts = 0;
    items.forEach(function (x) {
      if (x.type === 'trade') exits++; else if (x.type === 'holding') sells++; else if (x.type === 'target') tgts++;
      else if (/^EXPERIMENTAL/i.test(T(x.it.strategyLabel))) tests++; else buys++;
    });
    var li = [];
    if (exits) li.push(['down', 'sell', 'Act on ' + exits + ' open trade' + (exits > 1 ? 's' : '') + ' (exit or book)']);
    if (sells) li.push(['down', 'sell', sells + ' holding' + (sells > 1 ? 's' : '') + ' flagged to sell or trim']);
    if (tgts) li.push(['target', 'trim', tgts + ' price target' + (tgts > 1 ? 's' : '') + ' you set ' + (tgts > 1 ? 'were' : 'was') + ' reached']);
    if (buys) li.push(['up', 'buy', buys + ' buy call' + (buys > 1 ? 's' : '') + ' from a rule that passed its test']);
    if (tests) li.push(['flask', 'trim', tests + ' test idea' + (tests > 1 ? 's' : '') + ' (unproven rule, paper-tracked)']);
    if (!exits && !sells && !tgts) li.push(['check', 'ok', hs.length ? 'Nothing to sell: no holding is flagged' : 'Add your holdings to get sell calls']);
    if (!buys && !tests) li.push(['clock', 'mut', bs.short]);
    var weak = hs.filter(function (x) { return x.verdict === 'WATCH'; }).length;
    if (weak) li.push(['info', 'mut', weak + ' holding' + (weak > 1 ? 's are' : ' is') + ' weak (on watch), no action yet']);
    return '<div class="plan"><div class="pk">Today\'s plan</div><ul>' + li.map(function (x) {
      return '<li class="' + x[1] + '">' + ic(x[0]) + '<span>' + esc(x[2]) + '</span></li>';
    }).join('') + '</ul></div>';
  }
  function movers(S) {
    var hs = A(S.holdings).filter(function (x) { return x.dataOk !== false && N(x.dayChgPct) !== null && N(x.ltp) > 0; });
    if (hs.length < 2) return '';
    hs = hs.slice().sort(function (a, b) { return N(b.dayChgPct) - N(a.dayChgPct); });
    var pick = hs.length <= 6 ? hs : hs.slice(0, 3).concat(hs.slice(-3));
    return '<div class="sec"><h2>Your holdings today</h2></div><div class="card mv">' + pick.map(function (x) {
      return '<button type="button" class="mvr" data-c="stock" data-id="' + esc(T(x.sym)) + '" data-name="' + esc(T(x.name)) + '"><b>' + tx(x.sym) + '</b><span class="num">' + px(x.ltp) + '</span><span class="num ' + tone(x.dayChgPct) + '">' + pc(x.dayChgPct, true, true) + '</span></button>';
    }).join('') + '</div>';
  }
  function watchItems(S) { return A(S.watch).filter(function (x) { return T(x.sym).trim() && N(x.ltp) > 0; }); }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function barDayText(v) {
    var n = N(v);
    if (n === null || n < 20000101 || n > 99991231) return '';
    var m = Math.floor(n / 100) % 100, d = n % 100;
    return m >= 1 && m <= 12 && d >= 1 && d <= 31 ? d + ' ' + MON[m - 1] : '';
  }
  function spark(arr, up) {
    var v = (Array.isArray(arr) ? arr : []).map(N).filter(function (x) { return x !== null && x > 0; });
    if (v.length < 5) return '<span class="spk"></span>';
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), W = 72, H = 28, pts = [], i;
    if (!(hi > lo)) hi = lo + 1;
    for (i = 0; i < v.length; i++) pts.push((i / (v.length - 1) * W).toFixed(1) + ',' + (H - 2 - (v[i] - lo) / (hi - lo) * (H - 4)).toFixed(1));
    return '<svg class="spk ' + (up ? 'u' : 'd') + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><polyline points="' + pts.join(' ') + '"/></svg>';
  }
  function watchList(S) {
    var ws = watchItems(S), n0 = ws.filter(function (x) { return N(x.daysSince) === 0; }).length;
    return '<button type="button" class="card golink" data-c="tab" data-id="setups">' + ic('setups') +
      '<span class="gt"><b>EMA setups</b><span>' + (ws.length ? (n0 ? n0 + ' crossed on the latest bar' : 'None on the latest bar') + (ws.length > n0 ? ' · ' + (ws.length - n0) + ' in the 2 days before' : '') : 'No fresh 10/20 EMA cross right now') + '</span></span>' + ic('chev') + '</button>';
  }
  function emaNum(v) { /* compact EMA value for tight grids: no rupee sign, no decimals above 1,000 */
    var n = N(v); if (n === null || n <= 0) return DASH;
    if (n >= 1e7) return big(n);
    return n >= 1000 ? grp(String(Math.round(n))) : pxNum(n);
  }
  var STACKTAG = { BULLISH: ['hold', 'BULLISH'], MIXED: ['trim', 'MIXED'], BEARISH: ['sell', 'BEARISH'] };
  function stackTag(label, icon) {
    var k = T(label).trim().toUpperCase(), m = STACKTAG[k];
    return m ? tag(m[0], m[1], icon) : (k ? tag('neutral', k.slice(0, 10)) : '');
  }
  function setupRow(x) {
    var sv = (Array.isArray(x.spark) ? x.spark : []).map(N), up = sv.length > 1 && sv[sv.length - 1] !== null && sv[0] !== null ? sv[sv.length - 1] >= sv[0] : true;
    var nm = T(x.name).trim(), sym = T(x.sym).trim();
    var ema = [['10', x.ema10], ['20', x.ema20], ['50', x.ema50], ['100', x.ema100], ['200', x.ema200]];
    return '<button type="button" class="srow" data-c="stock" data-id="' + esc(sym) + '" data-name="' + esc(nm) + '">' +
      '<span class="s1"><span class="wn"><b>' + esc(sym) + '</b><span class="ws">' + (nm && nm !== sym ? esc(nm) : '10 EMA ' + (N(x.gapPct) === null ? '' : Math.abs(N(x.gapPct)).toFixed(2) + '% ') + 'above 20 EMA') + '</span></span>' +
      spark(x.spark, up) + '<span class="sp"><span class="num">' + px(x.ltp) + '</span><span class="num ' + tone(x.dayChgPct) + '">' + pc(x.dayChgPct, true, true) + '</span></span></span>' +
      '<span class="s2 g5">' + ema.map(function (e) { return '<span><i>' + e[0] + ' EMA</i><b class="num">' + emaNum(e[1]) + '</b></span>'; }).join('') + '</span></button>';
  }

  /* ---------- My watchlist (top of the Setups tab) ---------- */
  function wrow(x, edit, ui) {
    var sym = T(x.sym).trim(); if (!sym) return '';
    var nm = T(x.name).trim(), ok = x.dataOk !== false;
    var sv = (Array.isArray(x.spark) ? x.spark : []).map(N), up = sv.length > 1 && sv[sv.length - 1] !== null && sv[0] !== null ? sv[sv.length - 1] >= sv[0] : true;
    var l2 = ok ? (T(x.crossText).trim() ? esc(T(x.crossText).trim()) : '<span class="mut">No 10/20 EMA reading yet</span>') : '<span class="mut">No data yet. It fills in after the next scan.</span>';
    var main = '<button type="button" class="srow wmain" data-c="stock" data-id="' + esc(sym) + '" data-name="' + esc(nm) + '">' +
      '<span class="s1"><span class="wn"><b>' + esc(sym) + '</b><span class="ws">' + (nm && nm !== sym ? esc(nm) : '&nbsp;') + '</span></span>' +
      (ok ? spark(x.spark, up) : '<span class="spk"></span>') +
      '<span class="sp"><span class="num">' + (ok ? px(x.ltp) : DASH) + '</span><span class="num ' + (ok ? tone(x.dayChgPct) : 'flat') + '">' + (ok ? pc(x.dayChgPct, true, true) : '') + '</span></span></span>' +
      '<span class="s2 wl2"><span class="wx clip">' + l2 + '</span>' + (ok ? stackTag(x.stack) : '') + '</span></button>';
    var rm = edit ? '<button type="button" class="wrm" data-c="watch-remove" data-id="' + esc(sym) + '" aria-label="Remove ' + esc(sym) + ' from watchlist"' + (pend(ui, 'removeWatch:' + sym) ? ' disabled' : '') + '>' + ic('trash') + '</button>' : '';
    return '<div class="wrow' + (edit ? ' ed' : '') + '">' + main + rm + '</div>';
  }
  function myWatchSection(S, ui) {
    var rows = A(S.myWatch).filter(function (x) { return T(x.sym).trim(); }), edit = ui.watchEdit === true && rows.length > 0;
    var h = '<div class="sec wsec"><h2>My watchlist</h2>' + (rows.length ? '<span class="cnt">' + rows.length + '</span>' : '') + '<span class="sp"></span>' +
      (rows.length ? '<button type="button" class="linkbtn" data-c="watch-edit">' + (edit ? 'Done' : 'Edit') + '</button>' : '') +
      (rows.length ? btn('search', null, 'Add stock', 'sm', { icon: 'plus' }) : '') + '</div>';
    if (!rows.length) {
      return h + '<div class="empty"><div class="ei">' + ic('star') + '</div><h3>Your watchlist is empty</h3>' +
        '<p>Search a stock and tap “Add to watchlist”. Each scan refreshes its price and trend.</p>' +
        '<div class="btns">' + btn('search', null, 'Find a stock', 'sm', { icon: 'search' }) + '</div></div>';
    }
    return h + '<div class="card mv">' + rows.map(function (x) { return wrow(x, edit, ui); }).join('') + '</div>';
  }
  /* ---------- Live scan (LiveScan.kt): a line on Today, a section on Setups. ui.liveScan = last liveScan reply, else S.liveScan ---------- */
  var LIVEK = { BREAKOUT: 'up', ZONE: 'up', TARGET: 'up', TARGET2: 'up', UC_NEAR: 'up', GAP_UP: 'up', BIG_UP: 'up', STOP: 'down', GAP_DOWN: 'down', LC_NEAR: 'down', BIG_DOWN: 'down' };
  function liveScanView(S, ui) {
    var r = O(ui.liveScan), L = N(r.at) && r.ok === true ? r : O(S.liveScan), mode = T(L.mode), tot = N(L.total) || 0, sw = N(L.swept) || 0;
    var brk = N(L.breakouts) || 0, inz = N(L.inZone) || 0, on = L.running === true;
    if (ui.tab === 'today') {
      if (!tot || (!on && !(N(L.events) > 0))) return '';
      return '<button type="button" class="card golink" data-c="tab" data-id="setups">' + ic('refresh') + '<span class="gt"><b>Live scan: ' + cnt(sw) + ' stocks · ' + cnt(brk) + ' breakout' + (brk === 1 ? '' : 's') + ' · ' + cnt(inz) + ' in buy zone</b><span>' +
        (on ? 'Updating now' : mode === 'paused' ? 'Paused while the screen is off' : 'Market closed') + (N(L.events) > 0 ? ' · ' + cnt(L.events) + ' events today' : '') + '</span></span>' + ic('chev') + '</button>';
    }
    var st = on ? (mode === 'background' ? 'background' : 'live') : mode === 'paused' ? 'paused' : 'closed';
    var h = sech('Live scan', { id: 'livescan', cnt: tot ? cnt(sw) + ' of ' + cnt(tot) : '', info: ['livescan', 'While the market is open the app checks every stock in last night’s scan against live prices: buy-zone entries, new 52-week highs on heavy volume, stops and targets, gaps over 3%, volume shocks and circuit limits. ' + T(L.source) + '. Alerts only for your holdings, watchlist and top-ranked ideas.', 'About the live scan'],
      right: '<span class="sr2">' + esc(st) + (ts(L.at) ? ' · ' + hm(L.at) : '') + '</span>' }, ui);
    if (!tot) return h + '<p class="none">Starts once the whole-market scan has downloaded and the market is open (9:15 am–3:30 pm).</p>';
    h += '<div class="hint hintpad"><span class="t"><span><b class="num up">' + cnt(brk) + '</b> breakouts</span> · <span><b class="num">' + cnt(inz) + '</b> in buy zone</span> · <span><b class="num">' + cnt(N(L.events) || 0) + '</b> events today</span>' +
      (N(L.lastSweepMs) > 0 ? ' · <span class="mut">full sweep ' + Math.round(N(L.lastSweepMs) / 1000) + ' s</span>' : '') + '</span></div>';
    var ev = A(Array.isArray(r.eventList) && N(r.at) ? r.eventList : L.latest).filter(function (x) { return T(x.sym).trim(); }).slice(0, ui.liveAll === true ? 60 : 8);
    h += ev.length ? '<div class="list">' + ev.map(function (x) {
      var k = LIVEK[T(x.kind)] || 'flat';
      return '<button type="button" class="lrow" data-c="stock" data-id="' + esc(T(x.sym)) + '" data-name="' + esc(T(x.name)) + '"><span class="l"><b>' + tx(x.sym) + (x.rel === true ? ' <i class="qt">yours</i>' : '') + '</b><small>' + tx(x.label || x.kind) + '</small></span>' +
        '<span class="r"><b class="num ' + k + '">' + px(x.price) + '</b><small class="num">' + (N(x.pct) !== null ? pc(x.pct, true, true) + ' · ' : '') + hm(x.at) + '</small></span></button>';
    }).join('') + '</div>' : '<p class="none">' + (on ? 'No events yet today. Rows appear here as they happen.' : 'No events today.') + '</p>';
    return h + '<div class="btns hintpad">' + (A(r.eventList).length > 8 ? '<button type="button" class="linkbtn" data-c="live-all">' + (ui.liveAll === true ? 'Show fewer' : 'All ' + A(r.eventList).length + ' events') + '</button>' : '') +
      btn('live-bg', null, 'Screen-off scanning: ' + (L.bg === true ? 'on' : 'off'), 'sm ghost', { busy: pend(ui, 'liveScanSet') }) + '</div>';
  }

  /* ---------- multi-factor rating (FactorModel.kt / rating.csv) ---------- */
  function ratTone(r) { r = N(r); return r === null ? 'mut' : r >= 80 ? 'up' : r <= 20 ? 'down' : 'mut'; }
  function ratBadge(r) { r = N(r); return '<span class="rbadge ' + ratTone(r) + '"><b class="num">' + (r === null ? DASH : Math.round(r)) + '</b></span>'; }
  function ratModelLine(m) {
    m = O(m); var lg = T(m.long) ? T(m.long) + ' ' : ''; if (!(N(m.oosDays) > 0)) return lg;
    var sp = N(m.oosSpreadPct), hit = N(m.oosHit);
    return lg + 'Last year (' + N(m.oosDays) + ' days): the top 10% returned ' + (N(m.oosTopPct) >= 0 ? '+' : '') + (N(m.oosTopPct) || 0).toFixed(2) + '% vs ' +
      (N(m.oosAllPct) >= 0 ? '+' : '') + (N(m.oosAllPct) || 0).toFixed(2) + '% for all stocks per ' + (N(m.h) || 10) + ' sessions (' + (sp >= 0 ? '+' : '') + (sp || 0).toFixed(2) + '%), beating the market on ' + Math.round(hit || 0) + '% of days.';
  }
  function ratRow(x) {
    x = O(x);
    var why = texts(x.plus).slice(0, 2).join(' · ');
    return '<button type="button" class="lrow rrow" data-c="stock" data-id="' + esc(T(x.sym)) + '" data-name="' + esc(T(x.name)) + '">' + ratBadge(x.rating) +
      '<span class="l"><b>' + tx(x.sym) + (x.fno === true ? ' <i class="qt">F&amp;O</i>' : '') + '</b><small>' + (why ? esc(why) : tx(x.sector, '')) + '</small></span>' +
      '<span class="r"><b class="num">' + px(x.close) + '</b><small class="num">#' + (N(x.rank) || DASH) + ' · 3M <span class="' + tone(x.r3m) + '">' + (N(x.r3m) === null ? DASH : pc(x.r3m, true)) + '</span></small></span></button>';
  }
  function ratedList(ui, f) {
    var r = O(ui.rat);
    if (r.ok !== true) return skCard('Top rated', 5);
    if (r.none === true) return '<div class="empty"><div class="ei">' + ic('clock') + '</div><h3>Ratings arrive tonight</h3><p>The rating job runs every evening after the market closes.</p></div>';
    var rows = A(r.rows).filter(function (x) { x = O(x); return (!f.fno || x.fno === true) && sfPriceOk(x.close, f.price); });
    var h = '<div class="sec sm"><span class="sp"></span>' + ib('ratl', ui, 'About the rating') + '</div>' + icap('ratl', 'Every liquid NSE stock (' + grp(String(N(O(r.meta).universe) || 0)) + ') rated 0–100 on ' + 'one fixed measure: steady momentum, the 6- and 12-month gain divided by how much the stock swings. ' + ratModelLine(r.meta), ui);
    if (!rows.length) return h + '<p class="none">Nothing matches these filters.</p>';
    var max = ui.sfMore === true ? rows.length : 30;
    h += '<div class="list">' + rows.slice(0, max).map(ratRow).join('') + '</div>';
    if (rows.length > max) h += '<div class="btns hintpad">' + btn('sf-more', null, 'Show all ' + rows.length, 'sm txt') + '</div>';
    h += '<details class="rfac"><summary>Factors and their tested weight</summary>' + tbl(['Factor', 'IC', 't', 'Weight'], A(r.factors).map(function (x) {
      x = O(x); return '<tr' + (x.used === true ? '' : ' class="mut"') + '><td>' + tx(x.name) + '</td><td class="num ' + tone(x.ic) + '">' + (N(x.ic) || 0).toFixed(3) + '</td><td class="num">' + (N(x.t) || 0).toFixed(1) + '</td><td class="num ' + tone(x.weight) + '">' + (x.used === true ? (N(x.weight) || 0).toFixed(2) : 'off') + '</td></tr>';
    })) + '<p class="sk-p mut">IC = how well the factor ranked the next ' + (N(O(r.meta).h) || 10) + ' sessions’ returns (1 = perfectly). Only the two steady-gain factors set the rating. The others are shown for comparison: one good year is not enough to trust them.</p></details>';
    return h;
  }
  function ratedBlock(ui) {
    var r = O(ui.rat); if (r.ok !== true || r.none === true || !A(r.rows).length) return '';
    return sech('Top rated stocks', { id: 'rated', cnt: N(O(r.meta).universe) ? 'of ' + grp(String(N(O(r.meta).universe))) : '', info: ['rated', ratModelLine(r.meta), 'About the rating'],
      right: '<button type="button" class="linkbtn" data-c="rated-all">See all</button>' }, ui) + '<div class="card mv">' + A(r.rows).slice(0, 5).map(ratRow).join('') + '</div>';
  }
  function ratingCard(ui) {
    var r = O(O(ui.stock).rating);
    if (r.ok !== true || r.none === true) return '';
    if (r.rated !== true) return '<section class="card sk-card"><h3 class="skh">Factor rating</h3><p class="sk-p mut">Not rated: only NSE stocks trading ₹2 crore a day or more at ₹20+ are rated.</p></section>';
    var fs = A(r.factors).filter(function (x) { return N(O(x).weight) !== 0 && N(O(x).weight) !== null; }).sort(function (a, b) { return Math.abs(N(O(b).contrib) || 0) - Math.abs(N(O(a).contrib) || 0); });
    var mx = 0; fs.forEach(function (x) { mx = Math.max(mx, Math.abs(N(O(x).contrib) || 0)); });
    return '<section class="card sk-card" id="sk-rating"><h3 class="skh">Factor rating</h3><div class="rhead">' + ratBadge(r.rating) +
      '<div><b>Rank ' + grp(String(N(r.rank) || 0)) + ' of ' + grp(String(N(r.of) || 0)) + '</b><span class="mut">' + tx(r.sector, 'NSE') + (texts(r.plus).length ? ' · strong on ' + esc(texts(r.plus).slice(0, 2).join(', ').toLowerCase()) : '') + '</span></div></div>' +
      '<div class="rbars">' + fs.map(function (x) {
        x = O(x); var c = N(x.contrib) || 0, w = mx > 0 ? Math.abs(c) / mx * 50 : 0;
        return '<div class="rbar"><span class="rn">' + tx(x.name) + '</span><span class="rt"><i class="' + (c >= 0 ? 'p' : 'n') + '" style="' + (c >= 0 ? 'left:50%' : 'right:50%') + ';width:' + w.toFixed(1) + '%"></i></span><span class="rp num">' + (N(x.pct) === null ? DASH : Math.round(N(x.pct))) + '</span></div>';
      }).join('') + '</div><p class="sk-p mut" title="Bars: how much each factor lifts (right) or drags (left) the rating; the number is its percentile among rated stocks.">' + esc(ratModelLine(r.meta)) + '</p></section>';
  }
  function fnoRated(ui) {
    var r = O(ui.ratFno); if (r.ok !== true || r.none === true) return '';
    var rows = A(r.rows); if (rows.length < 6) return '';
    var more = O(ui.fno).ratAll === true, k = more ? 5 : 3, top = rows.slice(0, k), bot = rows.slice(-k).reverse();
    var line = function (x, bull) { x = O(x); return '<button type="button" class="lrow rrow" data-c="fno-sym" data-id="' + esc(T(x.sym)) + '">' + ratBadge(x.rating) + '<span class="l"><b>' + tx(x.sym) + '</b><small>' + esc((bull ? texts(x.plus) : texts(x.minus)).slice(0, 2).join(' · ')) + '</small></span><span class="r"><b class="num ' + (bull ? 'up' : 'down') + '">' + (bull ? 'CE bias' : 'PE bias') + '</b><small class="num">#' + N(x.rank) + '</small></span></button>'; };
    return sech('F&amp;O stocks by rating', { id: 'fnorat', info: ['fnorat', 'The ' + rows.length + ' F&O stocks ranked by the factor rating. Top = strongest steady momentum (a bias for calls); bottom = weakest (a bias for puts). It is a tilt over weeks, not an intraday signal. ' + ratModelLine(r.meta), 'About this list'] }, ui) +
      '<div class="card mv"><div class="subh"><span>Strongest</span></div>' + top.map(function (x) { return line(x, true); }).join('') + '<div class="subh"><span>Weakest</span></div>' + bot.map(function (x) { return line(x, false); }).join('') + '</div>' +
      '<div class="btns hintpad">' + btn('fnorat-all', null, more ? 'Show fewer' : 'Show all', 'sm ghost') + '</div>';
  }
  /* ---------- Calls: only the buy calls, intraday vs swing, bare verdicts ---------- */
  var CALL_RS = { intraday: 10000, swing: 30000 };   /* money per call: user's choice */
  function callQty(rs, price) { var p = N(price); return p > 0 ? Math.floor(rs / p) : 0; }
  function callPx(v) { var n = N(v); return n === null ? DASH : n >= 1000 ? '₹' + grp(String(Math.round(n))) : px(v); }
  function callRow(c) {
    return '<button type="button" class="call" data-c="stock" data-id="' + esc(c.sym) + '" data-name="' + esc(c.name || c.sym) + '">' +
      '<span class="ct"><b>' + esc(c.sym) + '</b>' + (c.hc ? '<i class="cdot" title="High conviction"></i>' : '') + '<span class="cq num">' + (c.qty > 0 ? c.qty + ' sh · ' + rs(c.qty * c.px) : 'price above ' + rs(c.cap)) + '</span></span>' +
      '<span class="cb num">' + esc(c.buy) + '</span>' +
      '<span class="cl num">Target ' + callPx(c.target) + ' · Stop ' + callPx(c.stop) + '</span>' +
      '<span class="cx">' + esc(c.exit) + (c.qty > 0 && N(c.stop) > 0 && c.px > N(c.stop) ? ' · ' + rs(Math.round(c.qty * (c.px - N(c.stop)))) + ' at risk' : '') + '</span></button>';
  }
  function callsIntraday(ui) {
    var d = O(ui.intraday);
    if (d.stale === true) return [];   /* an old list never shows as current */
    return A(d.setups).map(O).filter(function (x) { return T(x.kind) !== 'swing' && T(x.side) === 'BUY' && x.ok === true && N(x.trigger) > 0; })
      .sort(function (a, b) { return (b.hc === true) - (a.hc === true) || (N(b.avgR) || 0) - (N(a.avgR) || 0); })
      .filter(function (x, i, arr) { return arr.findIndex(function (y) { return T(y.sym) === T(x.sym); }) === i; })
      .slice(0, 10).map(function (x) { return { sym: T(x.sym), name: T(x.name), hc: x.hc === true, px: N(x.trigger), cap: CALL_RS.intraday, qty: callQty(CALL_RS.intraday, x.trigger), buy: 'Buy above ' + callPx(x.trigger), target: x.target, stop: x.stop, exit: 'Sell by 3:15 pm the same day' }; });
  }
  function callsSwing(S, ui) {
    var d = O(ui.intraday), out = [], seen = {};
    (d.stale === true ? [] : A(d.setups)).map(O).filter(function (x) { return T(x.kind) === 'swing' && x.ok === true && N(x.trigger) > 0; })
      .sort(function (a, b) { return (b.hc === true) - (a.hc === true); })   /* otherwise the engine's order: the one that was tested */
      .forEach(function (x) { var k = T(x.sym); if (seen[k] || out.length >= 10) return; seen[k] = 1;
        var days = (/(\d+)\s*days?/i.exec(T(x.exit)) || [])[1];
        out.push({ sym: k, name: T(x.name), rule: T(x.rule), hc: x.hc === true, px: N(x.trigger), cap: CALL_RS.swing, qty: callQty(CALL_RS.swing, x.trigger), buy: 'Buy at the open ≈ ' + callPx(x.trigger), target: x.target, stop: x.stop, exit: days ? 'Hold up to ' + days + ' days' : 'Hold a few days' }); });
    newSignals(S).forEach(function (g) {
      if (/^EXPERIMENTAL/.test(T(g.strategyLabel))) return;   /* test ideas are not buy calls */
      var k = T(g.sym); if (!k || seen[k] || out.length >= 15 || !(N(g.entry) > 0)) return; seen[k] = 1;
      var gp = N(g.entryMax) > 0 ? N(g.entryMax) : N(g.entry);
      out.push({ sym: k, name: T(g.name), hc: false, px: gp, cap: CALL_RS.swing, qty: callQty(CALL_RS.swing, gp), buy: (N(g.entryMax) > 0 ? 'Buy ' + callPx(g.entry) + '–' + callPx(g.entryMax) : 'Buy at ' + callPx(g.entry)),
        target: N(g.t1) > 0 ? g.t1 : g.t2, stop: g.sl, exit: N(g.holdDays) > 0 ? 'Hold up to ' + (N(g.holdDays) | 0) + ' days' : 'Hold a few days' });
    });
    return out;
  }
  /* why there is no intraday call: the numbers of the real-price replay */
  function intraNote(d) {
    var rs1 = A(d.rules).map(O).filter(function (r) { return T(r.kind) === 'intraday' && N(r.trades) > 0; });
    var n = rs1.reduce(function (s, r) { return s + N(r.trades); }, 0);
    return 'No intraday calls. ' + (n > 0 ? 'Every intraday rule was replayed on ' + grp(String(n)) + ' trades with real intraday prices, and none held up after costs.' : 'No intraday rule has passed a test on real intraday prices yet.') +
      ' They are re-tested every Saturday and come back only if they pass.';
  }
  function callsNote(d, list) {
    var used = {}; list.forEach(function (c) { if (c.rule) used[c.rule] = 1; });
    var h = A(d.rules).map(O).filter(function (r) { return used[T(r.id)]; }).map(function (r) {
      return '<b>' + esc(T(r.name).replace(/ \(swing\)$/, '')) + '</b>: won ' + Math.round(N(r.winPct) || 0) + '% of ' + grp(String(N(r.trades) || 0)) + ' past trades' + (N(r.avgPct) !== null ? ', average ' + (N(r.avgPct) >= 0 ? '+' : '−') + Math.abs(N(r.avgPct)).toFixed(1) + '% after costs' : '') + ' (2012–2026).';
    }).join('<br>');
    var lv = O(d.live);
    if (N(lv.closed) > 0) h += (h ? '<br>' : '') + '<b>Live since ' + esc(T(lv.since)) + '</b>: ' + N(lv.closed) + ' closed, ' + N(lv.wins) + ' won, average ' + (N(lv.avgPct) >= 0 ? '+' : '−') + Math.abs(N(lv.avgPct)).toFixed(1) + '%.';
    return h;
  }
  function callsView(S, ui) {
    var seg = ui.callSeg === 'intraday' ? 'intraday' : 'swing', d = O(ui.intraday);
    var intra = callsIntraday(ui), sw = callsSwing(S, ui), list = seg === 'swing' ? sw : intra;
    var when = d.ok === true && T(d.forLabel) && d.stale !== true ? (d.isToday === true ? 'Today' : T(d.forLabel)) : '';
    var h = '<div class="callh"><h2>Buy calls</h2><span class="mut">' + (when ? 'For ' + esc(when) : 'Next session') + '</span></div>' +
      '<div class="callseg" role="tablist">' +
      '<button type="button" data-c="call-seg" data-id="swing" class="' + (seg === 'swing' ? 'on' : '') + '" aria-pressed="' + (seg === 'swing') + '">Swing <span class="num">' + sw.length + '</span></button>' +
      '<button type="button" data-c="call-seg" data-id="intraday" class="' + (seg === 'intraday' ? 'on' : '') + '" aria-pressed="' + (seg === 'intraday') + '">Intraday <span class="num">' + intra.length + '</span></button></div>';
    if (d.ok !== true && !list.length) return h + skCard('', 4);
    var old = d.stale === true ? 'The last list was for ' + esc(T(d.forLabel)) + ', so it is hidden. A new one is built every trading evening.' : '';
    if (!list.length) return h + '<p class="none">' + (old || (d.none === true ? 'The next list arrives after the market closes.' : seg === 'intraday' ? esc(intraNote(d)) : 'No stock met a tested rule. Nothing to buy.')) + '</p>';
    if (old) h += '<p class="none">' + old + '</p>';
    h += '<div class="calls">' + list.map(callRow).join('') + '</div>';
    return h + '<p class="callf">' + (seg === 'intraday' ? 'Buy only if the price crosses the buy level after 9:30 am. Place the stop as soon as you buy. ' : 'Place the stop as soon as you buy. It is wide on purpose: tight stops lost money in testing. Sell at the target, the stop, or on the last day. ') +
      (list.some(function (c) { return c.hc; }) ? '<i class="cdot"></i> high conviction. ' : '') + (seg === 'intraday' ? '₹10,000' : '₹30,000') + ' per call.</p>' +
      '<p class="callf">' + callsNote(d, list) + ' Past results, not a promise. Not investment advice.</p>';
  }
  /* ---------- Setups: tonight's back-tested list (intraday.csv) with filters ---------- */
  var SF_PRICE = [['any', 'Any price'], ['lt200', 'Under ₹200'], ['m', '₹200–1,000'], ['gt1k', 'Over ₹1,000']];
  function sfOpts(ui) { var f = O(ui.sf); return { type: T(f.type) || 'all', fno: f.fno === true, price: T(f.price) || 'any', lose: f.lose === true }; }
  function sfPriceOk(p, k) { var n = N(p); if (k === 'any' || n === null || n <= 0) return k === 'any'; return k === 'lt200' ? n < 200 : k === 'm' ? n >= 200 && n <= 1000 : n > 1000; }
  function setupRows(d, f) {
    var st = {}; A(d.rules).forEach(function (r) { st[T(r.id)] = O(r); });
    var seen = {};
    return A(d.setups).filter(function (x) {
      x = O(x); var r = st[T(x.rule)] || {}, kind = T(x.kind);
      if (!f.lose && x.ok !== true) return false;
      if (f.type === 'hc' && x.hc !== true) return false;
      if (f.type === 'intraday' && kind !== 'intraday') return false;
      if (f.type === 'swing' && kind !== 'swing') return false;
      if (f.type !== 'all' && f.type !== 'intraday' && f.type !== 'swing' && f.type !== 'hc' && T(x.rule) !== f.type) return false;
      if (f.fno && x.fno !== true) return false;
      if (!sfPriceOk(T(x.side) === 'IF GAP' ? x.trigger : x.trigger, f.price)) return false;
      if (f.type === 'all' || f.type === 'intraday' || f.type === 'swing' || f.type === 'hc') { if (seen[T(x.sym)]) return false; seen[T(x.sym)] = 1; }
      return true;
    });   /* the engine's order: passed types first, best tested record first */
  }
  function sg(v) { v = N(v); return v === null ? DASH : (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2); }
  /* two lines: symbol / rule (grey)  |  "Buy ₹742.50" / "SL 711 · T 805" (grey). The record ("412 like it · 46%") and notes live on the stock page. */
  function nightRow(x, full, noHc) {
    x = O(x);
    var side = T(x.side), sw = T(x.kind) === 'swing', gap = side === 'IF GAP';
    var cp = function (v) { var n = N(v); return n !== null && n >= 1000 ? '₹' + grp(String(Math.round(n))) : px(v); };
    var cb = function (v) { var n = N(v); return n === null || n <= 0 ? DASH : n >= 1000 ? grp(String(Math.round(n))) : pxNum(n); };
    var lead = gap ? 'If gap ≥ ' + cp(x.trigger) : side === 'SELL' ? 'Sell < ' + cp(x.trigger) : 'Buy ' + cp(x.trigger);
    var lv = gap ? 'at the open' : 'SL ' + cb(x.stop) + (N(x.target) > 0 ? ' · T ' + cb(x.target) : '');
    var rule = T(x.ruleName).replace(/ \(swing\)$/, '');
    return '<button type="button" class="lrow nr" data-kind="' + esc(T(x.kind)) + '" data-c="stock" data-id="' + esc(T(x.sym)) + '" data-name="' + esc(T(x.name)) + '">' +
      '<span class="l"><b>' + tx(x.sym) + (x.hc === true && !noHc ? '<i class="hcb" title="High conviction"></i>' : '') + '</b><small class="rtag clip">' + esc(rule) + (x.fno === true ? ' · F&amp;O' : '') + '</small></span>' +
      '<span class="r"><b class="num ' + (side === 'SELL' ? 'down' : gap ? '' : 'up') + '">' + esc(lead) + '</b><small class="num">' + esc(lv) + '</small></span></button>';
  }
  function nightNotes(d) { /* index levels + back-test note: moved off Today, shown at the foot of Setups */
    var mh = '';
    A(d.index).forEach(function (x) {
      mh += '<div class="hint hintpad"><span class="t"><b>' + tx(x.name) + '</b> pivot ' + pxBare(x.pivot) + ' · CPR ' + pxBare(x.bc) + '–' + pxBare(x.tc) + ' · PDH ' + pxBare(x.pdh) + ' · PDL ' + pxBare(x.pdl) + ' · R1 ' + pxBare(x.r1) + ' · S1 ' + pxBare(x.s1) + '</span></div>';
    });
    return mh ? '<details class="disc idxl"><summary>Index levels</summary>' + mh + '</details>' : '';
  }
  function nightSetups(S, ui) {
    var d = O(ui.intraday), f = sfOpts(ui), open = O(ui).sfOpen === true;
    var chip = function (cmd, id, label, on) { return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-c="' + cmd + '"' + (id !== null ? ' data-id="' + esc(id) + '"' : '') + ' aria-pressed="' + (on ? 'true' : 'false') + '">' + label + '</button>'; };
    var title = d.ok === true && d.none !== true && T(d.forLabel) ? (d.isToday === true ? 'Setups for today · ' : d.stale === true ? 'Last list · ' : 'Setups for ') + esc(T(d.forLabel)) : 'Setups for the next session';
    var info = 'Built every trading evening from the day’s NSE closing data. Swing types were tested on 2012–2026 prices, delisted stocks included. Intraday types were replayed on real intraday prices. The average is in R (1R = the risk from entry to stop), after costs, from the weaker test period. Types that failed are hidden unless you turn on “Show failed types” under Filters. Size: ₹1 lakh, 1% risk per trade.';
    var rules = A(d.rules), cur = O(rules.filter(function (r) { return T(O(r).id) === f.type; })[0]);
    if (T(cur.id)) info += ' ' + T(cur.name) + ': ' + T(cur.text) + ' Tested ' + (N(cur.trades) || 0) + ' times: ' + Math.round(N(cur.winPct) || 0) + '% won, average ' + ((N(cur.avgR) || 0) >= 0 ? '+' : '−') + Math.abs(N(cur.avgR) || 0).toFixed(2) + 'R.';
    if (f.type === 'hc') info += ' High conviction = the best tested situations: strong stocks bought in a market sell-off, or a market leader on a deep dip (RSI(2) under 10). Many evenings have none.';
    var h = sech(title, { id: 'nsetups', info: ['nsetups', info, 'About these setups'], right: N(d.stocks) > 0 ? '<span class="sr2">' + grp(String(N(d.stocks))) + ' stocks</span>' : '' }, ui);
    var pl = SF_PRICE.filter(function (p) { return p[0] === f.price; })[0] || SF_PRICE[0];
    var active = f.fno || f.price !== 'any' || f.lose || f.type === 'leaders' || (f.type !== 'hc' && f.type !== 'all' && f.type !== 'intraday' && f.type !== 'swing' && f.type !== 'rated');
    var filt = '<button type="button" class="chip fbtn' + (open ? ' on' : '') + (active ? ' act' : '') + '" data-c="sf-open" aria-expanded="' + (open ? 'true' : 'false') + '">Filters' + (active ? '<i class="fdot"></i>' : '') + '</button>';
    var row = function (list) { return '<div class="sfrow"><div class="chips sfch">' + list + '</div>' + filt + '</div>'; };
    var panel = function (typeChips) {
      if (!open) return '';
      return '<div class="fpanel"><div class="fp-row">' + chip('sf-fno', null, 'F&amp;O only', f.fno) + chip('sf-price', null, esc(pl[1]) + ' ▾', f.price !== 'any') + chip('sf-lose', null, 'Show failed types', f.lose) + chip('sf-type', 'leaders', 'Trend leaders', f.type === 'leaders') +
        (f.fno || f.price !== 'any' || f.lose || f.type !== 'all' ? chip('sf-clear', null, 'Clear', false) : '') + '</div>' + (typeChips ? '<div class="fp-k">Setup type</div><div class="fp-row">' + typeChips + '</div>' : '') + '</div>';
    };
    var tabs = function (c1, hcN, allN, inN, swN) { return chip('sf-type', 'all', 'All', f.type === 'all') + chip('sf-type', 'hc', 'High conviction', f.type === 'hc') + chip('sf-type', 'swing', 'Swing', f.type === 'swing') + chip('sf-type', 'intraday', 'Intraday', f.type === 'intraday') + chip('sf-type', 'rated', 'Top rated', f.type === 'rated'); };
    if (d.ok !== true || d.none === true) {
      h += '<div class="chips sfch">' + chip('sf-type', 'all', 'Tonight’s list', f.type !== 'leaders' && f.type !== 'rated') + chip('sf-type', 'rated', 'Top rated', f.type === 'rated') + chip('sf-type', 'leaders', 'Trend leaders', f.type === 'leaders') + '</div>';
      if (f.type === 'leaders') return h + ideasBlock(S, 'setups', ui);
      if (f.type === 'rated') return h + ratedList(ui, f);
      return h + (d.ok !== true ? skCard('', 4) : '<div class="empty"><h3>Tonight’s list is not here yet</h3><p>Built after the market closes.</p></div>');
    }
    var all = A(d.setups), cnt = {};
    all.forEach(function (x) { x = O(x); if (setupRows({ rules: rules, setups: [x] }, { type: T(x.rule), fno: f.fno, price: f.price, lose: f.lose }).length) cnt[T(x.rule)] = (cnt[T(x.rule)] || 0) + 1; });
    var tchips = '';
    rules.forEach(function (r) {
      r = O(r); var id = T(r.id), lost = T(r.status) === 'TESTED-';
      if (!cnt[id] && f.type !== id) return;
      tchips += chip('sf-type', id, esc(T(r.name).replace(/ \(swing\)$/, '')) + ' <em class="num' + (lost ? ' down' : '') + '">' + (cnt[id] || 0) + '</em>', f.type === id);
    });
    h += row(tabs()) + panel(tchips);
    if (f.type === 'leaders') return h + ideasBlock(S, 'setups', ui);
    if (f.type === 'rated') return h + ratedList(ui, f);
    var rows = setupRows(d, f), max = ui.sfMore === true ? rows.length : 25;
    if (!rows.length) return h + '<p class="none">' + (f.type === 'hc' && all.length ? 'No high-conviction setup tonight. See All.' : f.type === 'intraday' && !f.lose ? esc(intraNote(d)) : all.length ? 'Nothing here from a type that passed its test.' : 'No stock met a tested rule tonight.') + '</p>';
    h += '<div class="list nt">' + rows.slice(0, max).map(function (x) { return nightRow(x, true, f.type === 'hc'); }).join('') + '</div>';
    if (rows.length > max) h += '<div class="btns hintpad">' + btn('sf-more', null, 'Show all ' + rows.length, 'sm txt') + '</div>';
    if (d.stale === true) h += '<p class="fine">This list was for ' + esc(T(d.forLabel)) + '. The next one is built after the market closes.</p>';
    return h + nightNotes(d);
  }
  function setups(S, ui) {
    var ws = watchItems(S), asof = '';
    var h = nightSetups(S, ui) + '<div class="links"><button type="button" class="lrow lk" data-c="index-open"><span class="l"><b>Index stocks</b></span>' + ic('chev') + '</button>' +
      trackRow(S) + '</div>' + liveScanView(S, ui) + myWatchSection(S, ui);
    ws.forEach(function (x) { if (!asof) asof = barDayText(x.barDay); });
    h += sech('Fresh EMA crossovers', { info: ['xover', 'Stocks whose 10-day exponential moving average (EMA) just crossed above the 20-day, while staying above the 50-, 100- and 200-day, and that trade ₹25 crore or more a day. A screener for your own chart reading, not buy calls. On NSE data since 2013 it did no better than a random uptrend stock over 6 days; held about a month it averaged +1.2% a trade vs +0.7% for random, with losing years.', 'About this list'],
      right: asof ? '<span class="sr2">bar ' + asof + (S.marketOpen === true ? ', forming' : '') + '</span>' : '' }, ui);
    if (!ws.length) {
      return h + '<div class="empty"><div class="ei">' + ic('setups') + '</div><h3>No fresh crossovers</h3><p>' +
        (N(S.lastScanAt) > 0 ? 'Nothing crossed in the last 3 sessions. The list refreshes with each scan.' : 'Run a scan on Today to fill this list.') + '</p></div>';
    }
    [[0, 'Crossed on the latest bar'], [1, '1 day ago'], [2, '2 days ago']].forEach(function (grp) {
      var it = ws.filter(function (x) { var d = N(x.daysSince); return (d === null ? 0 : d) === grp[0]; });
      if (!it.length && grp[0] !== 0) return;
      h += '<div class="subh"><span>' + grp[1] + '</span>' + (it.length ? '<span class="cnt">' + it.length + '</span>' : '') + '</div>';
      h += it.length ? '<div class="card mv">' + it.map(setupRow).join('') + '</div>' : '<p class="none">Nothing crossed on the latest bar.</p>';
    });
    return h;
  }
  /* Today (calm): one market line, portfolio line, To do, Tomorrow's top 5, a More link, one tiny scan line */
  function mktLine(S) {
    var r = O(S.regime), chg = N(r.niftyChgPct), lab = T(r.label).trim();
    return '<div class="mline"><span>Nifty 50</span><b class="num">' + pxBare(r.niftyLtp) + '</b><span class="num ' + tone(chg) + '">' + pc(chg, true, true) + '</span>' +
      (lab ? '<span class="mut">· ' + esc(lab.charAt(0).toUpperCase() + lab.slice(1).toLowerCase()) + '</span>' : '') + '</div>';
  }
  function pfLine(S) {
    var p = O(S.portfolio), hasH = A(S.holdings).length > 0, day = N(p.dayPnlRs);
    return '<button type="button" class="pline" data-c="tab" data-id="portfolio">' + (hasH ?
      '<span class="hv num">' + rs(p.valueRs) + '</span><span class="num ' + tone(day) + '">' + rs(day, true) + ' today</span>' :
      '<span class="hv num mut">' + DASH + '</span><span class="mut">Add your holdings</span>') + '</button>';
  }
  function scanLine(S, ui, now) {
    var last = ts(S.lastScanAt), next = ts(S.nextScanAt), busy = isBusy(S), scanning = pend(ui, 'scanNow');
    var bits = [last !== null ? 'Scanned ' + esc(rel(last, now)) : 'Not scanned yet'];
    if (next !== null && next > now) bits.push('next ' + esc(upcoming(next, now)));
    var stt = T(S.lastScanStatus).trim(); if (stt && last !== null) bits.push(esc(stt));
    return '<div class="scanl"><span class="clip">' + bits.join(' · ') + '</span>' + btn('scan', null, busy || scanning ? 'Working' : 'Scan now', 'txt', { busy: busy || scanning }) + '</div>' + (busy ? progress(S.busy) : '');
  }
  function todoRows(S, ui, items, bs, L) {
    var shortN = newSignals(S).length, hz = N((A(S.ideas)[0] || {}).horizonDays) || 120;
    var h = sech('To do', { cnt: L.sells.length + L.buys.length || '', info: ['buy', 'Sell rows come from your open trades and holdings. Buy rows: buy at or below the price shown, hold up to ' + hz + ' days. Stops marked ↑ are trailing: they rise as the price rises.' + (shortN ? ' Quick ideas are short-term paper trades from rules that are not proven yet.' : '')],
      right: shortN ? '<button type="button" class="linkbtn" data-c="short-toggle">' + (ui.showShort === true ? 'Hide quick ideas' : '+' + shortN + ' quick ideas') + '</button>' : '' }, ui), rows = '';
    var all = !!O(ui.expanded)['todo:all'], n = 0, total = L.sells.length + L.buys.length;
    L.sells.forEach(function (x, i) {
      if (!all && ++n > 5) return;
      rows += '<button type="button" class="lrow"' + (i === 0 ? ' id="first-sell"' : '') + ' data-c="stock" data-id="' + esc(T(x.t.sym)) + '" data-name="' + esc(T(x.t.name)) + '">' +
        '<span class="l"><b>' + tx(x.t.sym) + '</b><small>' + esc(x.why) + '</small></span>' +
        '<span class="r"><b class="num down">Sell ' + x.n + '</b><small class="num">' + (x.n === x.q ? 'all · ' : 'of ' + x.q + ' · ') + pq(x.t.ltp) + '</small></span></button>';
    });
    L.buys.forEach(function (b, i) {
      if (!all && ++n > 5) return;
      rows += '<button type="button" class="lrow"' + (i === 0 ? ' id="first-buy"' : '') + ' data-c="stock" data-id="' + esc(T(b.sym)) + '" data-name="' + esc(T(b.name)) + '">' +
        '<span class="l"><b>' + tx(b.sym) + (b.quick ? ' <i class="qt">paper</i>' : '') + '</b><small class="num">' + (b.qty ? b.qty + (b.qty === 1 ? ' share' : ' shares') : 'Idea') + '</small></span>' +
        '<span class="r"><b class="num up">Buy ≤ ' + pq(b.px) + '</b><small class="num">T ' + pq(b.tgt) + ' · SL ' + pq(b.sl) + (b.trail ? '↑' : '') + '</small></span></button>';
    });
    if (!rows) return h + '<p class="none">Nothing to do. ' + esc(S.marketGate === false ? 'No new buys: the market is below its 200-day average.' : bs.short) + '</p>';
    return h + '<div class="list tdl">' + rows + '</div>' + (total > 5 ? '<div class="btns hintpad"><button type="button" class="btn txt" data-c="toggle" data-id="todo:all">' + (all ? 'Show fewer' : 'Show all ' + total) + '</button></div>' : '');
  }
  function moreBlock(S, ui) {
    var on = !!O(ui.expanded)['more:today'];
    var h = '<button type="button" class="moreb" data-c="toggle" data-id="more:today" aria-expanded="' + on + '">' + (on ? 'Less' : 'More') + '</button>';
    if (!on) return h;
    var ot = openTrades(S).length;
    return h + '<div class="moreb-c">' + ratedBlock(ui) + fnoStrip(S, ui) + liveScanView(S, ui) + watchList(S) + movers(S) +
      (ot ? '<button type="button" class="lrow lk" data-c="tab" data-id="trades"><span class="l"><b>' + ot + ' open trade' + (ot > 1 ? 's' : '') + '</b></span>' + ic('chev') + '</button>' : '') +
      '<div class="btns hintpad">' + btn('fullcards', null, 'Detailed view', 'sm txt') + '</div></div>';
  }
  function today(S, ui) {
    var now = ui.now, items = actItems(S), bs = buyStatus(S, now);
    if (ui.fullCards !== true) {
      var L = simpleLists(S, ui, items);
      return banner(ui) + mktLine(S) + pfLine(S) + todoRows(S, ui, items, bs, L) + intradayView(S, ui) + moreBlock(S, ui) + scanLine(S, ui, now);
    }
    var h = banner(ui) + fnoStrip(S, ui) + statusPanel(S, ui, now) + intradayView(S, ui) + glance(S) + plan(S, items, bs) + liveScanView(S, ui);
    if (ui.fullCards === true || !items.length) h += '<div class="sec"><h2>Act now</h2>' + (items.length ? '<span class="cnt">' + items.length + '</span>' : '') + '</div>';
    if (!items.length) {
      h += '<div class="empty"><div class="ei">' + ic(bs.icon) + '</div><h3>' + esc(bs.title) + '</h3><p>' + esc(bs.text) + '</p>' +
        (bs.link ? '<div class="btns">' + btn('strategies', null, bs.link, 'sm') + '</div>' : '') + '</div>';
      var ot = openTrades(S).length;
      h += (ratedBlock(ui) || ideasBlock(S, 'today', ui)) + watchList(S) + movers(S);
      if (ot) h += '<div class="hint hintpad">' + ic('check') + '<span class="t">' + ot + ' open trade' + (ot > 1 ? 's are' : ' is') + ' on HOLD. Nothing to do on ' + (ot > 1 ? 'them' : 'it') + '.</span></div>';
      return h;
    }
    if (ui.fullCards === true) {
      var hasBuy = false, hasSell = false;
      items.forEach(function (x) {
        var c;
        if (x.type === 'trade') c = tradeActCard(x.it, ui);
        else if (x.type === 'holding') c = holdingActCard(x.it, ui);
        else if (x.type === 'target') c = targetHitCard(x.it, ui, now);
        else c = signalCard(x.it, ui, now);
        if (x.type === 'signal') { if (!hasBuy) c = c.replace('<article ', '<article id="first-buy" '); hasBuy = true; }
        else if (x.type !== 'target') { if (!hasSell) c = c.replace('<article ', '<article id="first-sell" '); hasSell = true; }
        h += c;
      });
      if (!hasBuy) h += hintLine(bs);
    } else {
      h += simpleToday(S, ui, items, bs);
    }
    h += '<div class="btns hintpad">' + btn('fullcards', null, ui.fullCards === true ? 'Simple view' : 'Detailed cards', 'sm ghost', { icon: 'layers' }) + '</div>';
    return h + (ratedBlock(ui) || ideasBlock(S, 'today', ui)) + watchList(S);
  }

  /* ---------- Trades ---------- */
  function trackPos(t) {
    var sl = N(t.sl), en = N(t.entry), t1 = N(t.t1), t2 = N(t.t2), l = N(t.ltp);
    if (sl === null || en === null || t1 === null || t2 === null || l === null || l <= 0) return null;
    if (!(sl <= en && en < t1 && t1 < t2) || sl <= 0) return null;
    if (l < sl || (l === sl && sl < en)) return 0;
    if (l <= en && sl === en) return 100 / 3;   // stop already moved up to entry
    if (l >= t2) return 100;
    var seg = [[sl, en, 0], [en, t1, 100 / 3], [t1, t2, 200 / 3]];
    for (var i = 0; i < 3; i++) if (l <= seg[i][1] && seg[i][1] > seg[i][0]) return seg[i][2] + (l - seg[i][0]) / (seg[i][1] - seg[i][0]) * (100 / 3);
    return 100;
  }
  function track(t) {
    var pos = trackPos(t), tn = tone(N(t.ltp) !== null && N(t.entry) !== null ? N(t.ltp) - N(t.entry) : null);
    var h = '<div class="track"><div class="rail"><i class="loss"></i><i class="gain"></i>' +
      '<i class="tick" style="left:0"></i><i class="tick" style="left:33.333%"></i><i class="tick" style="left:66.667%"></i><i class="tick" style="left:100%"></i>';
    if (pos !== null) {
      h += '<i class="mk ' + tn + '" style="left:' + pos.toFixed(1) + '%"></i>' +
        '<span class="flag ' + (pos < 16 ? 'l' : pos > 84 ? 'r' : '') + ' ' + tn + '" style="left:' + pos.toFixed(1) + '%">Now ' + pxBare(t.ltp) + '</span>';
    }
    h += '</div></div><div class="tl">' +
      '<div><div class="k">Stop-loss</div><div class="v down">' + pxBare(t.sl) + '</div></div>' +
      '<div><div class="k">Entry</div><div class="v">' + pxBare(t.entry) + '</div></div>' +
      '<div><div class="k' + (t.t1Done === true ? ' done' : '') + '">Target 1' + (t.t1Done === true ? ' ✓' : '') + '</div><div class="v">' + pxBare(t.t1) + '</div></div>' +
      '<div><div class="k">Target 2</div><div class="v">' + pxBare(t.t2) + '</div></div></div>';
    return h;
  }
  function dayPips(t) {
    var d = N(t.day), m = N(t.maxDays);
    if (d === null || m === null || m <= 0 || d < 0) return '<span>Day ' + (d !== null && d >= 0 ? cnt(d) : DASH) + (m !== null && m > 0 ? ' of ' + cnt(m) : '') + '</span>';
    var h = '<span>Day <b class="num">' + cnt(d) + '/' + cnt(m) + '</b></span>';
    if (false) {
      h += '<span class="pips" aria-hidden="true">';
      for (var i = 1; i <= m; i++) h += '<i class="' + (i <= d ? (d >= m ? 'f last' : 'f') : '') + '"></i>';
      h += '</span>';
    }
    return h;
  }
  function posRow(t, ui) {
    var a = TACT[t.action], id = T(t.id), key = 'pos:' + id, on = !!O(ui.expanded)[key];
    var lab = a ? a.label : '';
    var row = '<button type="button" class="lrow pos" data-c="toggle" data-id="' + esc(key) + '" aria-expanded="' + (on ? 'true' : 'false') + '"><span class="l"><b>' + tx(t.sym) + '</b>' +
      '<small class="num clip">' + qtyStr(t.qty) + ' × ' + px(t.entry) + (lab ? ' · <span class="' + (a.cls === 'sell' ? 'down' : a.cls === 'trim' ? 'warnt' : '') + '">' + esc(lab.charAt(0) + lab.slice(1).toLowerCase()) + '</span>' : '') + '</small></span>' +
      '<span class="r"><b class="num ' + tone(t.pnlRs) + '">' + rs(t.pnlRs, true) + '</b><small class="num">LTP ' + px(t.ltp) + ' · <span class="' + tone(t.pnlPct) + '">' + pc(t.pnlPct, true, true) + '</span></small></span></button>';
    return '<div class="posw">' + row + (on ? tradeCard(t, ui) : '') + '</div>';
  }
  function tradeCard(t, ui) {
    var a = TACT[t.action], id = T(t.id);
    var unknown = !a; if (!a) a = { cls: 'neutral', icon: 'info', label: T(t.action).trim().toUpperCase().slice(0, 14) || 'NO CALL' };
    var rail = a.cls === 'sell' ? 'k-sell' : a.cls === 'trim' ? 'k-trim' : '';
    return '<article class="card rail ' + rail + '"><div class="cb">' +
      '<div class="hd"><div class="who"><div class="sym">' + symBtn(t.sym, t.name) + '</div>' +
      '<div class="sub">' + qtyStr(t.qty) + ' shares at ' + px(t.entry) + (T(t.strategyLabel).trim() ? ' · ' + esc(T(t.strategyLabel).trim()) : '') + '</div></div>' +
      '<div class="px pnl"><div class="a ' + tone(t.pnlRs) + '">' + rs(t.pnlRs, true) + '</div><div class="p ' + tone(t.pnlPct) + '">' + pc(t.pnlPct, true, true) + '</div></div></div>' +
      track(t) +
      '<div class="days">' + dayPips(t) + '<span class="sp"></span><span>Opened ' + dm(t.openedAt, ui.now) + '</span></div>' +
      '<div class="act ' + (a.cls === 'sell' ? 'sell' : a.cls === 'trim' ? 'trim' : '') + '"><div class="ah">' + tag(a.cls, a.label, a.icon) + '</div>' +
      '<div class="an">' + tx(t.actionNote, unknown ? 'No instruction received for this trade yet.' : 'No note.') + '</div></div>' +
      '<div class="btns">' + btn('close', id, a.cls === 'sell' ? 'Sell ' + (N(t.qty) || '') + ' shares' : a.cls === 'trim' ? 'Sell some (book half)' : 'Close trade', (a.cls === 'sell' ? 'dan' : a.cls === 'trim' ? '' : 'ghost') + ' grow', { disabled: !id, busy: pend(ui, 'closeTrade:' + id) }) + '</div>' +
      '</div></article>';
  }
  function scorecard(S) {
    var s = O(S.scorecard), n = N(s.n), pn = N(s.paperN);
    return '<div class="card"><div class="score">' +
      '<div><div class="t">' + tag('info', 'REAL') + 'You took</div>' +
      '<div class="big ' + tone(n > 0 ? s.netRs : null) + '">' + (n > 0 ? rs(s.netRs, true) : DASH) + '</div><div class="l">net after charges</div>' +
      '<div class="row"><b>' + (n !== null && n >= 0 ? cnt(n) : DASH) + '</b> closed · <b>' + (n > 0 ? pc(s.winPct) : DASH) + '</b> won</div>' +
      '<div class="row">Avg <b>' + (n > 0 ? pc(s.avgPct, true) : DASH) + '</b> per trade</div></div>' +
      '<div><div class="t">' + tag('neutral', 'PAPER') + 'Not taken</div>' +
      '<div class="big ' + tone(pn > 0 ? s.paperAvgPct : null) + '">' + (pn > 0 ? pc(s.paperAvgPct, true) : DASH) + '</div><div class="l">avg per idea, no money in</div>' +
      '<div class="row"><b>' + (pn !== null && pn >= 0 ? cnt(pn) : DASH) + '</b> tracked · <b>' + (pn > 0 ? pc(s.paperWinPct) : DASH) + '</b> won</div>' +
      '</div>' +
      '</div></div>';
  }
  function recentRows(S, ui) {
    var r = A(O(S.scorecard).recent).slice(0, 40);
    if (!r.length) return '<div class="hint">' + ic('info') + '<span class="t">Closed trades will be listed here, real and paper kept apart.</span></div>';
    return '<div class="rows">' + r.map(function (x) {
      var paper = x.paper === true;
      return '<div class="row2"><div class="l"><div class="a"><b>' + tx(x.sym) + '</b>' + (paper ? tag('neutral', 'PAPER') : tag('info', 'REAL')) + '</div>' +
        '<div class="b">' + dm(x.closedAt, ui.now) + (T(x.result).trim() ? ' · ' + esc(T(x.result).trim()) : '') + '</div></div>' +
        '<div class="r"><div class="a ' + tone(x.pnlPct) + '">' + pc(x.pnlPct, true, true) + '</div><div class="b">' + (paper ? 'paper' : rs(x.pnlRs, true)) + '</div></div></div>';
    }).join('') + '</div>';
  }
  function trades(S, ui) {
    var open = openTrades(S).map(function (t, i) { return { t: t, i: i }; }).sort(function (a, b) {
      var ra = TACT[a.t.action] ? TACT[a.t.action].rank : 4, rb = TACT[b.t.action] ? TACT[b.t.action].rank : 4;
      return ra - rb || a.i - b.i;
    });
    var max = N(O(S.settings).maxOpenTrades);
    var h = weekBlock(S, N(O(S.settings).capital) || 0) + '' + (ui.showTargets === true ? targetsSection(S, ui) + '<div class="btns hintpad">' + btn('targets-toggle', null, 'Hide my targets', 'sm ghost', {}) + '</div>' : (function () { var tg = A(S.targets).filter(function (x) { return T(x.sym).trim(); }), hit = tg.filter(function (x) { return /^HIT_/.test(T(x.status)); }).length;
        return '<button type="button" class="lrow tline" data-c="targets-toggle"><span class="l"><b>My price targets</b></span><span class="r"><b class="num ' + (hit ? 'up' : 'mut') + '">' + (hit ? hit + ' hit · ' : '') + tg.length + '</b></span>' + ic('chev') + '</button>'; })()) + sech('Open trades', { cnt: open.length + (max !== null && max > 0 ? ' of ' + cnt(max) + ' max' : '') }, ui);
    if (!open.length) {
      h += '<div class="empty"><div class="ei">' + ic('trades') + '</div><h3>No open trades</h3>' +
        '<p>When you tap “I bought it” on a buy idea, the trade appears here with its stop-loss, targets and a daily call to hold, book half or exit.</p></div>';
    } else h += '<div class="list">' + open.map(function (x) { return posRow(x.t, ui); }).join('') + '</div>';
    h += sech('Scorecard', { info: ['score', 'Real = trades you took, after charges. Paper = ideas you skipped, tracked as if taken, with no money in.'] }, ui) + scorecard(S);
    h += sech('Recently closed', {}, ui) + recentRows(S, ui);
    return h;
  }

  /* ---------- Portfolio ---------- */
  function importResult(r) {
    if (!r) return '';
    var sk = texts(O(r).skipped), added = N(O(r).added);
    return '<div class="card rail k-' + (O(r).ok === false ? 'sell' : 'info') + ' result"><div class="cb"><div class="rh"><div class="t">' +
      (O(r).ok === false ? '<b>Import failed.</b> ' + tx(O(r).error, 'The file could not be read.')
        : '<b>' + (added !== null ? cnt(added) : '0') + ' holding' + (added === 1 ? '' : 's') + ' imported.</b>' +
          (sk.length ? ' ' + sk.length + ' line' + (sk.length > 1 ? 's were' : ' was') + ' skipped:' : ' No lines skipped.')) +
      '</div><button type="button" class="x" data-c="dismiss-import" aria-label="Hide import result">' + ic('x') + '</button></div>' +
      (sk.length ? '<pre>' + sk.slice(0, 50).map(function (l) { return esc(l.length > 160 ? l.slice(0, 160) + '…' : l); }).join('\n') + (sk.length > 50 ? '\n… and ' + (sk.length - 50) + ' more' : '') + '</pre>' : '') +
      '</div></div>';
  }
  function holdingCard(h, ui) {
    var sym = T(h.sym), nodata = h.dataOk === false;
    var v = VERDICT[h.verdict];
    var open = O(ui.hx)[sym] === true;
    var vw = nodata ? 'No data' : v ? v.label.charAt(0) + v.label.slice(1).toLowerCase() : (T(h.verdict).trim() ? T(h.verdict).trim().charAt(0).toUpperCase() + T(h.verdict).trim().slice(1).toLowerCase().slice(0, 11) : 'No call');
    var vc = nodata || !v ? 'mut' : v.cls === 'sell' ? 'down' : v.cls === 'trim' ? 'warnt' : 'mut';
    var out = '<article class="hold' + (nodata ? ' nodata' : '') + '"><div class="cb">' +
      '<div class="hd"><div class="who"><div class="sym">' + symBtn(h.sym, h.name) + '<button type="button" class="vt ' + vc + '" data-c="hold-x" data-id="' + esc(sym) + '" aria-expanded="' + open + '">' + esc(vw) + '</button></div>' +
      '<div class="sub"><span class="num">' + qtyStr(h.qty) + ' × ' + px(h.avg) + '</span>' + (T(h.name).trim() && T(h.name).trim() !== sym ? ' · ' + esc(T(h.name).trim()) : '') + '</div></div>';
    if (nodata) {
      out += '<div class="px"><div class="ltp mut">' + DASH + '</div><div class="ltpl">no price</div></div></div>' +
        '<div class="nd"><span>' + (T(h.noDataWhy).trim() ? esc(T(h.noDataWhy).trim()) : 'No data yet. Prices and a verdict appear after the next scan.') + '</span></div>';
    } else {
      out += '<div class="px"><div class="ltp num ' + tone(h.pnlRs) + '">' + rs(h.pnlRs, true) + ' <small>' + pc(h.pnlPct, true) + '</small></div><div class="ltpl num">' + px(h.ltp) + ' <span class="' + tone(h.dayChgPct) + '">' + pc(h.dayChgPct, true, true) + '</span></div></div></div>';
      if (open) {
        if (T(h.headline).trim()) out += '<div class="headline">' + esc(T(h.headline).trim()) + '</div>';
        out += '<div class="hx">' +
          (N(h.strength) > 0 ? '<div class="str"><span>Trend strength</span><i><b style="width:' + Math.min(100, Math.round(N(h.strength))) + '%"></b></i><span class="num">' + Math.round(N(h.strength)) + '</span></div>' : '') +
          (N(h.stop) > 0 || N(h.bookAt) > 0 ? '<div class="lv">' +
            (N(h.stop) > 0 ? '<div><div class="k">Stop</div><div class="v">' + pxBare(h.stop) + '</div></div>' : '') +
            (N(h.bookAt) > 0 ? '<div><div class="k">Book profit at</div><div class="v">' + pxBare(h.bookAt) + '</div></div>' : '') + '</div>' : '') + '</div>';
      }
    }
    var rb = nodata || !open ? '' : reasonsBlock('hold:' + sym, h.reasons, ui, 'Why');
    if (open) out += '<div class="foot"><button type="button" class="more" data-c="hold-x" data-id="' + esc(sym) + '" aria-expanded="true">Less</button>' +
      (rb ? rb.split('</button>')[0] + '</button>' : '') + '<button type="button" class="rm" data-c="remove" data-id="' + esc(sym) + '"' + (!sym || pend(ui, 'removeHolding:' + sym) ? ' disabled' : '') + '>Remove</button></div>';
    if (rb && rb.indexOf('<ul') >= 0) out += rb.slice(rb.indexOf('<ul'));
    return out + '</div></article>';
  }
  var ovOpen = false;
  function overview(S, ui) {
    ovOpen = true;
    var hs = A(S.holdings).filter(function (x) { return N(x.valueRs) > 0; });
    var total = hs.reduce(function (a, x) { return a + N(x.valueRs); }, 0);
    if (!(total > 0) || hs.length < 2) return '';
    var byVal = hs.slice().sort(function (a, b) { return N(b.valueRs) - N(a.valueRs); });
    var top = byVal.slice(0, 5), rest = total - top.reduce(function (a, x) { return a + N(x.valueRs); }, 0);
    var cols = ['#6BB3FF', '#3FD68F', '#F2B441', '#C58BFF', '#FF8F6B', '#56667A'];
    var segs = top.map(function (x, i) { return { n: T(x.sym), w: N(x.valueRs) / total * 100, c: cols[i] }; });
    if (rest > total * 0.005) segs.push({ n: 'Other ' + (byVal.length - top.length), w: rest / total * 100, c: cols[5] });
    var bar = '<div class="alloc">' + segs.map(function (g) { return '<i style="width:' + Math.max(1, g.w).toFixed(2) + '%;background:' + g.c + '"></i>'; }).join('') + '</div>' +
      '<div class="alleg">' + segs.map(function (g) { return '<span><i style="background:' + g.c + '"></i>' + esc(g.n) + ' <b class="num">' + Math.round(g.w) + '%</b></span>'; }).join('') + '</div>';
    var w1 = segs[0].w, w3 = segs.slice(0, 3).reduce(function (a, g) { return a + (/^Other /.test(g.n) ? 0 : g.w); }, 0);
    var warn = w1 > 20 ? segs[0].n + ' alone is ' + Math.round(w1) + '% of your portfolio. One bad result there moves everything.'
      : w3 > 50 ? 'Your top 3 holdings are ' + Math.round(w3) + '% of the portfolio.' : '';
    var ranked = hs.filter(function (x) { return x.dataOk !== false && N(x.avg) > 0 && N(x.pnlPct) !== null; }).sort(function (a, b) { return N(b.pnlPct) - N(a.pnlPct); });
    var row = function (x) { return '<button type="button" class="wl" data-c="stock" data-id="' + esc(T(x.sym)) + '" data-name="' + esc(T(x.name)) + '"><b>' + tx(x.sym) + '</b><span class="num ' + tone(x.pnlPct) + '">' + pc(x.pnlPct, true) + '</span><span class="num mut">' + rs(x.pnlRs, true) + '</span></button>'; };
    var wl = '';
    if (ranked.length >= 4) {
      var k = Math.min(3, Math.floor(ranked.length / 2));
      wl = '<div class="wlg"><div><div class="k">Best</div>' + ranked.slice(0, k).map(row).join('') + '</div><div><div class="k">Worst</div>' + ranked.slice(-k).reverse().map(row).join('') + '</div></div>';
    }
    var vc = { SELL: 0, TRIM: 0, WATCH: 0, HOLD: 0 };
    A(S.holdings).forEach(function (x) { if (x.dataOk !== false && vc[x.verdict] !== undefined) vc[x.verdict]++; });
    var health = '<div class="hl"><span class="hold">' + vc.HOLD + ' healthy</span><span class="watch">' + vc.WATCH + ' on watch</span><span class="trim">' + vc.TRIM + ' to trim</span><span class="sell">' + vc.SELL + ' to sell</span></div>';
    return '<div class="ov">' + health + '<div class="k">Where the money is</div>' + bar + (warn ? '<div class="ovw"><span>' + esc(warn) + '</span></div>' : '') + wl + '</div>';
  }
  /* Portfolio tab = holdings + the app's trades, one place: a segmented switch at the top */
  function portTab(S, ui) {
    var seg = ui.tab === 'trades' || ui.pseg === 'trades' ? 'trades' : 'holdings', c = counts(S);
    var nh = A(S.holdings).length, nt = openTrades(S).length;
    var b = function (id, label, n, acts, tone) {
      var on = seg === id;
      return '<button type="button" class="pseg' + (on ? ' on' : '') + '" data-c="pseg" data-id="' + id + '" aria-pressed="' + on + '"><b>' + label + '</b><span class="num">' + n + '</span>' +
        (acts > 0 ? '<i class="pact ' + tone + '" aria-label="' + acts + ' to act"></i>' : '') + '</button>';
    };
    return '<div class="psegs" role="tablist">' + b('holdings', 'Holdings', nh, c.holdActs, 'a') + b('trades', 'Trades', nt, c.tradeActs, 'r') + '</div>' +
      (seg === 'trades' ? trades(S, ui) : portfolio(S, ui));
  }
  function portfolio(S, ui) {
    var p = O(S.portfolio), hs = sortedHoldings(S, ui.sort);
    var sell = N(p.sellCount), trim = N(p.trimCount);
    var h = '';
    if (hs.length) {
      h += '<section class="psum"><span class="hv num">' + rs(p.valueRs) + '</span>' +
        '<div class="pl2"><span class="num ' + tone(p.pnlRs) + '">' + rs(p.pnlRs, true) + ' ' + pc(p.pnlPct, true) + '</span><span class="num ' + tone(p.dayPnlRs) + '">' + rs(p.dayPnlRs, true) + ' today</span></div>' +
        '<div class="pl3 mut"><span>Invested <span class="num">' + rs(p.investedRs) + '</span></span>' + (sell > 0 || trim > 0 ? '<span>' + [sell > 0 ? '<b>' + cnt(sell) + '</b> to sell' : '', trim > 0 ? '<b>' + cnt(trim) + '</b> to trim' : ''].filter(Boolean).join(' · ') + '</span>' : '') + '</div></section>';
    }
    h += '<div class="ptools">' + btn('add', null, '+ Add', 'txt', {}) + '<span class="sp"></span>' +
      '<button type="button" class="iconbtn" data-c="add-open" aria-label="More actions" aria-expanded="' + (ui.addOpen === true) + '"><span class="dots">⋯</span></button></div>';
    if (ui.addOpen === true) h += '<div class="pmenu">' + btn('pick', null, 'Import file', 'txt', { busy: pend(ui, 'importHoldings') }) + btn('paste', null, 'Paste rows', 'txt', { disabled: pend(ui, 'importHoldings') }) +
      (hs.length >= 2 ? '<button type="button" class="btn txt" data-c="ov-toggle">' + (ui.ovOpen === true ? 'Hide overview' : 'Overview') + '</button>' : '') + '</div>';
    if (ui.importResult) h += '<div style="margin-top:10px">' + importResult(ui.importResult) + '</div>';
    if (hs.length >= 2 && ui.ovOpen === true) h += overview(S, ui);
    if (hs.length >= 2) {
      var sk = ui.sort || 'action';
      h += '<div class="chips">' + [['action', 'By action'], ['strength', 'Strongest'], ['pnl', 'P&L %'], ['value', 'Value'], ['day', 'Today']].map(function (c) {
        return '<button type="button" class="chip' + (sk === c[0] ? ' on' : '') + '" data-c="sort" data-id="' + c[0] + '">' + esc(c[1]) + '</button>';
      }).join('') + '</div>';
    }
    if (!hs.length) {
      h += '<div class="empty"><h3>No holdings added</h3><p>Add what you own, or import a CSV from your broker.</p></div>';
    } else hs.forEach(function (x) { h += holdingCard(x, ui); });
    return h;
  }

  /* ---------- Alerts + strategies ---------- */
  var KIND = { buy: ['buy', 'up', 'Buy'], sell: ['sell', 'down', 'Sell'], warn: ['warn', 'warn', 'Warning'], brief: ['brief', 'sun', 'Brief'], info: ['info', 'info', 'Info'] };
  function feed(S, ui) {
    var all = A(S.feed).slice(0, 100), now = ui.now;
    var sys = all.filter(function (x) { return /^(info|brief)$/i.test(T(x.kind)); }).length;
    var f = ui.feedAll === true ? all : all.filter(function (x) { return !/^(info|brief)$/i.test(T(x.kind)); });
    var h = '<div class="sec"><h2>Alerts</h2><span class="cnt">' + f.length + '</span><span class="sp"></span>' +
      (sys ? '<button type="button" class="linkbtn" data-c="feed-all">' + (ui.feedAll === true ? 'Hide system' : 'System (' + sys + ')') + '</button>' : '') +
      (f.length ? '<button type="button" class="linkbtn" data-c="clearfeed"' + (pend(ui, 'clearFeed') ? ' disabled' : '') + '>Clear all</button>' : '') + '</div>';
    if (!f.length) {
      return h + '<div class="empty"><div class="ei">' + ic('alerts') + '</div><h3>No alerts yet</h3>' +
        '<p>Buy ideas, exit calls, the morning brief and scan problems are logged here as they happen, so you can check anything a notification told you.</p></div>';
    }
    var cur = null, open = false;
    f.forEach(function (x) {
      var lab = dayLabel(x.ts, now);
      if (lab !== cur) { if (open) h += '</div>'; h += '<div class="daylab">' + esc(lab) + '</div><div class="rows">'; open = true; cur = lab; }
      var k = KIND[x.kind] || KIND.info;
      h += '<div class="fi ' + k[0] + '"><div class="ico"><span>' + ic(k[1]) + '</span></div><div class="tx">' +
        '<div class="tt"><b>' + tx(x.title, 'Untitled alert') + '</b><time>' + k[2] + ' · ' + hm(x.ts) + '</time></div>' +
        (T(x.body).trim() ? '<div class="bd">' + esc(T(x.body).trim()) + '</div>' : '') + '</div></div>';
    });
    if (open) h += '</div>';
    return h;
  }
  function stratCard(s, ui) {
    var v = SVERD[s.verdict] || { cls: 'neutral', icon: 'info', label: T(s.verdict).trim().toUpperCase().slice(0, 12) || 'UNKNOWN' };
    var st = O(s.stats), n = N(st.n), has = n !== null && n > 0;
    var h = '<article class="card strat"><div class="cb"><div class="sh"><div class="n"><b>' + tx(s.label, 'Unnamed strategy') + '</b>' +
      (T(s.desc).trim() ? '<span>' + esc(T(s.desc).trim()) + '</span>' : '') + '</div>' + tag(v.cls, v.label, v.icon) + '</div>';
    if (has) {
      h += '<div class="lv"><div><div class="k">Trades</div><div class="v sm">' + cnt(n) + '</div></div>' +
        '<div><div class="k">Won</div><div class="v sm">' + pc(st.winPct) + '</div></div>' +
        '<div><div class="k">Avg net</div><div class="v sm ' + tone(st.avgPct) + '">' + pc(st.avgPct, true) + '</div></div>' +
        '<div><div class="k">Worst dip</div><div class="v sm">' + (N(st.maxDdPct) !== null ? pc(Math.abs(N(st.maxDdPct))) : DASH) + '</div></div></div>';
      var pf = N(st.pf), oosN = N(st.oosN);
      h += '<div class="meta">Profit factor <b>' + (pf !== null && pf >= 0 ? (pf > 99 ? '>99' : pf.toFixed(2)) : DASH) + '</b>' +
        (oosN !== null && oosN > 0 ? ' · Recent unseen data: <b>' + cnt(oosN) + '</b> trades, <b class="' + tone(st.oosAvgPct) + '">' + pc(st.oosAvgPct, true) + '</b> avg' : '') + '</div>';
    }
    if (T(s.why).trim()) h += '<div class="why">' + esc(T(s.why).trim()) + '</div>';
    h += '<div class="meta">' + (ts(s.testedAt) !== null ? 'Tested ' + esc(rel(s.testedAt, ui.now)) + ' (' + dm(s.testedAt, ui.now) + ')' : 'Not tested on this phone yet') + '</div>';
    return h + '</div></article>';
  }
  function strategies(S, ui) {
    var st = A(S.strategies), busy = isBusy(S), p = pend(ui, 'runBacktest');
    var live = st.filter(function (s) { return s.verdict === 'LIVE'; }).length;
    var h = sech('Strategies', { id: 'strategies', cnt: live + ' of ' + st.length + ' live', info: ['strat', 'A strategy sends buy ideas only while its test on past prices is positive after charges. Profit factor = money won ÷ money lost (above 1 is profitable). Worst dip = the biggest fall from a peak. Past results do not promise future ones.'] }, ui);
    if (!st.length) h += '<div class="empty"><div class="ei">' + ic('flask') + '</div><h3>No strategies loaded</h3><p>Run the test to load and check the built-in strategies.</p></div>';
    st.forEach(function (s) { h += stratCard(s, ui); });
    if (busy) h += '<div class="card"><div class="cb" style="padding-top:2px">' + progress(S.busy) + '</div></div>';
    h += '<div class="btns">' + btn('backtest', null, busy || p ? 'Working' : 'Re-test now', 'grow', { busy: busy || p, icon: 'flask' }) + '</div>' +
      '<p class="foot">Downloads about two years of prices; takes a few minutes. You can leave this screen.</p>';
    return h;
  }
  function alerts(S, ui) {
    var st = ui.alTab === 'strat';
    return '<div class="seg2">' + [['feed', 'Alerts'], ['strat', 'Strategies']].map(function (v) { var on = (v[0] === 'strat') === st; return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-c="al-tab" data-id="' + v[0] + '">' + v[1] + '</button>'; }).join('') + '</div>' +
      (st ? strategies(S, ui) + sech('Track record', {}, ui) + trackRow(S) : feed(S, ui));
  }

  /* =====================================================================================================
     v3 (SPEC3): buy verdict card, user targets, ranked ideas, full-screen chart chrome + readouts
     ===================================================================================================== */
  function symEq(a, b) { var x = T(a).trim().toUpperCase(); return !!x && x === T(b).trim().toUpperCase(); }
  function pctOf(v, base) { var a = N(v), b = N(base); return a !== null && b !== null && a > 0 && b > 0 ? (a / b - 1) * 100 : null; }
  function targetOf(S, sym) {
    var list = A(O(S).targets), i;
    for (i = 0; i < list.length; i++) if (symEq(list[i].sym, sym)) return list[i];
    return null;
  }
  /* the user's own target for the stock on screen: state.targets first (source of truth), else stockInfo.myTarget */
  function myTarget(S, ui) {
    var st = O(O(ui).stock), sym = T(st.sym).trim(), r = sym ? targetOf(S, sym) : null, m = r || O(O(st.info).myTarget);
    var t = N(m.target), s = N(m.stop);
    return { target: t !== null && t > 0 ? t : 0, stop: s !== null && s > 0 ? s : 0, note: T(m.note), status: T(m.status).trim().toUpperCase() };
  }
  function hitTargets(S) {
    return A(S.targets).filter(function (t) { var s = T(t.status).trim().toUpperCase(); return T(t.sym).trim() && (s === 'HIT_TARGET' || s === 'HIT_STOP'); })
      .map(function (t, i) { return { t: t, i: i }; })
      .sort(function (a, b) { return (N(b.t.hitAt) || 0) - (N(a.t.hitAt) || 0) || a.i - b.i; })
      .map(function (x) { return x.t; });
  }
  function targetButton(S, ui, sym) {
    var m = myTarget(S, ui), has = m.target > 0 || m.stop > 0, lab;
    if (!has) lab = 'Set target';
    else if (m.status === 'HIT_TARGET') lab = 'Target ' + px(m.target) + ' reached';
    else if (m.status === 'HIT_STOP') lab = 'Stop ' + px(m.stop) + ' reached';
    else lab = (m.target > 0 ? 'Target ' + px(m.target) + ' ✓' : 'Stop ' + px(m.stop) + ' ✓') + (m.target > 0 && m.stop > 0 ? ' · Stop ' + px(m.stop) : '');
    return '<button type="button" class="btn tbtn' + (has ? ' on' : '') + (m.status === 'HIT_TARGET' || m.status === 'HIT_STOP' ? ' hit' : '') + '" data-c="target" data-id="' + esc(sym) + '">' + ic('target') + '<span class="clip">' + esc(lab) + '</span></button>';
  }

  /* ---------- score ring (0-100) ---------- */
  function scoreRing(score, cls, size) {
    var s = N(score), has = s !== null && s > 0; s = has ? Math.max(0, Math.min(100, s)) : 0;
    var px2 = size || 56;
    return '<span class="ring ' + esc(cls || '') + '" style="width:' + px2 + 'px;height:' + px2 + 'px;font-size:' + Math.round(px2 * 0.34) + 'px" role="img" aria-label="' + (has ? 'Score ' + Math.round(s) + ' out of 100' : 'Score not available') + '">' +
      '<svg viewBox="0 0 36 36" aria-hidden="true"><circle class="rb" cx="18" cy="18" r="15.9155"/><circle class="rf" cx="18" cy="18" r="15.9155" stroke-dasharray="' + s.toFixed(1) + ' ' + (100 - s).toFixed(1) + '" transform="rotate(-90 18 18)"/></svg>' +
      '<b class="num">' + (has ? Math.round(s) : DASH) + '</b></span>';
  }

  /* plain call for the stock page: { word, cls, note, lv: [[label, value, cls]] }; also feeds the summary card */
  function simpleCall(S, ui) {
    var st = O(O(ui).stock), info = O(st.info), c = O(info.call), lab = T(c.label).trim().toUpperCase(), sym = T(st.sym).trim();
    var sx = T(sym).toUpperCase(), tr = openTrades(S).filter(function (t) { return T(t.sym).toUpperCase() === sx; })[0];
    var hd = A(O(S).holdings).filter(function (x) { return T(x.sym).toUpperCase() === sx; })[0];
    var sg = newSignals(S).filter(function (g) { return T(g.sym).toUpperCase() === sx; })[0];
    var R = function (word, cls, note, lv) { return { word: word, cls: cls, note: note || '', lv: lv || [] }; };
    if (tr) {
      var tq = N(tr.qty) || 0;
      if (tr.action === 'EXIT' || tr.action === 'TIME_EXIT') return R('Sell ' + tq, 'down', 'Sell all now.');
      if (tr.action === 'BOOK_HALF') return R('Sell ' + Math.floor(tq / 2), 'down', 'Keep ' + (tq - Math.floor(tq / 2)) + '. New stop ' + pq(tr.entry));
      return R('Hold', 'up', 'Sell by ' + dShort(addDays(tr.openedAt, N(tr.maxDays) || 6)), [['Target', pq(tr.t2 || tr.t1), 'up'], ['Stop', pq(tr.sl), 'down']]);
    }
    if (hd && (hd.verdict === 'SELL' || hd.verdict === 'TRIM')) { var hq = N(hd.qty) || 0; return R('Sell ' + (hd.verdict === 'TRIM' ? Math.floor(hq / 2) : hq), 'down', hd.verdict === 'TRIM' ? 'Sell half.' : 'Sell all.'); }
    if (sg) return R('Buy', 'up', 'Qty ' + (N(sg.qty) || 0) + ' · hold ' + (N(sg.holdDays) || 6) + ' days', [['Entry ≤', pq(sg.entryMax || sg.entry)], ['Target', pq(sg.t2 || sg.t1), 'up'], ['Stop', pq(sg.sl), 'down']]);
    if (hd) return R('Hold', 'up', 'Keep it.');
    if (!CALLS[lab]) return R('No call', 'neutral', '');
    if (lab === 'BUY' && S && S.marketGate === false) return R('Wait', 'neutral', 'No new buys: market is below its 200-day average.');
    if (lab === 'BUY') return R('Buy', 'up', 'Hold up to 120 days', [['Entry ≤', pq(c.entryHigh)], ['Target', pq(c.t2 || c.t1), 'up'], ['Stop', pq(c.stop) + '↑', 'down']]);
    return R(lab === 'AVOID' ? 'Avoid' : lab === 'NA' ? 'No call' : 'Wait', 'neutral', lab === 'AVOID' ? 'Don’t buy. Sell if you hold it.' : lab === 'NA' ? 'No call for this stock.' : 'Don’t buy yet.');
  }
  function firstSentence(t) {
    t = T(t).replace(/\s+/g, ' ').trim(); if (!t) return '';
    var m = t.match(/^.*?[.!?](?=\s|$)/);
    return m ? m[0] : t;
  }
  function stockSummary(S, ui) {
    var st = O(O(ui).stock), d = st.info;
    if (!isObj(d)) return '';
    var sc = simpleCall(S, ui), c = O(d.call);
    var sent = firstSentence(c.headline) || firstSentence(d.summary);
    var r = O(st.rating), rt = '';
    if (r.ok === true && r.none !== true) {
      rt = r.rated === true ? '<span class="stk-rate ' + ratTone(r.rating) + '"><span>Rating</span><b class="num">' + (N(r.rating) === null ? DASH : Math.round(N(r.rating))) + '</b>' +
        (N(r.rank) ? '<span class="num">· #' + grp(String(N(r.rank))) + '</span>' : '') + '</span>'
        : '<span class="stk-rate mut"><span>Rating</span><b>Not rated</b></span>';
    }
    var lvl = sc.lv.length ? '<p class="ss-lv num">' + sc.lv.map(function (x) { return '<span>' + esc(x[0]) + ' <b class="' + (x[2] || '') + '">' + esc(x[1]) + '</b></span>'; }).join(' · ') + '</p>' : '';
    var nt = sc.note ? esc(sc.note).replace(/\.$/, '') : '';
    return '<section class="stk-sum" id="st-sumcard" aria-label="Summary"><p class="ss-top"><b class="ss-w ' + sc.cls + '">' + esc(sc.word) + '</b>' +
      (nt ? '<span class="ss-n"> — ' + (sc.lv.length ? nt : nt.charAt(0).toLowerCase() + nt.slice(1)) + '</span>' : '') + '</p>' +
      (sent ? '<p class="ss-s">' + esc(sent) + '</p>' : '') + lvl + rt + '</section>';
  }

  /* ---------- buy verdict card ---------- */
  var CALLS = { BUY: { cls: 'buy', rail: 'k-buy', icon: 'up' }, WAIT: { cls: 'wait', rail: 'k-trim', icon: 'clock' }, AVOID: { cls: 'avoid', rail: 'k-sell', icon: 'x' }, NA: { cls: 'na', rail: 'k-info', icon: 'info' } };
  var CAVEAT = 'Rule-based and tested on past data. Losses happen; the stop limits them, it does not remove them.';
  function pcs(v) { var n = N(v); return n === null ? '' : pc(n, true, true); }
  /* a collapsed row on the verdict card: tap to open (state in ui.vOpen) */
  function colRow(ui, key, label, sub, inner) {
    var open = !!O(O(ui).vOpen)[key];
    return '<div class="vcol' + (open ? ' open' : '') + '"><button type="button" class="vcb" data-c="vopen" data-id="' + key + '" aria-expanded="' + open + '"><b>' + esc(label) + '</b>' + (sub ? '<em>' + esc(sub) + '</em>' : '') + ic('chev') + '</button>' +
      (open ? '<div class="vcc">' + inner + '</div>' : '') + '</div>';
  }
  function histBlock(c, hz) {
    var h = O(c.hist), n = N(h.n), txt = T(h.text).trim();
    var hasStats = n !== null && n > 0;
    var d = N(h.horizonDays) || N(c.horizonDays) || hz;
    if (!hasStats && !txt) return '<div class="vhist none">' + ic('info') + '<div><b>No tested history for this call</b><p>There is not enough past data in this score band to show how it played out.</p></div></div>';
    var tile = function (k, v, cls) { return '<div class="vt"><div class="k">' + k + '</div><div class="v num ' + (cls || '') + '">' + v + '</div></div>'; };
    var win = N(h.winPct), avg = N(h.avgPct), med = N(h.medianPct), wor = N(h.worstPct);
    return '<div class="vhist"><div class="vhh">' + ic('flask') + '<b>What happened before</b>' + (d ? '<span>over ' + cnt(d) + ' trading days</span>' : '') + '</div>' +
      (txt ? '<p class="vhx">' + esc(txt) + '</p>' : '') +
      (hasStats ? '<div class="vts">' + tile('Gained', win !== null && win > 0 ? pc(win) : DASH) + tile('Average', avg !== null ? pc(avg, true) : DASH, avg === null ? '' : tone(avg)) +
        tile('Median', med !== null ? pc(med, true) : DASH, med === null ? '' : tone(med)) + tile('Worst', wor !== null ? pc(wor, true) : DASH, wor === null ? '' : tone(wor)) + '</div>' +
        '<div class="vhn">' + cnt(n) + ' past cases in the same score band, after charges</div>' : '') + '</div>';
  }
  function pointsBlock(pts) {
    var rows = A(pts).filter(function (p) { return T(p.label).trim(); });
    if (!rows.length) return '';
    return '<div class="vpts">' + rows.map(function (p) {
      var v = N(p.pts), mx = N(p.max) > 0 ? N(p.max) : 20, w = v === null ? 0 : Math.max(0, Math.min(100, v / mx * 100));
      return '<div class="vpt"><span class="l">' + esc(shortPt(p.label)) + '</span><i><b style="width:' + w.toFixed(0) + '%"></b></i><span class="num">' + (v === null ? DASH : v.toFixed(1)) + '<small>/' + mx + '</small></span></div>';
    }).join('') + '</div>';
  }
  function verdictCard(S, ui) {
    var st = O(O(ui).stock), info = st.info;
    if (!isObj(info) || !isObj(info.call)) return '';
    var c = info.call, lab = T(c.label).trim().toUpperCase(), k = CALLS[lab];
    if (!k) return '';
    var ltp = N(info.ltp), sym = T(st.sym).trim();
    var hz = N(c.horizonDays) > 0 ? N(c.horizonDays) : (N(O(c.hist).horizonDays) > 0 ? N(O(c.hist).horizonDays) : 0);
    if (O(ui).fullCards !== true) {
      var sc = simpleCall(S, ui);
      var inner = (sc.note ? '<span>' + esc(sc.note) + '</span>' : '') + sc.lv.map(function (x) { return '<span class="' + (x[2] || '') + '">' + esc(x[0]) + ' <b>' + esc(x[1]) + '</b></span>'; }).join('');
      return '<section class="card vd vsim" id="st-vcard"><span class="vbig ' + sc.cls + '">' + esc(sc.word) + '</span><div class="vsimple">' + inner + '</div></section>';
    }
    var head = T(c.headline).trim(), reasons = texts(c.reasons).slice(0, 8);
    var pillText = lab === 'BUY' && c.proven !== true ? 'BUY CANDIDATE' : lab === 'NA' ? 'NOT RATED' : lab;
    var h = '<section class="card rail ' + k.rail + ' vd vd-' + k.cls + '" id="st-vcard" aria-label="' + esc('SwingEdge call for ' + (sym || 'this stock') + ': ' + lab) + '"><div class="vdb">' +
      '<div class="vtop"><div class="vl"><div class="vk">Rule-based call</div>' + bandLine(c.band) + '<span class="vpill ' + k.cls + '">' + ic(k.icon) + pillText + '</span></div>' +
      (lab === 'NA' ? '' : '<div class="vscore">' + scoreRing(c.score, k.cls, 60) + '<span class="vsl">setup score</span></div>') + '</div>' +
      (head ? '<p class="vhead">' + esc(head) + '</p>' : '') +
      (T(c.evidence).trim() && lab !== 'NA' ? '<div class="vevid ' + (c.proven === true ? 'ok' : 'warn') + '">' + ic(c.proven === true ? 'check' : 'info') + '<div><b>' + (c.proven === true ? 'Live record' : 'Tested record, 2022–Jan 2025') + '</b><span>' + esc(T(c.evidence).trim()) + '</span></div></div>' : '') +
      (lab === 'BUY' ? trackLine(S) : '') +
      (lab === 'NA' ? '' : pointsBlock(c.points));
    var lo = N(c.entryLow), hi = N(c.entryHigh), stp = N(c.stop), t1 = N(c.t1), t2 = N(c.t2);
    var levels = lab !== 'AVOID' && ((lo > 0 && hi > 0) || stp > 0 || t1 > 0 || t2 > 0);
    if (levels) {
      var zone = lo > 0 && hi > 0 ? (Math.round(lo * 100) === Math.round(hi * 100) ? px(lo) : px(Math.min(lo, hi)) + ' – ' + pxBare(Math.max(lo, hi))) : DASH;
      var lc = function (kk, v, p, cls) { return '<div><div class="k">' + kk + '</div><div class="v num ' + (cls || '') + '">' + (v > 0 ? pxBare(v) : DASH) + '</div><div class="p num ' + (cls || '') + '">' + (v > 0 ? (pcs(p !== null ? p : pctOf(v, ltp)) || DASH) : '') + '</div></div>'; };
      var rr = N(c.rr);
      h += '<div class="vzone"><span class="k">' + (lab === 'WAIT' ? 'Entry zone if it sets up' : 'Entry zone') + '</span><span class="v num">' + zone + '</span></div>' +
        '<div class="lv vlv">' + lc('Stop-loss', stp, N(c.stopPct), 'down') + lc('Target 1', t1, N(c.t1Pct), 'up') + lc('Target 2', t2, N(c.t2Pct), 'up') + '</div>' +
        '<div class="vmeta"><span>Reward : risk <b class="num">' + (rr !== null && rr > 0 ? '1 : ' + (rr > 99 ? '>99' : rr.toFixed(1)) : DASH) + '</b></span>' +
        '<span>Horizon <b>' + (hz > 0 ? 'about ' + cnt(hz) + ' trading days' : DASH) + '</b></span></div>';
      var q = N(c.qty);
      if (lab === 'BUY' && q !== null && q > 0) {
        h += '<div class="vpos">' + ic('shield') + '<div><b>Position size for your settings</b><span><b class="num">' + qtyStr(q) + '</b> share' + (q === 1 ? '' : 's') + ' · invest <b class="num">' + rs(c.investRs) + '</b> · at risk <b class="num down">' + rs(c.riskRs) + '</b> if the stop hits</span></div></div>';
      }
    } else if (lab === 'AVOID') {
      h += '<div class="vavoid">' + ic('x') + '<span>No entry levels are shown: this stock fails the trend and quality checks.</span></div>';
    }
    if ((lab === 'WAIT' || lab === 'NA') && T(c.waitFor).trim()) h += '<div class="vwait">' + ic('clock') + '<div><b>What would make it a buy candidate</b><span>' + esc(T(c.waitFor).trim()) + '</span></div></div>';
    if (levels && T(c.exitRule).trim()) h += '<div class="vwait">' + ic('flag') + '<div><b>How the tested plan exits</b><span>' + esc(T(c.exitRule).trim()) + '</span></div></div>';
    if (reasons.length) h += colRow(ui, 'why', lab === 'AVOID' ? 'Why it fails' : 'Why this call', reasons.length + (reasons.length === 1 ? ' reason' : ' reasons'), '<ul class="vrs">' + reasons.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>');
    h += colRow(ui, 'hist', 'What happened before', hz > 0 ? 'over ' + cnt(hz) + ' trading days' : '', histBlock(c, hz));
    h += '<p class="vcav">' + ic('info') + '<span>' + esc(T(c.caveat).trim() || CAVEAT) + '</span></p>';
    if (levels) {
      h += '<div class="btns">' + btn('target-from-call', sym, 'Set these as my target', 'grow', { icon: 'target', disabled: !sym }) + '</div>' +
        '<p class="vnote">SwingEdge never places orders. You trade with your own broker.</p>';
    }
    return h + '</div></section>';
  }

  /* ---------- targets: sheet ---------- */
  function targetCalc(ltp, target, stop) {
    var l = N(ltp), t = N(target), s = N(stop), ok = l !== null && l > 0;
    var row = function (lab, v, p) { return '<div><span>' + lab + '</span><b class="' + (p === null ? '' : tone(p)) + '">' + (v > 0 && p !== null ? pc(p, true, true) + ' from the last price' : DASH) + '</b></div>'; };
    var h = '<div><span>Last price</span><b>' + (ok ? px(l) : DASH) + '</b></div>' +
      row('Target ' + (t > 0 ? px(t) : DASH), t, ok && t > 0 ? (t / l - 1) * 100 : null) + row('Stop ' + (s > 0 ? px(s) : DASH), s, ok && s > 0 ? (s / l - 1) * 100 : null);
    if (ok && t > 0 && s > 0 && t > l && s < l) h += '<div><span>Reward : risk</span><b>1 : ' + (((l - s) / (t - l)) > 99 ? '>99' : ((l - s) / (t - l)).toFixed(2)) + '</b></div>';
    else if (ok && t > 0 && s > 0 && ((t > l) === (s > l))) h += '<div><span class="mut">The target and the stop are on the same side of the last price.</span></div>';
    return h;
  }
  function qchips(label, list) {
    return '<div class="qrow"><span class="ql">' + esc(label) + '</span>' + list.map(function (x) {
      return '<button type="button" class="qc" data-c="tgt-pct" data-id="' + x[0] + '">' + esc(x[1]) + '</button>';
    }).join('') + '</div>';
  }
  function targetSheet(S, ui, data) {
    var sym = T(data.id).trim().toUpperCase(), ltp = N(data.ltp), cur = targetOf(S, sym);
    var has = !!cur && (N(cur.target) > 0 || N(cur.stop) > 0);
    var tv = data.target !== undefined ? data.target : (cur ? cur.target : 0), sv = data.stop !== undefined ? data.stop : (cur ? cur.stop : 0), nv = data.note !== undefined ? data.note : (cur ? cur.note : '');
    return shell('Target for ' + (sym || 'stock'),
      '<p class="lead">Get an alert when <b>' + esc(sym || 'this stock') + '</b> reaches a price you choose' + (ltp > 0 ? '. Last price <b>' + px(ltp) + '</b>' : '') + '. This tracks the price only; it does not place an order.</p>' +
      (ltp > 0 ? qchips('Target', [['t5', '+5%'], ['t10', '+10%'], ['t20', '+20%']]) : '') +
      field('target', 'Target price', inputNum(tv), { pre: '₹', hint: 'optional if you set a stop' }) +
      (ltp > 0 ? qchips('Stop', [['s5', '−5%'], ['s8', '−8%']]) : '') +
      field('stop', 'Stop price', inputNum(sv), { pre: '₹', hint: 'optional if you set a target' }) +
      field('note', 'Note', T(nv).slice(0, 80), { mode: 'text', max: 80, ph: 'e.g. book half here', enter: 'done', hint: 'optional' }) +
      '<div class="calc" id="calc">' + targetCalc(ltp, tv, sv) + '</div><div class="formerr" id="formerr" hidden></div>' +
      (has ? '<div class="btns"><button type="button" class="btn dan ghost grow" data-c="target-clear" data-id="' + esc(sym) + '">' + ic('trash') + 'Remove this target</button></div>' : ''),
      btn('sheet-close', null, 'Cancel', 'ghost') + btn('submit', null, has ? 'Update target' : 'Save target', 'pri', { icon: 'check' }));
  }

  /* ---------- targets: Trades tab ---------- */
  function targetTrack(tgt, stp, ref, ltp) {
    var ms = [];
    if (stp > 0) ms.push({ k: 'stop', v: stp, l: 'Stop' });
    if (ref > 0) ms.push({ k: 'ref', v: ref, l: 'Set at' });
    if (tgt > 0) ms.push({ k: 'tgt', v: tgt, l: 'Target' });
    if (ms.length < 2) return '';
    ms.sort(function (a, b) { return a.v - b.v; });
    var lo = ms[0].v, hi = ms[ms.length - 1].v;
    var P = function (v) { return hi > lo ? Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100)) : 50; };
    var fill = '', now = '';
    if (ref > 0 && ltp > 0) {
      var a = P(ref), b = P(ltp), toward = tgt > 0 && (ltp - ref) * (tgt - ref) > 0;
      fill = '<i class="tp-f ' + (toward ? 'g' : 'r') + '" style="left:' + Math.min(a, b).toFixed(1) + '%;width:' + Math.abs(a - b).toFixed(1) + '%"></i>';
      now = '<i class="tp-now" style="left:' + b.toFixed(1) + '%"></i>';
    }
    return '<div class="tprog" role="img" aria-label="' + esc('Price now ' + (ltp > 0 ? pxBare(ltp) : 'unknown') + ', between your stop and your target') + '"><div class="tp-rail"><i class="tp-bar"></i>' + fill +
      ms.map(function (m) { return '<i class="tp-m ' + m.k + '" style="left:' + P(m.v).toFixed(1) + '%"></i>'; }).join('') + now + '</div>' +
      '<div class="tp-cells">' + ms.map(function (m) { return '<div class="tp-c ' + m.k + '"><span class="k">' + m.l + '</span><b class="num">' + px(m.v) + '</b></div>'; }).join('') + '</div></div>';
  }
  function targetRow(x, ui, now) {
    var sym = T(x.sym).trim(), nm = T(x.name).trim(), stt = T(x.status).trim().toUpperCase();
    var tgt = N(x.target) > 0 ? N(x.target) : 0, stp = N(x.stop) > 0 ? N(x.stop) : 0, ref = N(x.refPrice) > 0 ? N(x.refPrice) : 0, ltp = N(x.ltp) > 0 ? N(x.ltp) : 0;
    var hitT = stt === 'HIT_TARGET', hitS = stt === 'HIT_STOP';
    var toT = N(x.toTargetPct), toS = N(x.toStopPct), prog = N(x.progressPct);
    if (toT === null && tgt > 0 && ltp > 0) toT = (tgt / ltp - 1) * 100;
    if (toS === null && stp > 0 && ltp > 0) toS = (stp / ltp - 1) * 100;
    var pill = hitT ? tag('buy', 'HIT TARGET', 'check') : hitS ? tag('sell', 'HIT STOP', 'down') : tag('info', 'ACTIVE', 'target');
    var when = (hitT || hitS) && ts(x.hitAt) !== null ? '<span class="tw">' + esc(dm(x.hitAt, now) + ', ' + hm(x.hitAt)) + '</span>' : (ts(x.setAt) !== null ? '<span class="tw">set ' + esc(dm(x.setAt, now)) + '</span>' : '');
    var pend1 = pend(ui, 'clearTarget:' + sym), conf = !!O(ui.confirmTarget)[sym];
    var main = '<button type="button" class="tmain" data-c="stock" data-id="' + esc(sym) + '" data-name="' + esc(nm) + '" aria-label="' + esc('Open ' + sym) + '">' +
      '<span class="th"><span class="tn"><b>' + esc(sym) + '</b><span class="ws">' + (nm && nm !== sym ? esc(nm) : '&nbsp;') + '</span></span>' +
      '<span class="sp"><span class="num">' + px(ltp) + '</span><span class="num ' + tone(x.dayChgPct) + '">' + (N(x.dayChgPct) === null ? '' : pc(x.dayChgPct, true, true)) + '</span></span></span>' +
      '<span class="tpl">' + pill + when + '</span>' + targetTrack(tgt, stp, ref, ltp) +
      '<span class="tst">' + (hitT ? '<span class="up"><b>Target reached</b></span>' : hitS ? '<span class="down"><b>Stop reached</b></span>' : '') +
      (!hitT && !hitS && tgt > 0 ? '<span>To target <b class="num ' + (toT !== null && toT > 0 ? 'up' : 'flat') + '">' + (toT === null ? DASH : pc(toT, true, true)) + '</b></span>' : '') +
      (!hitT && !hitS && stp > 0 ? '<span>To stop <b class="num ' + (toS !== null && toS < 0 ? 'down' : 'flat') + '">' + (toS === null ? DASH : pc(toS, true, true)) + '</b></span>' : '') +
      (tgt > 0 && prog !== null && !hitT && !hitS ? '<span class="mut">' + Math.round(Math.max(0, Math.min(100, prog))) + '% of the way</span>' : '') + '</span>' +
      (T(x.note).trim() ? '<span class="tnote">' + esc(T(x.note).trim()) + '</span>' : '') + '</button>';
    var act = conf
      ? '<div class="tconf"><span>Remove this target?</span>' + btn('target-clear-yes', sym, 'Remove', 'sm dan', { busy: pend1, disabled: !sym }) + btn('target-clear-no', sym, 'Keep', 'sm ghost') + '</div>'
      : '<div class="tact"><button type="button" class="tclr" data-c="target-clear-ask" data-id="' + esc(sym) + '"' + (!sym || pend1 ? ' disabled' : '') + ' aria-label="' + esc('Clear the target for ' + sym) + '">' + ic('trash') + 'Clear</button></div>';
    return '<article class="card rail trow ' + (hitT ? 'k-hit' : hitS ? 'k-sell' : 'k-info') + '">' + main + act + '</article>';
  }
  function targetsSection(S, ui) {
    var rows = A(S.targets).filter(function (x) { return T(x.sym).trim(); }), now = ui.now;
    rows = rows.map(function (x, i) { return { x: x, i: i }; }).sort(function (a, b) {
      var ha = /^HIT_/.test(T(a.x.status)) ? 0 : 1, hb = /^HIT_/.test(T(b.x.status)) ? 0 : 1;
      return ha - hb || (ha === 0 ? (N(b.x.hitAt) || 0) - (N(a.x.hitAt) || 0) : (N(b.x.setAt) || 0) - (N(a.x.setAt) || 0)) || a.i - b.i;
    }).map(function (o) { return o.x; });
    var h = '<div class="sec" id="targets"><h2>My targets</h2>' + (rows.length ? '<span class="cnt">' + rows.length + '</span>' : '') + '<span class="sp"></span>' +
      (rows.length ? btn('search', null, 'Add', 'sm', { icon: 'plus' }) : '') + '</div>';
    if (!rows.length) {
      return h + '<div class="empty"><div class="ei">' + ic('target') + '</div><h3>No price targets yet</h3>' +
        '<p>Open any stock, tap “Set target”, and enter a target price and an optional stop. SwingEdge checks it on every scan and alerts you when the price gets there.</p>' +
        '<div class="btns">' + btn('search', null, 'Find a stock', 'sm', { icon: 'search' }) + '</div></div>';
    }
    var all = ui.targetsAll === true, shown = all ? rows : rows.slice(0, 3);
    return h + shown.map(function (x) { return targetRow(x, ui, now); }).join('') +
      (rows.length > 3 ? '<button type="button" class="linkbtn tmore" data-c="targets-all">' + (all ? 'Show fewer' : 'Show all ' + rows.length) + '</button>' : '');
  }
  function targetHitCard(t, ui, now) {
    var sym = T(t.sym).trim(), stt = T(t.status).trim().toUpperCase(), hitT = stt === 'HIT_TARGET';
    var lvl = hitT ? N(t.target) : N(t.stop);
    return '<article class="card rail ' + (hitT ? 'k-hit' : 'k-sell') + '"><div class="cb">' +
      '<div class="hd"><div class="who"><div class="sym">' + (hitT ? tag('buy', 'TARGET HIT', 'target') : tag('sell', 'STOP HIT', 'down')) + symBtn(t.sym, t.name) + '</div>' +
      '<div class="sub">Your ' + (hitT ? 'target ' : 'stop ') + px(lvl) + (ts(t.hitAt) !== null ? ' · ' + esc(dm(t.hitAt, now) + ', ' + hm(t.hitAt)) : '') + '</div></div>' +
      '<div class="px"><div class="ltp">' + px(t.ltp) + '</div><div class="ltpl num ' + tone(t.dayChgPct) + '">' + (N(t.dayChgPct) === null ? '' : pc(t.dayChgPct, true, true) + ' today') + '</div></div></div>' +
      '<div class="note">' + esc((sym || 'This stock') + (hitT ? ' reached the target you set. Decide whether to book it, move the target or leave it.' : ' fell to the stop you set. Check the chart and decide what to do.')) + '</div>' +
      (T(t.note).trim() ? '<div class="note sm">Your note: ' + esc(T(t.note).trim()) + '</div>' : '') +
      '<div class="btns">' + btn('stock', sym, 'Open ' + (sym || 'stock'), 'grow', { disabled: !sym }) +
      btn('target-clear', sym, 'Clear target', 'ghost', { disabled: !sym || pend(ui, 'clearTarget:' + sym), busy: pend(ui, 'clearTarget:' + sym) }) + '</div></div></article>';
  }

  /* ---------- ranked ideas ---------- */
  function ideaRow(x, i, full) {
    var sym = T(x.sym).trim(); if (!sym) return '';
    var nm = T(x.name).trim(), lab = T(x.label).trim().toUpperCase() || 'BUY', k = CALLS[lab] || CALLS.BUY;
    var sv = (Array.isArray(x.spark) ? x.spark : []).map(N), up = sv.length > 1 && sv[sv.length - 1] !== null && sv[0] !== null ? sv[sv.length - 1] >= sv[0] : true;
    var lo = N(x.entryLow), hi = N(x.entryHigh);
    var zone = lo > 0 && hi > 0 ? (Math.round(lo) === Math.round(hi) ? emaNum(lo) : emaNum(Math.min(lo, hi)) + '–' + emaNum(Math.max(lo, hi))) : DASH;
    var rr = N(x.rr), hz = N(x.horizonDays);
    var rp = function (v) { var n = N(v); return n === null ? DASH : n >= 100 ? Math.round(n).toLocaleString('en-IN') : emaNum(n); };
    var zone2 = lo > 0 && hi > 0 ? (Math.round(lo) === Math.round(hi) ? rp(lo) : rp(Math.min(lo, hi)) + '–' + rp(Math.max(lo, hi))) : DASH;
    return '<button type="button" class="srow idea2" data-c="stock" data-id="' + esc(sym) + '" data-name="' + esc(nm) + '">' +
      '<span class="i1">' + scoreRing(x.score, k.cls, 38) + '<span class="wn"><b>' + esc(sym) + '</b>' + (lab !== 'BUY' ? '<span class="ws">' + esc(lab) + '</span>' : '') + '</span>' +
      '<span class="sp"><span class="num">' + px(x.ltp) + '</span><span class="num ' + tone(x.dayChgPct) + '">' + (N(x.dayChgPct) === null ? '' : pc(x.dayChgPct, true, true)) + '</span></span></span>' +
      '<span class="i2"><span class="iz"><i>Buy zone</i><b class="num">' + zone2 + '</b></span><span><i>Stop</i><b class="num down">' + rp(x.stop) + '</b></span><span><i>Target</i><b class="num up">' + rp(x.t1) + '</b></span>' +
      ((rr !== null && rr > 0 && full) ? '<span class="irr"><i>Gain : loss</i><b class="num">' + (rr > 99 ? '>99' : rr.toFixed(1)) + '×</b></span>' : '') + '</span>' +
      '</button>';
  }
  function ideasBlock(S, where, ui) {
    var rows = A(S.ideas).filter(function (x) { return T(x.sym).trim(); }), today = where === 'today';
    var show = today ? rows.slice(0, 5) : rows.slice(0, 15);
    var hz = rows.length ? N(rows[0].horizonDays) : null;
    var h = sech('Best setups now', { id: 'ideas', cnt: rows.length ? (today && rows.length > 5 ? 'top 5 of ' + rows.length : rows.length) : '',
      info: ['ideas', 'Stocks with the strongest trends today, ranked by a 0–100 setup score (the ring). Hold up to ' + (hz > 0 ? cnt(hz) : 60) + ' days. Gain : loss is how far the target is compared with the stop. A screen, not a guarantee.', 'About these setups'],
      right: today && rows.length ? '<button type="button" class="linkbtn" data-c="tab" data-id="setups">See all</button>' : '' }, ui);
    if (!rows.length) {
      return today ? h + '<p class="none">The ranked list fills after the next full scan (2:45 pm or Scan now).</p>'
        : h + '<div class="empty"><div class="ei">' + ic('layers') + '</div><h3>No ranked setups yet</h3><p>The ranked list fills after the next full scan (2:45 pm or Scan now).</p></div>';
    }
    return h + '<div class="card mv">' + show.map(function (x, i) { return ideaRow(x, i, !today); }).join('') + '</div>';
  }

  /* ---------- full-screen chart chrome ---------- */
  var CF_RANGES = [['1M', 21], ['3M', 63], ['6M', 126], ['1Y', 252], ['3Y', 756], ['All', 0]];
  /* n = bars loaded: a chip shows only when the data covers it (All always; 3 default chips until n is known) */
  function cfRangeChips(on, listing, n) {
    n = N(n) > 0 ? N(n) : 0;
    var keys = CF_RANGES.filter(function (r) { return r[0] === 'All' || (n ? r[1] <= n : r[1] > 0 && r[1] <= 252) && (!listing || r[1] <= 63); }).map(function (r) { return r[0]; });
    if (listing && keys.indexOf('3M') < 0) keys.unshift('3M');
    return keys.map(function (k) {
      return '<button type="button" class="rchip' + (k === on ? ' on' : '') + '" data-c="cf-range" data-id="' + k + '" aria-pressed="' + (k === on) + '"><span>' + (listing && k === 'All' ? 'Since listing' : k) + '</span></button>';
    }).join('');
  }
  function cfToggles(ui) {
    var on = emaOn(ui), o = O(O(ui).cfOpts), lv = o.levels !== false, vol = o.vol !== false;
    var e = EMAS.map(function (k) {
      return '<button type="button" class="cfe' + (on[k] ? ' on' : '') + '" data-c="cf-ema" data-id="' + k + '" aria-pressed="' + (on[k] ? 'true' : 'false') + '" style="--c:' + EMA_COL[k] + '"><i></i>' + k + '<em class="sr-only"> day EMA</em></button>';
    }).join('');
    return '<div class="cfrow"><span class="cfl">EMA</span>' + e + '</div>' +
      '<div class="cfrow"><button type="button" class="cfp' + (lv ? ' on' : '') + '" data-c="cf-levels" aria-pressed="' + (lv ? 'true' : 'false') + '">' + ic('target') + 'Levels</button>' +
      '<button type="button" class="cfp' + (vol ? ' on' : '') + '" data-c="cf-vol" aria-pressed="' + (vol ? 'true' : 'false') + '">' + ic('trades') + 'Volume</button>' +
      '<button type="button" class="cfp" data-c="cf-reset">' + ic('reset') + 'Reset</button></div>';
  }
  function cfBars(res) {
    res = O(res);
    return Math.min(nums(res.c).length, nums(res.o).length, nums(res.h).length, nums(res.l).length);
  }
  function cfHead(S, ui, sym) {
    var st = O(ui.stock), info = O(st.info), cf = O(ui.cf), res = O(cf.res), name = T(info.name).trim() || T(st.name).trim() || T(res.name).trim();
    var ltp = N(info.ltp), pct = N(info.dayChgPct);
    if (!(ltp > 0)) { var c = nums(res.c); if (c.length) { ltp = c[c.length - 1]; if (c.length > 1 && c[c.length - 2] > 0 && pct === null) pct = (c[c.length - 1] / c[c.length - 2] - 1) * 100; } }
    return '<div class="cfid"><b class="clip">' + (T(sym).trim() ? esc(T(sym).trim()) : DASH) + '</b><span class="clip">' + (name && name !== T(sym).trim() ? esc(name) : '&nbsp;') + '</span></div>' +
      '<div class="cfpx"><span class="num big">' + px(ltp) + '</span><span class="num ' + tone(pct) + '">' + (pct === null ? '' : arrow(pct) + pc(Math.abs(pct), false, true)) + '</span></div>' +
      '<button type="button" class="iconbtn" data-c="sheet-close" aria-label="Close the full-screen chart">' + ic('x') + '</button>';
  }
  function cfMsg(ui) {
    var cf = O(ui.cf), res = isObj(cf.res) ? cf.res : null;
    if (!res) {
      if (T(cf.err).trim()) return '<div class="cfm">' + ic('warn') + '<span>' + esc(T(cf.err).trim()) + '</span>' + btn('cf-retry', null, 'Retry', 'sm') + '</div>';
      return '<div class="cfm"><span class="spin"></span><span>Loading price history…</span></div>';
    }
    if (cfBars(res) < 5) return '<div class="cfm">' + ic('info') + '<span>Not enough price history to draw a chart.</span></div>';
    if (cf.loading === true && cf.have500 !== true) return '<div class="cfm mini"><span class="spin"></span><span>Loading the longer history…</span></div>';
    return '';
  }
  function cfTypeBtns(type, cmd) {
    return '<span class="cfty" role="group" aria-label="Chart type">' + [['candle', 'Candles', 'candle'], ['line', 'Line', 'chart']].map(function (t) {
      var on = (type === 'line') === (t[0] === 'line');
      return '<button type="button" class="' + (on ? 'on' : '') + '" data-c="' + (cmd || 'cf-type') + '" data-id="' + t[0] + '" aria-pressed="' + on + '" aria-label="' + t[1] + '">' + ic(t[2]) + '</button>';
    }).join('') + '</span>';
  }
  function cfSheet(S, ui, data) {
    var sym = T(data.id).trim() || T(O(ui.cf).sym).trim(), msg = cfMsg(ui);
    return '<div class="scrim"></div><section class="sheet full cfs" role="dialog" aria-modal="true" aria-label="' + esc((sym || 'Stock') + ' full-screen chart') + '">' +
      '<div class="sh cfh" id="cf-head">' + cfHead(S, ui, sym) + '</div>' +
      '<div class="cfbar"><div class="rc" id="cf-rng" role="group" aria-label="Chart range">' + cfRangeChips(T(O(ui.cfOpts).rangeOn), isObj(O(O(ui.stock).info).listing), cfBars(O(ui.cf).res)) + '</div><span class="cfsp"></span><span id="cf-typ">' + cfTypeBtns(T(O(ui.cfOpts).type)) + '</span>' + cfIndBtn() + '</div>' +
      '<div class="cfro" id="cf-ro" aria-live="off" hidden></div>' +
      '<div class="cfstage" id="cf-stage"><canvas id="cf-canvas" class="cfcv" role="img" aria-label="' + esc((sym || 'Stock') + ' price chart. Pinch to zoom, drag to pan, press and hold for a crosshair.') + '"></canvas>' +
      '<div class="cfmsg" id="cf-msg"' + (msg ? '' : ' hidden') + '>' + msg + '</div></div>' +
      '</section>';
  }
  /* readout for one bar (b = CM.barInfo result) */
  function dateFull(t) { var n = ts(t); if (n === null) return DASH; var d = ist(n); return WD[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); }
  function dateShort(t) { var n = ts(t); if (n === null) return DASH; var d = ist(n); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + String(d.getUTCFullYear()).slice(2); }
  /* strip above the full chart: O H L C + change on one line; date, volume, EMAs and active studies (extra = prebuilt html) on the next */
  function cfReadout(b, extra) {
    b = O(b);
    var chg = N(b.chg), v = N(b.v), c = N(b.c), o = N(b.o), t = chg === null ? (c !== null && o !== null ? tone(c - o) : '') : tone(chg);
    var h = '<div class="r1"><span>O <b class="num">' + pxBare(b.o) + '</b></span><span>H <b class="num">' + pxBare(b.h) + '</b></span><span>L <b class="num">' + pxBare(b.l) + '</b></span><span>C <b class="num ' + t + '">' + pxBare(b.c) + '</b></span>' +
      '<span class="num ' + t + '">' + (chg === null ? '' : arrow(chg) + pc(Math.abs(chg), false, true)) + '</span></div>' +
      '<div class="r2"><span class="rd">' + esc(dateShort(b.d)) + '</span><span>Vol <b class="num">' + (v !== null && v > 0 ? volTxt(v) : DASH) + '</b></span>';
    A(b.emas).forEach(function (e) {
      var k = N(e.k);
      h += '<span><i style="background:' + (EMA_COL[k] || '#a9b6c4') + '"></i>EMA ' + (k === null ? DASH : k) + ' <b class="num">' + pxBare(e.v) + '</b></span>';
    });
    return h + (extra || '') + '</div>';
  }
  /* small readout above the inline chart; null = idle hint */
  function croHtml(b) {
    if (!b) return '';
    b = O(b);
    var chg = N(b.chg), v = N(b.v);
    return '<span class="cro-a"><b>' + esc(dateFull(b.d)) + '</b><span class="num"> C ' + pxBare(b.c) + '</span> <span class="num ' + tone(chg) + '">' + (chg === null ? '' : arrow(chg) + pc(Math.abs(chg), false, true)) + '</span></span>' +
      '<span class="cro-b num">O ' + pxBare(b.o) + ' · H ' + pxBare(b.h) + ' · L ' + pxBare(b.l) + ' · Vol ' + (v !== null && v > 0 ? volTxt(v) : DASH) + '</span>';
  }

  function view(S, ui) {
    S = O(S); ui = O(ui);
    if (ts(ui.now) === null) ui.now = Date.now();
    if (ui.tab === 'trades' || ui.tab === 'portfolio') return portTab(S, ui);
    if (ui.tab === 'alerts') return alerts(S, ui);
    if (ui.tab === 'calls') return callsView(S, ui);
    if (ui.tab === 'setups') return setups(S, ui);
    if (ui.tab === 'money') return money(S, ui);
    if (ui.tab === 'markets') return marketsView(S, ui);
    if (ui.tab === 'funds') return fundsView(S, ui);
    if (ui.tab === 'bot') return today(S, ui);
    return today(S, ui);
  }




  /* ---------- Today, simple: one line per job ---------- */
  function doLine(x) {
    var t = O(x.it), q = N(t.qty) || 0, half = Math.floor(q / 2);
    if (x.type === 'trade') {
      if (t.action === 'BOOK_HALF') return { v: 'SELL ' + half, c: 'warn', s: 'Sell ' + half + ' of ' + q + ' shares (target 1 reached). Keep the other ' + (q - half) + ' and move the stop-loss to ' + pq(t.entry) + '.' };
      if (t.action === 'TIME_EXIT') return { v: 'SELL ALL', c: 'down', s: 'Sell all ' + q + ' shares before 3:20 pm — the ' + (N(t.maxDays) || 6) + '-day holding time is over.' };
      return { v: 'SELL ALL', c: 'down', s: 'Sell all ' + q + ' shares now at market. ' + T(t.actionNote).replace(/\s*Sell at market now\.?/i, '') };
    }
    if (x.type === 'holding') {
      if (t.verdict === 'TRIM') return { v: 'SELL ' + half, c: 'warn', s: 'From your portfolio: sell ' + half + ' of ' + q + ' shares. ' + T(t.headline) };
      return { v: 'SELL ALL', c: 'down', s: 'From your portfolio: sell all ' + q + ' shares. ' + T(t.headline) };
    }
    if (x.type === 'target') return { v: 'CHECK', c: 'neutral', s: 'Your own ' + (/STOP/.test(T(t.status)) ? 'stop' : 'target') + ' was reached. Open it and decide: sell, or move the level.' };
    return null;
  }
  function optToday(S) {
    var op = A(S.optOpen), rec = O(S.optRecord), h = '';
    if (!op.length) return '';
    h += '<div class="sec"><h2>Options · paper only</h2><span class="cnt">' + op.length + '</span></div><div class="hint hintpad">' + ic('warn') + '<span class="t">This rule lost money in 2014–2026 tests. Don’t trade it; it’s tracked only to watch.</span></div>';
    h += tbl(['Option', 'Do', 'Lots', 'Limit', 'SL', 'Target', 'Index SL'], op.map(function (t) {
      var fresh = Date.now() - (ts(t.openedAt) || 0) < 25 * 60000, idx = T(t.idx) === 'BANKNIFTY' ? 'BNF' : 'NIFTY';
      return '<tr><td><b>' + idx + ' ' + (N(t.strike) || 0) + ' ' + esc(T(t.side)) + '</b></td><td class="gray"><b>PAPER</b></td><td>' + (N(t.lots) || 1) + '</td><td>₹' + (N(t.limit) || 0).toFixed(1) +
        '</td><td class="down">₹' + (N(t.stop) || 0).toFixed(1) + '</td><td class="up">₹' + (N(t.target) || 0).toFixed(1) + '</td><td class="down">' + (N(t.spotStop) > 0 ? grp(String(Math.round(N(t.spotStop)))) : DASH) + '</td></tr>';
    }));
    h += '<div class="hint hintpad"><span class="t">Exit all by 3:15 pm. Record so far: ' + (N(rec.trades) || 0) + ' trades, ' + rsS(rec.netRs) + ' per lot' + (rec.proven === true ? '' : ' (not proven yet)') + '.</span></div>';
    return h;
  }
  /* the two Today lists, worked out once (the hero counts them, the lists show them) */
  function simpleLists(S, ui, items) {
    var sells = [], cap = N(O(S.settings).capital) || 0;
    items.forEach(function (x) {
      var t = O(x.it), q = N(t.qty) || 0, half = Math.floor(q / 2), n = null, why = '';
      if (x.type === 'trade') { n = t.action === 'BOOK_HALF' ? half : q; why = 'Trade · ' + (t.action === 'BOOK_HALF' ? 'target 1 hit, book half' : t.action === 'TIME_EXIT' ? 'time is up' : 'exit now'); }
      else if (x.type === 'holding') { n = t.verdict === 'TRIM' ? half : q; why = 'Holding · ' + (t.verdict === 'TRIM' ? 'trim half' : 'sell all'); }
      if (n !== null && n > 0) sells.push({ t: t, n: n, q: q, why: why });
    });
    var held = {};
    openTrades(S).forEach(function (t) { held[T(t.sym)] = 1; });
    A(S.holdings).forEach(function (t) { held[T(t.sym)] = 1; });
    var buys = (ui.showShort === true ? newSignals(S) : []).map(function (g) {
      return { sym: g.sym, name: g.name, px: g.entryMax || g.entry, qty: N(g.qty) || 0, days: N(g.holdDays) || 6, tgt: g.t2 || g.t1, sl: g.sl, quick: true };
    });
    var used = {}; buys.forEach(function (b) { used[T(b.sym)] = 1; });
    var slot = cap > 0 ? cap / 4 : 0;
    A(S.ideas).filter(function (x) { return T(x.sym) && !held[T(x.sym)] && !used[T(x.sym)] && N(x.entryHigh) > 0 && N(x.stop) > 0; }).slice(0, 4).forEach(function (x) {
      var p = N(x.entryHigh);
      buys.push({ sym: x.sym, name: x.name, px: p, qty: slot > 0 ? Math.floor(slot / p) : 0, days: '≤' + (N(x.horizonDays) || 120), tgt: x.t2 || x.t1, sl: x.stop, trail: true });
    });
    return { sells: sells, buys: buys };
  }
  /* Today hero: money first, then what needs doing */
  function hero(S, ui, L) {
    var p = O(S.portfolio), hasH = A(S.holdings).length > 0, ot = openTrades(S).length;
    var day = N(p.dayPnlRs), dayPct = N(p.valueRs) > 0 && day !== null && N(p.valueRs) - day > 0 ? day / (N(p.valueRs) - day) * 100 : null;
    var td = function (cmd, id, n, lab) {
      return '<button type="button" class="td" data-c="' + cmd + '" data-id="' + id + '"' + (n ? '' : ' disabled') + '><b class="num">' + n + '</b><span>' + lab + '</span></button>';
    };
    return '<section class="hero" aria-label="Summary">' +
      (hasH ? '<button type="button" class="hm" data-c="tab" data-id="portfolio"><span class="hk">Portfolio value</span><span class="hv num">' + rs(p.valueRs) + '</span>' +
        '<span class="hg"><span><i>Today</i><b class="num ' + tone(day) + '">' + rs(day, true) + (dayPct !== null ? ' <small>' + pc(dayPct, true, true) + '</small>' : '') + '</b></span>' +
        '<span><i>Overall</i><b class="num ' + tone(p.pnlRs) + '">' + rs(p.pnlRs, true) + ' <small>' + pc(p.pnlPct, true) + '</small></b></span></span></button>'
        : '<button type="button" class="hm" data-c="tab" data-id="portfolio"><span class="hk">Portfolio</span><span class="hv num mut">' + DASH + '</span><span class="hd2"><span class="mut">Add your holdings to track them here</span></span></button>') +
      '<div class="todo" role="group" aria-label="What to do now">' + td('jump', 'first-sell', L.sells.length, 'to sell') + td('jump', 'first-buy', L.buys.length, 'to buy') + td('tab', 'trades', ot, ot === 1 ? 'open trade' : 'open trades') + '</div></section>';
  }
  function simpleToday(S, ui, items, bs, L) {
    L = L || simpleLists(S, ui, items);
    var sells = L.sells, buys = L.buys, h = '';
    h += sech('Sell', { id: 'first-sell', cnt: sells.length }, ui);
    h += sells.length ? '<div class="list"><div class="lhead"><span>Stock</span><span>Quantity · price</span></div>' + sells.map(function (x) {
      return '<button type="button" class="lrow" data-c="stock" data-id="' + esc(T(x.t.sym)) + '" data-name="' + esc(T(x.t.name)) + '">' +
        '<span class="l"><b>' + tx(x.t.sym) + '</b><small>' + esc(x.why) + '</small></span>' +
        '<span class="r"><b class="num down">Sell ' + x.n + '</b><small class="num">' + (x.n === x.q ? 'all · ' : 'of ' + x.q + ' · ') + pq(x.t.ltp) + '</small></span></button>';
    }).join('') + '</div>' : '<p class="none">Nothing to sell.</p>';
    var shortN = newSignals(S).length, hz = N((A(S.ideas)[0] || {}).horizonDays) || 120;
    h += sech('Buy', { id: 'first-buy', cnt: buys.length, info: ['buy', 'Buy at or below the price shown. Hold up to ' + hz + ' days. Stops marked ↑ are trailing: they rise as the price rises.' + (shortN ? ' Quick ideas are short-term paper trades from rules that are not proven yet.' : '')],
      right: shortN ? '<button type="button" class="linkbtn" data-c="short-toggle">' + (ui.showShort === true ? 'Hide quick ideas' : '+' + shortN + ' quick ideas') + '</button>' : '<span class="sr2">up to ' + hz + ' days</span>' }, ui);
    var gateShut = S.marketGate === false;
    h += buys.length ? '<div class="list"><div class="lhead"><span>Buy at or below</span><span>Target / stop</span></div>' + buys.map(function (b) {
      return '<button type="button" class="lrow" data-c="stock" data-id="' + esc(T(b.sym)) + '" data-name="' + esc(T(b.name)) + '">' +
        '<span class="l"><b>' + tx(b.sym) + (b.quick ? ' <i class="qt">paper</i>' : '') + '</b><small class="num">Buy ≤ ' + pq(b.px) + (b.qty ? ' · ' + b.qty + (b.qty === 1 ? ' share' : ' shares') : '') + '</small></span>' +
        '<span class="r"><b class="num up">' + pq(b.tgt) + '</b><small class="num">stop <span class="down">' + pq(b.sl) + (b.trail ? '↑' : '') + '</span></small></span></button>';
    }).join('') + '</div>' : '<p class="none">' + (gateShut ? 'No new buys: the market is below its 200-day average.' : 'Nothing to buy.') + '</p>';
    return h;
  }
  /* ---------- Bot: plain tables ---------- */
  function pq(v) { var n = N(v); if (n === null || n <= 0) return DASH; return '₹' + (n >= 100 ? grp(String(Math.round(n))) : n.toFixed(1)); }
  function rsB(v) { var n = N(v); return n === null ? DASH : '₹' + grp(String(Math.round(n))); }
  function rsS(v) { var n = N(v); if (n === null) return DASH; return (n >= 0 ? '+₹' : '−₹') + grp(String(Math.abs(Math.round(n)))); }
  function dShort(t) { var n = ts(t); if (n === null) return DASH; var d = ist(n); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()]; }
  function addDays(t, k) { var n = ts(t); if (n === null) return null; var d = new Date(n), c = 0; while (c < k) { d = new Date(d.getTime() + 86400000); var w = ist(d.getTime()).getUTCDay(); if (w > 0 && w < 6) c++; } return d.getTime(); }
  function tbl(head, rows) {
    return '<div class="card bt"><table class="btt"><tr>' + head.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr>' + rows.join('') + '</table></div>';
  }
  function cell(sym, name) { return '<td class="bs"><button type="button" class="lnk" data-c="stock" data-id="' + esc(T(sym)) + '" data-name="' + esc(T(name)) + '">' + tx(sym) + '</button></td>'; }
  function bot(S, ui) {
    var cap = N(O(S.settings).capital) || 0, h = '';
    var buys = newSignals(S), opens = openTrades(S);
    var sells = opens.filter(function (t) { return t.action === 'EXIT' || t.action === 'TIME_EXIT' || t.action === 'BOOK_HALF'; });
    var hs = A(S.holdings).filter(function (x) { return (x.verdict === 'SELL' || x.verdict === 'TRIM') && x.dataOk !== false; });
    var invested = opens.reduce(function (a, t) { return a + (N(t.entry) || 0) * (N(t.qty) || 0); }, 0);
    h += '<div class="card setuphd"><h2>Bot · what to do today</h2><div class="asof">Capital ' + rsB(cap) + ' · in trades ' + rsB(invested) + ' · free ' + rsB(Math.max(0, cap - invested)) + '</div></div>';
    // 1 BUY
    h += '<div class="sec"><h2>1 · Buy</h2><span class="cnt">' + buys.length + '</span></div>';
    h += buys.length ? tbl(['Stock', 'Buy up to', 'Qty', 'Amount', 'Stop', 'Target', 'Sell by'], buys.map(function (g) {
      return '<tr>' + cell(g.sym, g.name) + '<td>' + pq(g.entryMax || g.entry) + '</td><td>' + (N(g.qty) || 0) + '</td><td>' + rsB(g.investRs) + '</td><td class="down">' + pq(g.sl) + '</td><td class="up">' + pq(g.t2 || g.t1) + '</td><td>' + dShort(addDays(g.createdAt, N(g.holdDays) || 6)) + '</td></tr>';
    })) + '<div class="hint hintpad">' + ic('info') + '<span class="t">Buy at the next open only if the price is at or below “Buy up to”. Place the stop-loss order right after buying. Tap a stock, then “I bought it” so the bot tracks it.</span></div>'
      : '<div class="hint hintpad"><span class="t">No buy today. Nothing passed the rules — no trade is better than a bad trade.</span></div>';
    // 2 SELL
    var srows = sells.map(function (t) {
      var a = t.action === 'BOOK_HALF' ? 'Sell half (' + Math.floor((N(t.qty) || 0) / 2) + ')' : 'Sell all (' + (N(t.qty) || 0) + ')';
      return '<tr>' + cell(t.sym, t.name) + '<td><b>' + a + '</b></td><td>' + pq(t.ltp) + '</td><td class="' + tone(t.pnlRs) + '">' + rsS(t.pnlRs) + '</td><td class="mut">' + tx(t.actionNote) + '</td></tr>';
    }).concat(hs.map(function (x) {
      return '<tr>' + cell(x.sym, x.name) + '<td><b>' + (x.verdict === 'TRIM' ? 'Sell half' : 'Sell all') + ' (' + (N(x.qty) || 0) + ')</b></td><td>' + pq(x.ltp) + '</td><td class="' + tone(x.pnlRs) + '">' + rsS(x.pnlRs) + '</td><td class="mut">' + tx(x.headline) + '</td></tr>';
    }));
    h += '<div class="sec"><h2>2 · Sell</h2><span class="cnt">' + srows.length + '</span></div>';
    h += srows.length ? tbl(['Stock', 'Do this', 'Price', 'P&L', 'Why'], srows) : '<div class="hint hintpad"><span class="t">Nothing to sell. Keep your stop-loss orders in place.</span></div>';
    // 3 HOLD
    var holds = opens.filter(function (t) { return sells.indexOf(t) < 0; });
    h += '<div class="sec"><h2>3 · Holding</h2><span class="cnt">' + holds.length + '</span></div>';
    if (holds.length) h += tbl(['Stock', 'Bought', 'Now', 'P&L', 'Stop', 'Sell by'], holds.map(function (t) {
      return '<tr>' + cell(t.sym, t.name) + '<td>' + pq(t.entry) + '</td><td>' + pq(t.ltp) + '</td><td class="' + tone(t.pnlRs) + '">' + rsS(t.pnlRs) + '</td><td class="down">' + pq(t.sl) + '</td><td>' + dShort(addDays(t.openedAt, N(t.maxDays) || 6)) + '</td></tr>';
    }));
    // 4 WEEK
    var now = Date.now(), wk = ist(now), dow = (wk.getUTCDay() + 6) % 7, start = now - dow * 86400000 - ((wk.getUTCHours() * 60 + wk.getUTCMinutes()) * 60000);
    var closed = A(S.trades).filter(function (t) { return t.status !== 'OPEN' && (ts(t.closedAt) || 0) >= start; });
    var tot = closed.reduce(function (a, t) { return a + (N(t.pnlRs) || 0); }, 0), wins = closed.filter(function (t) { return (N(t.pnlRs) || 0) > 0; }).length;
    h += weekBlock(S, cap);
    return h;
  }
  function weekBlock(S, cap) {
    var h = '';
    var now = Date.now(), wk = ist(now), dow = (wk.getUTCDay() + 6) % 7, start = now - dow * 86400000 - ((wk.getUTCHours() * 60 + wk.getUTCMinutes()) * 60000);
    var closed = A(S.trades).filter(function (t) { return t.status !== 'OPEN' && (ts(t.closedAt) || 0) >= start; });
    var tot = closed.reduce(function (a, t) { return a + (N(t.pnlRs) || 0); }, 0), wins = closed.filter(function (t) { return (N(t.pnlRs) || 0) > 0; }).length;
    h += '<section class="hero wk"><span class="hk">This week, closed trades</span><span class="hv num ' + tone(closed.length ? tot : null) + '">' + rsS(tot) + '</span>' +
      '<span class="hd2"><span class="num">' + closed.length + ' closed · ' + wins + ' won · ' + (closed.length - wins) + ' lost</span>' + (cap > 0 ? '<span class="num ' + tone(closed.length ? tot : null) + '">' + (tot >= 0 ? '+' : '−') + Math.abs(100 * tot / cap).toFixed(2) + '% of capital</span>' : '') + '</span></section>';
    if (closed.length) h += tbl(['Stock', 'Bought', 'Sold', 'P&L', 'Days'], closed.map(function (t) {
      var d = Math.max(1, Math.round(((ts(t.closedAt) || 0) - (ts(t.openedAt) || 0)) / 86400000));
      return '<tr>' + cell(t.sym, t.name) + '<td>' + pq(t.entry) + '</td><td>' + pq(t.exitPrice) + '</td><td class="' + tone(t.pnlRs) + '">' + rsS(t.pnlRs) + '</td><td>' + d + '</td></tr>';
    }));
    return h;
  }

  /* ---------- Mutual funds ---------- */
  function fname(v) { return T(v).replace(/\s*[-–(]+\s*(direct( plan)?)\b.*$/i, '').trim() || T(v); }
  function pcF(v) { var n = N(v); return n === null ? DASH : (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(1) + '%'; }
  function scoreChip(v) { var n = N(v); if (n === null || n < 0) return ''; return '<span class="fsc ' + (n >= 80 ? 'hi' : n >= 60 ? 'ok' : n >= 40 ? 'mid' : 'lo') + '">' + Math.round(n) + '</span>'; }
  function fundRow(f) {
    f = O(f);
    var big = N(f.r5y) !== null ? [f.r5y, '5Y'] : N(f.r3y) !== null ? [f.r3y, '3Y'] : [f.r1y, '1Y'];
    var sub = '1Y ' + pcF(f.r1y) + ' · 3Y ' + pcF(f.r3y) + (N(f.mdd) !== null ? ' · worst fall ' + Math.round(N(f.mdd)) + '%' : '');
    return '<button type="button" class="lrow frow2" data-c="fund" data-id="' + esc(T(f.code)) + '">' + scoreChip(f.score) +
      '<span class="l"><b class="fnm2">' + esc(fname(f.name)) + '</b><small class="num clip">' + sub + '</small></span>' +
      '<span class="r"><b class="num ' + tone(big[0]) + '">' + pcF(big[0]) + '</b><small>' + big[1] + '</small></span></button>';
  }
  function fundsView(S, ui) {
    var m = O(ui.funds), r = O(m.res);
    var h = '<div class="sec sm"><span class="ps mut">' + (T(r.asof).trim() ? 'NAVs to ' + esc(isoDate(r.asof)) + ' · ' + grp(String(N(r.count) || 0)) + ' funds' : 'Direct-growth funds, AMFI daily NAVs') + '</span><span class="sp"></span>' + ib('funds', ui, 'About funds') +
      '<button type="button" class="iconbtn sm" data-c="funds-refresh" aria-label="Refresh funds"' + (m.loading === true ? ' disabled' : '') + '>' + (m.loading === true ? '<span class="spin"></span>' : ic('refresh')) + '</button></div>' +
      icap('funds', 'Every direct-growth fund, from AMFI daily NAVs (net asset value, the price of one unit). Each fund is ranked only against its own category. The long-term score (0–100) combines consistency, return, risk and worst fall.', ui);
    if (!isObj(m.res)) {
      if (T(m.err).trim()) return h + '<div class="empty" role="alert"><div class="ei">' + ic('warn') + '</div><h3>Could not load funds</h3><p>' + esc(T(m.err).trim()) + '</p></div>';
      return h + skCard('Funds', 6);
    }
    if (r.ready !== true) return h + '<div class="empty"><div class="ei">' + ic('clock') + '</div><h3>Fund data is not ready yet</h3><p>The daily fund job runs every night. Check back later.</p></div>';
    h += sech('Best for 5+ years', { info: ['f5', 'Top 3 per category by long-term score (0–100). Tap a fund for its holdings and full numbers.'] }, ui);
    A(r.categories).forEach(function (c) {
      var b = A(c.best); if (!b.length) return;
      var all = O(m.all)[T(c.sub)] === true;
      h += '<div class="subh"><span>' + tx(c.sub) + '</span><span class="sp"></span><span class="sr2 num">' + (N(c.n) || 0) + ' funds · median 3Y ' + pcF(c.medR3y) + '</span></div><div class="list">' + (all ? b : b.slice(0, 3)).map(fundRow).join('') + '</div>' +
        (b.length > 3 ? '<div class="btns hintpad">' + btn('funds-all', T(c.sub), all ? 'Show top 3' : 'Show all ' + b.length, 'sm ghost') + '</div>' : '');
    });
    var hot = A(r.hot);
    if (hot.length) h += sech('Best last 12 months', { info: ['f1', 'Last year’s winners often lag next year. Use this to spot themes, not to pick a fund.'] }, ui) + '<div class="card mv">' + hot.map(fundRow).join('') + '</div>';
    var fs = A(r.fundStocks), fa = A(r.fundAdds);
    if (fa.length) h += sech('Stocks funds added last month', {}, ui) + '<div class="card mv">' + fa.map(function (x) { return '<div class="srow"><div class="fr1"><b>' + tx(x.stock) + '</b><span class="sp"></span><span class="num up">+' + (N(x.added) || 0) + ' funds</span><span class="num mut">held by ' + (N(x.funds) || 0) + '</span></div></div>'; }).join('') + '</div>';
    if (fs.length) h += sech('Most held by funds', {}, ui) + '<div class="card mv">' + fs.map(function (x) { return '<div class="srow"><div class="fr1"><b>' + tx(x.stock) + '</b><span class="sp"></span><span class="num">' + (N(x.funds) || 0) + ' funds</span><span class="num mut">avg ' + (N(x.avgPct) !== null ? N(x.avgPct).toFixed(1) + '%' : DASH) + '</span></div></div>'; }).join('') + '</div>';
    texts(r.notes).forEach(function (t) { h += '<p class="foot">' + esc(t) + '</p>'; });
    return h;
  }
  function fundSheet(S, ui, data) {
    var code = T(data.id), f = O(O(ui.fundInfo)[code]), foot = btn('sheet-close', null, 'Close', '');
    if (!isObj(O(ui.fundInfo)[code])) return shell('Fund', skCard('Fund', 5), foot);
    if (f.ok !== true) return shell('Fund', '<div class="empty" role="alert"><p>' + esc(T(f.error) || 'Could not load this fund') + '</p></div>', foot);
    var rows = [['1 month', f.r1m], ['3 months', f.r3m], ['6 months', f.r6m], ['1 year', f.r1y], ['3 years (yearly)', f.r3y], ['5 years (yearly)', f.r5y], ['10 years (yearly)', f.r10y], ['Since start (yearly)', f.since]]
      .filter(function (x) { return N(x[1]) !== null; });
    var h = '<p class="lead">' + scoreChip(f.score) + ' ' + esc(T(f.verdict)) + '</p>' +
      '<div class="sg">' + tile('NAV', '₹' + (N(f.nav) || 0).toFixed(2), esc(isoDate(f.navDate))) + tile('Consistency', N(f.rollBeat) !== null ? Math.round(N(f.rollBeat)) + '%' : DASH, '3-year windows it beat its category') +
      tile('Worst fall, 3Y', N(f.mdd) !== null ? Math.round(N(f.mdd)) + '%' : DASH, 'peak to bottom', 'down') + tile('Sharpe, 3Y', N(f.sharpe) !== null ? N(f.sharpe).toFixed(2) : DASH, 'return per unit of risk') +
      tile('Worst 3-year return', pcF(f.rollMin), 'yearly, any 3-year window') + tile('Fund size', N(f.aum) > 0 ? croreTxt(f.aum) : DASH, esc(T(f.amc))) + '</div>' +
      '<h3 class="skh">Returns</h3><table class="ht">' + rows.map(function (x) { return '<tr><td>' + x[0] + '</td><td class="num ' + tone(x[1]) + '">' + pcF(x[1]) + '</td></tr>'; }).join('') + '</table>';
    var hs = A(f.holdings);
    h += '<h3 class="skh">Top holdings' + (T(f.holdAsof).trim() ? ' · ' + esc(isoDate(f.holdAsof)) : '') + '</h3>' + (hs.length ? '<table class="ht">' + hs.map(function (x) { return '<tr><td>' + tx(x.stock) + '</td><td class="num">' + (N(x.pct) || 0).toFixed(2) + '%</td></tr>'; }).join('') + '</table>' + (N(f.top10) !== null ? '<p class="sk-p mut">Top 10 stocks = ' + N(f.top10).toFixed(1) + '% of the fund.</p>' : '') : '<p class="sk-p mut">Holdings not available for this fund yet.</p>');
    var pe = A(f.peers);
    if (pe.length) h += '<h3 class="skh">Best in ' + tx(f.sub) + '</h3><div class="card mv">' + pe.map(fundRow).join('') + '</div>';
    return shell(fname(f.name) || 'Fund', h, foot);
  }

  /* ---------- Index members ---------- */
  function indexSheet(S, ui) {
    var m = O(ui.index), r = O(m.res), foot = btn('sheet-close', null, 'Close', '');
    if (!isObj(m.res)) return shell('Index stocks', T(m.err).trim() ? '<p class="lead">' + esc(m.err) + '</p>' : skCard('Index', 6), foot);
    if (r.ready !== true) return shell('Index stocks', '<p class="lead">Index lists arrive with the evening data update. Try again later.</p>', foot);
    var sel = T(r.index);
    var chips = '<div class="ixc">' + A(r.indices).map(function (x) {
      x = O(x); var on = T(x.name) === sel;
      return '<button type="button" class="rchip' + (on ? ' on' : '') + '" data-c="index-pick" data-id="' + esc(T(x.name)) + '" aria-pressed="' + on + '"><span>' + esc(T(x.name).replace(/^Nifty /, '')) + '</span></button>';
    }).join('') + '</div>';
    var rows = A(r.stocks).map(function (x) {
      x = O(x); var c = T(x.call), cls = c === 'BUY' ? 'up' : c === 'AVOID' ? 'down' : 'gray';
      return '<tr>' + cell(x.sym, x.name) + '<td>' + pq(x.close) + '</td><td class="' + tone(x.r1) + '">' + pcF(x.r1) + '</td><td class="' + tone(x.r20) + '">' + pcF(x.r20) + '</td><td class="' + cls + '"><b>' + (c === 'NA' ? DASH : esc(c)) + '</b></td></tr>';
    });
    var head = '<p class="lead"><b>' + esc(sel) + '</b> · ' + A(r.stocks).length + ' stocks · ' + (N(r.buys) || 0) + ' BUY' + (r.gateOpen === false ? ' · market below 200-day average: no new buys' : '') + '</p>';
    return shell('Index stocks', chips + head + (m.loading ? skCard('Index', 4) : tbl(['Stock', 'Price', '1D', '20D', 'Call'], rows)), foot);
  }

  /* ---------- Options (paper only) ---------- */
  var OPT_LOT = { NIFTY: 65, BANKNIFTY: 30 };
  function optCalc(cap, riskPct, prem, lot) {
    if (!(cap > 0) || !(riskPct > 0) || !(prem > 0) || !(lot > 0)) return null;
    var stop = prem * 0.70, tgt = prem * 1.50, cost = 50 + 0.0015 * (prem + stop) * lot;
    var riskLot = (prem - stop) * lot + cost, byRisk = Math.floor(cap * riskPct / 100 / riskLot), byCash = Math.floor(cap * 0.25 / (prem * lot));
    var lots = Math.max(0, Math.min(byRisk, byCash));
    return { lots: lots, qty: lots * lot, cost: lots * prem * lot, stop: stop, tgt: tgt, maxLoss: lots * riskLot, maxGain: lots * ((tgt - prem) * lot - (50 + 0.0015 * (prem + tgt) * lot)), riskLot: riskLot };
  }
  function optSheet(S, ui) {
    var o = O(ui.opt), r = O(o.res), c = O(o.calc), foot = btn('sheet-close', null, 'Close', '');
    var idx = T(c.idx) || 'NIFTY', cap = N(c.cap) || N(O(S.settings).capital) || 100000, rp = N(c.risk) || 2, prem = N(c.prem);
    var h = '<div class="card warnbox"><b>Paper only.</b> Use this to size a trade and to see if the signals would have made money. 88% of individual F&amp;O traders lost money in FY26 (SEBI).</div>';
    h += '<h3 class="skh">Risk calculator</h3><div class="ixc">' + ['NIFTY', 'BANKNIFTY'].map(function (k) {
      return '<button type="button" class="rchip' + (k === idx ? ' on' : '') + '" data-c="opt-idx" data-id="' + k + '"><span>' + k + ' · lot ' + OPT_LOT[k] + '</span></button>'; }).join('') + '</div>' +
      field('cap', 'Capital', String(cap), { pre: '₹' }) + field('risk', 'Max loss per trade', String(rp), { post: '% of capital' }) + field('prem', 'Option premium', prem ? String(prem) : '', { pre: '₹', ph: 'e.g. 120' }) +
      '<div class="btns">' + btn('opt-calc', null, 'Calculate', '', {}) + '</div>';
    var k = optCalc(cap, rp, prem, OPT_LOT[idx]);
    if (k) h += k.lots < 1 ? '<div class="card rules"><b class="down">Don’t trade.</b> One lot risks ' + rsB(k.riskLot) + ', more than your limit.</div>' :
      tbl(['Lots', 'Qty', 'Pay', 'Stop', 'Target', 'Max loss', 'Max gain'], ['<tr><td><b>' + k.lots + '</b></td><td>' + k.qty + '</td><td>' + rsB(k.cost) + '</td><td class="down">₹' + k.stop.toFixed(1) + '</td><td class="up">₹' + k.tgt.toFixed(1) + '</td><td class="down">' + rsB(k.maxLoss) + '</td><td class="up">' + rsB(k.maxGain) + '</td></tr>']) +
      '<div class="hint hintpad"><span class="t">Place the stop-loss order (SL, ₹' + k.stop.toFixed(1) + ') at your broker the moment you buy. Exit everything by 3:15 pm.</span></div>';
    // paper record
    if (!isObj(o.res)) return shell('Options', h + skCard('Paper record', 3), foot);
    var st = O(r.stats);
    h += '<h3 class="skh">Paper signals</h3><div class="card rules"><b class="' + (st.proven === true ? 'up' : 'down') + '">' + esc(T(st.verdict)) + '</b>' +
      '<div class="mut">' + (N(st.trades) || 0) + ' trades · ' + (N(st.wins) || 0) + ' won · net ' + rsS(st.netRs) + ' per lot · worst ' + rsS(st.worstRs) + '</div></div>';
    var op = A(r.open);
    if (op.length) h += tbl(['Option', 'Buy', 'Stop', 'Target', 'Now'], op.map(function (t) {
      return '<tr><td><b>' + esc(T(t.idx)) + ' ' + (N(t.strike) || 0) + ' ' + esc(T(t.side)) + '</b></td><td>₹' + (N(t.entry) || 0).toFixed(1) + '</td><td class="down">₹' + (N(t.stop) || 0).toFixed(1) + '</td><td class="up">₹' + (N(t.target) || 0).toFixed(1) + '</td><td>₹' + (N(t.last) || 0).toFixed(1) + '</td></tr>'; }));
    var cl = A(r.closed);
    if (cl.length) h += tbl(['Day', 'Option', 'Buy', 'Sell', 'P&L/lot'], cl.slice(0, 30).map(function (t) {
      return '<tr><td>' + dShort(t.openedAt) + '</td><td>' + esc(T(t.idx).replace('BANKNIFTY', 'BNF')) + ' ' + (N(t.strike) || 0) + ' ' + esc(T(t.side)) + '</td><td>₹' + (N(t.entry) || 0).toFixed(1) + '</td><td>₹' + (N(t.exit) || 0).toFixed(1) + '</td><td class="' + tone(t.pnlRs) + '">' + rsS(t.pnlRs) + '</td></tr>'; }));
    else if (!op.length) h += '<div class="hint hintpad"><span class="t">No paper trades yet. They start at the next scan after 9:45 am when the rule fires.</span></div>';
    texts(r.rules).forEach(function (x) { h += '<div class="hint"><span class="t">· ' + esc(x) + '</span></div>'; });
    return shell('Options', h, foot);
  }

  /* ---------- F&O paper trading (live NSE chain) ---------- */
  function f1(v) { var n = N(v); return n === null ? DASH : n.toFixed(n >= 1000 ? 0 : 2); }
  function fnoSheet(S, ui) {
    var f = O(ui.fno), r = O(f.res), c = O(r.chain), acc = O(r.account), foot = btn('sheet-close', null, 'Close', '');
    var sym = T(f.sym) || 'NIFTY';
    var top = '<div id="fno-tk">' + liveTicker(ui, true, S) + '</div><div id="fno-calls">' + labCalls(S, ui) + '</div>';
    var idxs = ['NIFTY', 'BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY'];
    // picker lives outside the live-refreshed part, so typing is never wiped
    top += '<div id="fno-pick">' + sech('Option chain', { right: '<span class="sr2">paper trading</span>' }, ui) + '<div class="ixc">' + idxs.concat(idxs.indexOf(sym) < 0 ? [sym] : []).map(function (k) { return '<button type="button" class="rchip' + (k === sym ? ' on' : '') + '" data-c="fno-sym" data-id="' + esc(k) + '"><span>' + esc(k) + '</span></button>'; }).join('') + '</div>' +
      '<div class="symgo"><input name="fsym" type="search" inputmode="search" enterkeyhint="search" placeholder="Search any F&amp;O stock, e.g. RELIANCE" autocapitalize="characters" autocomplete="off" spellcheck="false">' + btn('fno-symgo', null, 'Open', 'sm', {}) + '</div><div id="fno-sugg" class="ixc"></div>' +
      '<button type="button" class="golink flatlink" data-c="opt-open">' + ic('flask') + '<span class="gt"><b>Options calculator</b><span>Lots for your risk limit</span></span>' + ic('chev') + '</button></div>';
    var h = '';
    if (!isObj(f.res)) return shell('F&O live', top + '<div id="fno-main">' + h + skCard('Live chain', 6) + '</div><div id="fno-learn">' + labLearn(ui) + '</div>', foot);
    var live = r.live === true;
    h += '<div class="card fhead"><div class="fr1"><b class="big">' + esc(sym) + ' ' + f1(c.spot) + '</b><span class="sp"></span><span class="ldot ' + (live ? 'on' : 'off') + '">' + (live ? 'LIVE' : 'NO PRICE') + '</span></div>' +
      '<div class="mut">' + (T(c.ts).trim() ? 'NSE ' + esc(T(c.ts)) : esc(T(r.error) || 'Waiting for NSE')) + (N(c.lot) ? ' · lot ' + N(c.lot) : '') + '</div>' +
      '<div class="mut sm2">Expiry</div><div class="ixc">' + texts(c.expiries).map(function (e) { var dd = expDays(e, ui.now); return '<button type="button" class="rchip' + (e === T(c.expiry) ? ' on' : '') + '" data-c="fno-exp" data-id="' + esc(e) + '"><span class="mut">' + (dd !== null ? (dd <= 0 ? 'today' : dd + 'd') : '') + '</span> <span>' + esc(e) + '</span></button>'; }).join('') + '</div></div>';
    if (T(r.error).trim() && live) h += '<div class="hint hintpad">' + ic('warn') + '<span class="t">' + esc(r.error) + '</span></div>';
    h += '<div class="sg">' + tile('Paper cash', rsB(acc.cash), '') + tile('Account value', rsB(acc.value), '') + tile('Total P&L', rsS(acc.total), 'realised ' + rsS(acc.realized), N(acc.total) > 0 ? 'up' : N(acc.total) < 0 ? 'down' : '') + '</div>';
    var res = O(r.result);
    if (r.result && res.ok === false) h += '<div class="card warnbox">' + esc(T(res.error)) + '</div>';
    // order form
    var fm = O(f.form);
    if (T(fm.side)) {
      h += '<div class="card ofrm"><b>' + (fm.buy === false ? 'SELL ' : 'BUY ') + esc(sym) + ' ' + (N(fm.strike) || 0) + ' ' + esc(T(fm.side)) + '</b> <span class="mut">' + esc(T(c.expiry)) + '</span>' +
        '<div class="ixc">' + ['MARKET', 'LIMIT'].map(function (k) { return '<button type="button" class="rchip' + ((T(fm.type) || 'MARKET') === k ? ' on' : '') + '" data-c="fno-type" data-id="' + k + '"><span>' + k + '</span></button>'; }).join('') + '</div>' +
        (function () { var rw = A(c.rows).filter(function (x) { return N(x.k) === N(fm.strike); })[0], q = O(O(rw)[T(fm.side) === 'CE' ? 'ce' : 'pe']), lot = N(c.lot) || 0, ln = N(fm.lots) || 1;
          return '<div class="ofq"><span>LTP <b>₹' + f1(q.ltp) + '</b></span><span>Bid <b>' + f1(q.bid) + '</b></span><span>Ask <b>' + f1(q.ask) + '</b></span><span>Cost <b>' + rsB((N(q.ask) || 0) * lot * ln) + '</b></span></div>' +
            '<div class="stepper"><button type="button" class="iconbtn" data-c="fno-lots" data-id="-1" aria-label="Fewer lots">−</button><span><b>' + ln + '</b> lot' + (ln > 1 ? 's' : '') + ' · ' + (lot * ln) + ' qty</span><button type="button" class="iconbtn" data-c="fno-lots" data-id="1" aria-label="More lots">+</button></div>' +
            '<input type="hidden" name="flots" value="' + ln + '">'; })() +
        ((T(fm.type) === 'LIMIT') ? field('flimit', 'Limit price', N(fm.limit) ? String(Math.round(N(fm.limit) * 100) / 100) : '', { pre: '₹' }) : '') +
        (fm.buy === false ? '' : '<div class="ixc qk">' + [['sl', 20], ['sl', 30], ['tg', 30], ['tg', 50], ['tg', 100]].map(function (z) { return '<button type="button" class="rchip" data-c="fno-quick" data-id="' + z[0] + ':' + z[1] + '"><span>' + (z[0] === 'sl' ? 'SL −' : 'Tgt +') + z[1] + '%</span></button>'; }).join('') + '</div>' +
          field('fsl', 'Stop-loss (premium)', N(fm.sl) ? String(Math.round(N(fm.sl) * 100) / 100) : '', { pre: '₹', ph: 'optional' }) + field('ftgt', 'Target (premium)', N(fm.tgt) ? String(Math.round(N(fm.tgt) * 100) / 100) : '', { pre: '₹', ph: 'optional' })) +
        '<div class="btns">' + btn('fno-place', null, (fm.buy === false ? 'Sell' : 'Buy') + ' (paper)', fm.buy === false ? 'danger' : 'pri', {}) + btn('fno-cancelform', null, 'Cancel', 'ghost', {}) + '</div></div>';
    }
    // positions
    var ps = A(r.positions);
    if (ps.length) h += '<div class="pnlh"><span>Open P&amp;L</span><b class="num ' + tone(acc.unrealized) + '">' + rsS(acc.unrealized) + '</b></div><h3 class="skh">Positions</h3><div class="card mv">' + ps.map(function (x) {
      return '<div class="posr"><div class="pl"><b>' + esc(T(x.sym)) + ' ' + (N(x.strike) || 0) + ' ' + esc(T(x.side)) + '</b><span class="mut">' + (N(x.qty) || 0) + ' qty · avg ' + f1(x.avg) + ' · SL ' + (N(x.sl) > 0 ? f1(x.sl) : DASH) + ' · T ' + (N(x.tgt) > 0 ? f1(x.tgt) : DASH) + '</span></div>' +
        '<div class="pr"><b class="num ' + tone(x.pnl) + '">' + rsS(x.pnl) + '</b><span class="mut">LTP ' + f1(x.bid) + '</span></div><button type="button" class="lnk dn" data-c="fno-exit" data-id="' + esc(T(x.id)) + '">Exit</button></div>';
    }).join('') + '</div>';

    var open = A(r.orders).filter(function (o) { return T(o.status) === 'OPEN'; });
    if (open.length) h += '<h3 class="skh">Open orders</h3>' + tbl(['Order', 'Lots', 'Limit', ''], open.map(function (o) {
      return '<tr><td>' + (o.buy ? 'BUY ' : 'SELL ') + esc(T(o.sym).replace('BANKNIFTY', 'BNF')) + ' ' + (N(o.strike) || 0) + ' ' + esc(T(o.side)) + '</td><td>' + (N(o.lots) || 0) + '</td><td>' + f1(o.limit) + '</td><td><button type="button" class="lnk dn" data-c="fno-cancel" data-id="' + esc(T(o.id)) + '">Cancel</button></td></tr>'; }));
    // chain: OI | CE LTP | strike | PE LTP | OI — tap a price to trade
    var rows = A(c.rows), spot = N(c.spot) || 0, mo = N(c.maxOi) || 0;
    if (rows.length) {
      h += '<div class="subh"><span>Tap a price to trade</span>' + ib('chain', ui, 'What these numbers mean') + '</div>' + icap('chain', 'PCR = put-call ratio (open puts ÷ open calls; above 1 leans bullish). Max pain = the strike where option buyers lose most at expiry. ATM IV = implied volatility at the strike nearest the price. OI = open interest, contracts still open. Shaded cells are in the money.', ui) + '<div class="chs"><span>PCR <b>' + (N(c.pcr) !== null ? N(c.pcr).toFixed(2) : DASH) + '</b></span><span>Max pain <b>' + (N(c.maxPain) || DASH) + '</b></span><span>ATM IV <b>' + (N(c.atmIv) ? N(c.atmIv).toFixed(1) + '%' : DASH) + '</b></span></div>' +
        '<div class="card bt"><table class="btt chain2"><tr><th>OI</th><th>CALL</th><th class="k">Strike</th><th>PUT</th><th>OI</th></tr>';
      var spotDone = false;
      rows.forEach(function (x) {
        var ce = O(x.ce), pe = O(x.pe), k = N(x.k) || 0, atm = k === N(c.atm), pv = O(O(f.prev)[String(k)]);
        if (!spotDone && k > spot) { spotDone = true; h += '<tr class="spotr"><td colspan="5"><span>' + esc(sym) + ' ' + f1(spot) + '</span></td></tr>'; }
        var oi = function (q, side) { var w = mo > 0 ? Math.round((N(q.oi) || 0) / mo * 100) : 0; return '<td class="oic ' + side + '"><i style="width:' + w + '%"></i><span>' + kfmt(q.oi) + '</span></td>'; };
        var lt = function (q, side, itm) { var old = N(O(pv[side.toUpperCase()]).ltp), cur = N(q.ltp), fl = old !== null && cur !== null && cur !== old ? (cur > old ? ' fup' : ' fdn') : '', ch = N(q.chg);
          return '<td class="' + (itm ? 'itm' : '') + '"><button type="button" class="qb2' + fl + '" data-c="fno-pick" data-id="' + side.toUpperCase() + ':' + k + '"><b>' + f1(q.ltp) + '</b><span class="' + tone(ch) + '">' + (ch !== null ? (ch > 0 ? '+' : '') + ch.toFixed(1) : '') + '</span></button></td>'; };
        h += '<tr class="' + (atm ? 'atm' : '') + '">' + oi(ce, 'ce') + lt(ce, 'ce', k < spot) + '<td class="k"><b>' + k + '</b></td>' + lt(pe, 'pe', k > spot) + oi(pe, 'pe') + '</tr>';
      });
      h += '</table></div><div class="btns hintpad">' + btn('fno-width', null, (N(ui.fno.width) || 8) > 8 ? 'Fewer strikes' : 'More strikes', 'sm ghost', {}) + '</div>';
    }
    var done = A(r.orders).filter(function (o) { return T(o.status) !== 'OPEN'; }).slice(0, 15);
    if (done.length) h += '<h3 class="skh">Order history</h3>' + tbl(['Time', 'Order', 'Price', 'P&L'], done.map(function (o) {
      return '<tr><td>' + dShort(o.at) + '</td><td>' + esc(T(o.status) === 'FILLED' ? (o.buy ? 'BUY ' : 'SELL ') : T(o.status) + ' ') + (N(o.lots) || 0) + '× ' + (N(o.strike) || 0) + ' ' + esc(T(o.side)) + (T(o.note) ? ' · ' + esc(T(o.note)) : '') + '</td><td>' + f1(o.fillPx) + '</td><td class="' + tone(o.pnl) + '">' + (o.buy ? DASH : rsS(o.pnl)) + '</td></tr>'; }));
    h += '<div class="btns hintpad">' + btn('fno-reset', null, 'Reset to ₹1,00,000', 'sm ghost', {}) + ib('fpaper', ui, 'How paper trading works') + '</div>' +
      icap('fpaper', 'Paper money. Prices tick every second while this screen is open (live last-traded prices; bid/ask estimated from NSE’s spread), and every 10 s in the background while you hold positions, so stops and targets keep working. Buys fill at the ask, sells at the bid, with full charges.', ui);
    return shell('F&O live', top + '<div id="fno-main">' + h + '</div><div id="fno-learn">' + labLearn(ui) + '</div>', foot);
  }
  /* parts of the F&O screen that are refreshed in place (the sheet itself is never redrawn by the live feed) */
  function fnoPart(part, S, ui) {
    S = O(S); ui = O(ui);
    if (part === 'calls') return labCalls(S, ui);
    if (part === 'learn') return labLearn(ui);
    if (part === 'main') { var full = fnoSheet(S, ui), i = full.indexOf('<div id="fno-main">'), j = full.indexOf('<div id="fno-learn">'); return i >= 0 && j > i ? full.slice(i + 19, j - 6) : ''; }
    return '';
  }
  /* live index ticker: Nifty, Bank Nifty, Fin Nifty, Midcap Nifty, India VIX; flashes green/red on every change */
  function tickLabel(S, ui) {
    var at = N(O(ui.tick).at), fresh = at !== null && ui.now - at < 20000;
    if (O(S).marketOpen === false) return ['', 'CLOSED'];
    return fresh ? [' on', 'LIVE'] : ['', 'DELAYED'];
  }
  function tickTile(x) {
    var nm = T(x.name), v = N(x.last), pct = N(x.pct), chg = N(x.chg), d = chg === null ? 'flat' : chg > 0 ? 'up' : chg < 0 ? 'down' : 'flat';
    return '<div class="lti ' + d + '" data-n="' + esc(nm) + '"><span class="ln">' + esc(nm) + '</span><b class="num lv2">' + fmtIdx(v) + '</b>' +
      '<span class="num lc">' + tickChg(chg, pct) + '</span></div>';
  }
  function fmtIdx(v) { return v !== null && v !== undefined ? Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : DASH; }
  function tickChg(chg, pct) { return chg === null ? '' : (chg > 0 ? '▲ +' : chg < 0 ? '▼ −' : '') + Math.abs(chg).toFixed(2) + ' (' + (pct === null ? '' : (pct > 0 ? '+' : pct < 0 ? '−' : '') + Math.abs(pct).toFixed(2) + '%') + ')'; }
  function liveTicker(ui, big, S) {
    var t = A(O(ui.tick).list), lb = tickLabel(S, ui);
    if (!t.length) return '<div class="ltk' + (big ? ' big' : '') + '"><span class="ltl"><i></i>LIVE</span><span class="mut">Connecting to NSE…</span></div>';
    return '<div class="ltk' + (big ? ' big' : '') + '"><span class="ltl' + lb[0] + '"><i></i>' + lb[1] + '</span><div class="lts">' + t.map(tickTile).join('') + '</div></div>';
  }
  var LSTAT = { WORKING: ['buy', 'Proven'], LEARNING: ['neutral', 'Paper · learning'], UNPROVEN: ['neutral', 'Paper · unproven'], FAILING: ['sell', 'Paper · losing'] };
  var BIAS = { BULLISH: ['buy', 'Bullish', 'Calls only'], BEARISH: ['sell', 'Bearish', 'Puts only'], SIDEWAYS: ['neutral', 'Sideways', 'Wait'] };
  function marketViews(ui) {
    var vs = A(O(ui.lab).views); if (!vs.length) return '';
    return sech('Market view', {}, ui) + '<div class="mvg">' + vs.map(function (v) {
      var b = BIAS[T(v.bias)] || BIAS.SIDEWAYS, plan = T(v.plan).trim(), k = 'mv-' + T(v.sym).replace(/[^A-Za-z0-9]/g, '');
      var first = (plan.match(/^.*?[.!?](?=\s|$)/) || [plan])[0], rest = plan.length > first.length;
      return '<div class="mvc ' + b[0] + '"><div class="fr1"><b>' + esc(T(v.sym)) + '</b><span class="mvb ' + (b[0] === 'buy' ? 'up' : b[0] === 'sell' ? 'down' : 'mut') + '">' + esc(b[1]) + '</span>' + (rest ? ib(k, ui, 'Full view for ' + T(v.sym)) : '') + '</div>' +
        '<div class="mvp">' + esc(first) + '</div>' + (rest ? icap(k, plan, ui) : '') + '</div>';
    }).join('') + '</div>';
  }
  var MON3 = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
  function expDays(e, now) {
    var m = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(String(e)); if (!m || MON3[m[2].toUpperCase()] === undefined) return null;
    var ex = Date.UTC(+m[3], MON3[m[2].toUpperCase()], +m[1]), ist = new Date(now + 19800000), td = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
    return Math.round((ex - td) / 864e5);
  }
  function kfmt(v) { var x = N(v); if (x === null) return DASH; return x >= 1e7 ? (x / 1e7).toFixed(1) + 'Cr' : x >= 1e5 ? (x / 1e5).toFixed(1) + 'L' : x >= 1e3 ? (x / 1e3).toFixed(1) + 'K' : String(Math.round(x)); }
  function f0n(v) { var x = N(v); return x === null ? DASH : Math.round(x).toLocaleString('en-IN'); }
  function movers(ui) {
    var mv = O(O(ui.lab).movers), up = A(mv.up), dn = A(mv.down); if (!up.length && !dn.length) return '';
    var col = function (l) { return l.map(function (x) { return '<button type="button" class="mvr" data-c="fno-sym" data-id="' + esc(T(x.sym)) + '"><b>' + esc(T(x.sym)) + '</b><span class="num ' + tone(x.pct) + '">' + pc(x.pct, true) + '</span></button>'; }).join(''); };
    return sech('F&amp;O stocks moving', {}, ui) + '<div class="mvcols"><div>' + col(up) + '</div><div>' + col(dn) + '</div></div>';
  }
  function labCalls(S, ui) {
    var L = O(ui.lab), all = A(L.today), cap = N(O(S.settings).capital) || 0, td = all.slice(0, 20);
    var h = marketViews(ui) + fnoRated(ui) + movers(ui) + sech('Today’s F&amp;O calls', { cnt: all.length, info: ['fcalls', 'Calls marked Learning or Unproven are paper tests, not advice: no rule here has proven itself yet, and SEBI found about 9 in 10 retail F&O traders lose money. “Buy ≤” is the ask price + 2%. Every call exits by 3:15 pm.', 'About these calls'],
      right: all.length > 20 ? '<span class="sr2">newest 20</span>' : '' }, ui);
    if (!L.ok) return h + '<p class="none">Loading calls…</p>';
    if (!td.length) return h + '<p class="none">No call yet today. Twelve rules watch every F&amp;O index and stock from 9:20 am to 2:30 pm.</p>';
    return h + td.map(function (x) {
      var st = LSTAT[T(x.stratStatus)] || LSTAT.LEARNING, open = T(x.status) === 'OPEN', pnl = N(x.pnl), hit = T(x.liveHit);
      var stTxt = open ? (hit === 'TARGET' ? 'Target hit, book it' : hit === 'STOP' ? 'Stop hit, exit' : hit === 'TIME' ? 'Time stop, exit' : 'Open') : T(x.status) === 'TARGET' ? 'Closed at target' : T(x.status) === 'STOP' ? 'Stopped out' : 'Closed 3:15 pm';
      var lots = N(x.lots) || 0;
      return '<article class="card fcall"><div class="cb"><div class="fr1">' + tag(T(x.side) === 'CE' ? 'buy' : 'sell', 'BUY ' + T(x.side)) + '<b class="wrapn">' + esc(T(x.sym)) + ' ' + (N(x.strike) || 0) + ' ' + esc(T(x.side)) + '</b><span class="sp"></span><span class="fst">' + esc(st[1]) + '</span></div>' +
        '<div class="mut sm2">' + esc(T(x.stratName)) + ' · ' + hm(x.at) + ' · expires ' + esc(T(x.expiry)) + '</div>' + (T(x.why).trim() ? '<div class="sm2">' + esc(T(x.why)) + '</div>' : '') +
        '<div class="lv"><div><div class="k">Buy ≤</div><div class="v sm">₹' + f1(N(x.entry) * 1.02) + '</div></div><div><div class="k">Stop</div><div class="v sm down">₹' + f1(x.stop) + '</div></div>' +
        '<div><div class="k">Target</div><div class="v sm up">' + (N(x.target) ? '₹' + f1(x.target) : '3:15 pm') + '</div></div><div><div class="k">Now</div><div class="v sm">₹' + f1(x.now) + '</div></div></div>' +
        (open && !hit ? '<div class="btns" style="margin:6px 0">' + btn('fno-take', T(x.id), 'Paper trade this', 'sm', { icon: 'plus' }) + '</div>' : '') +
        '<div class="fr3"><span class="mut wrapn">' + (lots ? lots + ' lot' + (lots > 1 ? 's' : '') + ' (' + (lots * (N(x.lot) || 0)) + ' qty) for ' + rsB(cap) : 'Too costly for your capital') + ' · exit by 3:15 pm</span><span class="sp"></span><b class="num ' + tone(pnl) + '">' + stTxt + ' ' + rsS(pnl) + '/lot</b></div></div></article>';
    }).join('');
  }
  function labLearn(ui) {
    var L = O(ui.lab), ss = A(L.strategies), rec = O(L.record);
    if (!ss.length) return '';
    var sc = O(L.scan), les = A(L.lessons).filter(function (x) { return typeof x === 'string'; });
    var h = sech('Self-learning lab', { info: ['lab', 'Each of 12 rules runs 2–3 thresholds side by side on paper (' + (N(L.shadowToday) || 0) + ' test trades today). The champion is drawn each day by Thompson sampling from each threshold’s results, with older trades fading (half-life 60 trades), so challengers keep a fair chance. After every trade, 16 exits (fixed, trailing and time stops) are replayed on the same prices and the best by the same scoring is used next. Shown calls also pass daily loss caps, one call per underlying and an index correlation guard. Working = 20+ trades, positive after charges and a 90% interval above zero; only Working rules send phone alerts.', 'About the lab'] }, ui) +
      '<div class="labsum"><span class="num">' + (N(rec.n) || 0) + ' closed · ' + (N(rec.wins) || 0) + ' won</span><span class="num ' + tone(rec.total) + '">' + rsS(rec.total) + ' per lot</span></div>' +
      (N(sc.at) ? '<div class="mut sm2">Watching ' + (N(sc.watching) || 2) + ' F&amp;O underlyings · last scan ' + hm(sc.at) + (T(sc.info) ? ' · ' + esc(T(sc.info)) : '') + (N(sc.nseFail) > N(sc.nseOk) ? ' · <span class="down">NSE not answering</span>' : N(sc.nseOk) ? ' · NSE ok ' + hm(sc.nseOk) : '') + '</div>' : '');
    var fl = O(L.filter), lr = texts(fl.learned);
    h += '<div class="card lessons"><div class="cb"><b>Self-learning filter</b><div class="sm2">' + (N(fl.trained) ? 'Trained on ' + N(fl.trained) + ' trades. It scores every new call on RSI, trend, distance from the average, time of day, VIX and the gap, and learns from each result which conditions win.' : 'Starts learning from the first closed trade: every call is scored on RSI, trend, distance from the average, time of day, VIX and the gap.') + '</div>' +
      '<div class="sm2">' + (N(fl.gate) > 0 ? 'Now only shows calls with a ' + Math.round(N(fl.gate) * 100) + '%+ win chance. Skipped ' + (N(fl.skipped) || 0) + ' calls; together they made ' + rsS(fl.skippedPnl) + '.' : 'Filter opens after 30 scored trades, and only switches on if it saved money on older trades and still does on the newest 30%.') + '</div>' +
      (fl.calibrated ? '<div class="sm2">Win chances are re-calibrated on recent results; it also weighs day of week, days to expiry, IV rank, put-call ratio, the index trend and the stock’s daily range.</div>' : '') +
      (N(fl.riskBlocked) ? '<div class="sm2">Held back by risk limits: ' + N(fl.riskBlocked) + ' calls (' + rsS(fl.riskBlockedPnl) + ' on paper).</div>' : '') +
      (lr.length ? '<div class="sm2">Learned so far: ' + lr.map(esc).join(' · ') + '</div>' : '') + '</div></div>';
    if (les.length) h += '<div class="card lessons"><div class="cb"><b>What it has learned</b>' + les.map(function (x) { return '<div class="sm2">• ' + esc(x) + '</div>'; }).join('') + '</div></div>';
    return h + tbl(['Rule', 'Trades', 'Avg/lot', 'Champion', 'Status'], ss.map(function (x) {
      var st = LSTAT[T(x.status)] || LSTAT.LEARNING;
      var vs = A(x.variants).map(function (v) { return (v.champ ? '<b>' : '') + esc(T(v.param)) + ' · ' + (N(v.n) || 0) + (N(v.n) ? ' · ' + rsS(v.avg) : '') + (v.champ ? '</b>' : ''); }).join('<br>');
      var po = O(x.post), pe = T(po.evidence), ptx = N(x.n) >= 5 && pe ? '<br><span class="mut">' + (pe === 'EDGE' || pe === 'NO_EDGE' ? 'win ' + Math.round(N(po.winP) || 0) + '% · ' + rsS(po.expLo) + ' to ' + rsS(po.expHi) : 'not enough evidence yet') + '</span>' : '';
      return '<tr><td><b>' + esc(T(x.name)) + '</b><br><span class="mut">' + esc(T(x.sym)) + '</span></td><td>' + (N(x.n) || 0) + '<br><span class="mut">' + (N(x.tested) || 0) + ' tested</span></td><td class="' + tone(x.avg) + '">' + rsS(x.avg) + ptx + '</td><td class="vcol">' + vs + '<br><span class="mut">exit −' + (N(x.stopPct) || 0) + '% / ' + (N(x.tgtPct) ? '+' + N(x.tgtPct) + '%' : N(x.trailPct) ? 'trail ' + N(x.trailPct) + '%' : '3:15') + (N(x.exitBy) ? ' · by ' + Math.floor(N(x.exitBy) / 60) + ':' + ('0' + N(x.exitBy) % 60).slice(-2) : '') + '</span></td><td>' + tag(st[0], st[1]) + '</td></tr>';
    }));
  }
  function fnoStrip(S, ui) {
    var L = O(ui.lab), n = A(L.today).filter(function (x) { return T(x.status) === 'OPEN'; }).length;
    return '<button type="button" class="card fstrip" data-c="fno-open"><div class="fsh"><b>F&amp;O live</b><span class="mut">' + (n ? n + ' open call' + (n > 1 ? 's' : '') : 'calls · chain · paper') + ' ›</span></div>' + liveTicker(ui, false, S) + '</button>';
  }
  /* ---------- nightly calls: the "Tomorrow" card (data = ui.intraday from the `intraday` read action) ---------- */
  function intradayView(S, ui) {
    var d = O(ui.intraday);
    if (d.ok !== true || d.none === true || d.stale === true || !T(d.forLabel)) return '';
    var rows = setupRows(d, { type: 'all', fno: false, price: 'any', lose: false }), rules = A(d.rules), all = ui.ntMore === true, shown = all ? rows : rows.slice(0, 5), r2 = function (v) { var n = N(v); return n === null ? DASH : (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(2) + 'R'; };
    var h = '<section class="card nt" aria-label="Intraday calls">' + sech((d.isToday === true ? 'Today' : 'Tomorrow') + ' · ' + esc(T(d.forLabel)), { id: 'night', cnt: rows.length,
      info: ['night', texts(d.notes).join(' ') || 'Mechanical rules, back-tested on daily bars only. Not proven live.', 'About these calls'], right: '<button type="button" class="linkbtn" data-c="tab" data-id="setups">Filter</button>' }, ui);
    h += rows.length ? '<div class="list">' + shown.map(function (x) { return nightRow(x, false); }).join('') + '</div>' : '<p class="none">No stock met a tested rule. Nothing to buy.</p>';
    if (rows.length > shown.length || all && rows.length > 5) h += '<div class="btns hintpad">' + btn('night-more', null, all ? 'Show fewer' : 'Show all ' + rows.length, 'sm txt') + '</div>';
    if (all && rules.length) h += tbl(['Rule', 'Tests', 'Won', 'Avg'], rules.map(function (r) {
      return '<tr><td>' + tx(r.name) + '</td><td>' + (N(r.trades) || 0) + '</td><td>' + (N(r.winPct) === null ? DASH : Math.round(N(r.winPct)) + '%') + '</td><td class="' + tone(r.avgR) + '">' + r2(r.avgR) + '</td></tr>';
    }));
    return h + '</section>';
  }
  /* ---------- Money flow ---------- */
  function crSigned(v) {
    var n = N(v); if (n === null) return DASH;
    var a = Math.abs(n);
    return (n > 0 ? '+' : n < 0 ? '−' : '') + '₹' + (a >= 1000 ? grp(String(Math.round(a))) : a >= 10 ? a.toFixed(0) : a.toFixed(1)) + ' cr';
  }
  function isoDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(T(s)); if (!m) return T(s) || DASH;
    return (+m[3]) + ' ' + MON[+m[2] - 1] + ' ' + m[1];
  }
  function qName(s) {
    var m = /^(\d{4})-(\d{2})-\d{2}$/.exec(T(s)); if (!m) return T(s) || DASH;
    var mo = +m[2], fy = mo >= 4 ? +m[1] + 1 : +m[1];
    return 'Q' + (mo === 6 ? 1 : mo === 9 ? 2 : mo === 12 ? 3 : 4) + ' FY' + String(fy).slice(2) + ' (' + MON[mo - 1] + ' ' + m[1] + ')';
  }
  function heat(v, max) {
    var n = N(v) || 0, w = max > 0 ? Math.min(100, Math.abs(n) / max * 100) : 0;
    return '<span class="fbar ' + (n >= 0 ? 'in' : 'out') + '"><i style="width:' + w.toFixed(0) + '%"></i></span>';
  }
  function flowRow(x, o) {
    x = O(x); o = o || {};
    var mi = N(x.moneyIn), sc = N(x.score);
    var sub = [];
    if (T(x.industry).trim()) sub.push(esc(T(x.industry).trim()));
    else if (T(x.sector).trim()) sub.push(esc(T(x.sector).trim()));
    if (N(x.dlv20) > 0) sub.push('delivery ' + Math.round(N(x.dlv20)) + '%');
    if (N(x.to20) > 0) sub.push(croreTxt(x.to20) + '/day');
    var right = o.net5 ? crSigned(x.net5) : crSigned(x.net20);
    return '<button type="button" class="srow frow" data-c="stock" data-id="' + esc(T(x.sym)) + '" data-name="' + esc(T(x.name)) + '">' +
      '<div class="fr1"><b class="wrapn">' + tx(x.sym) + '</b><span class="sp"></span><span class="num">' + px(x.close) + '</span><span class="num ' + tone(x.r20) + ' r20">' + pc(x.r20, true, true) + '</span></div>' +
      '<div class="fr2"><span class="nm wrapn">' + tx(x.name, '') + '</span></div>' +
      '<div class="fr3">' + (T(x.label) === 'BUY' && sc !== null && sc >= 0 ? tag('buy', 'BUY ' + Math.round(sc)) : sc !== null && sc >= 0 ? '<span class="mut num sc">score ' + Math.round(sc) + '</span>' : '') +
      '<span class="num ' + tone(o.net5 ? x.net5 : x.net20) + '">' + (N(o.net5 ? x.net5 : x.net20) < 0 ? 'Out ' : 'In ') + right + '</span>' + (mi !== null && mi >= 0 ? '<span class="mi">rank ' + Math.round(mi) + '</span>' : '') + '</div>' +
      '<div class="fr3"><span class="mut wrapn">' + sub.join(' · ') + '</span></div></button>';
  }
  function holderRow(x, k) {
    x = O(x);
    var d = arr(x.delta), nw = arr(x.now), has = arr(x.has), names = ['Promoters', 'FIIs', 'MFs', 'DIIs'];
    var chips = [0, 1, 2, 3].map(function (i) {
      if (has[i] !== true) return '';
      var v = N(d[i]) || 0; if (Math.abs(v) < 0.01 && i !== k) return '';
      return '<span class="hch ' + (v > 0 ? 'up' : v < 0 ? 'down' : 'flat') + (i === k ? ' key' : '') + '">' + names[i] + ' ' + (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2) + ' → ' + (N(nw[i]) || 0).toFixed(1) + '%</span>';
    }).join('');
    return '<button type="button" class="srow frow" data-c="stock" data-id="' + esc(T(x.sym)) + '" data-name="' + esc(T(x.name)) + '">' +
      '<div class="fr1"><b class="wrapn">' + tx(x.sym) + '</b><span class="sp"></span><span class="num">' + px(x.close) + '</span></div>' +
      '<div class="fr2"><span class="nm wrapn">' + tx(x.name, '') + '</span></div>' +
      '<div class="hchips">' + chips + '</div>' +
      '<div class="fr3"><span class="mut">' + esc(qName(x.qdate)) + ' vs ' + esc(qName(x.pqdate)) + ' · filed ' + esc(isoDate(x.filed)) + '</span></div></button>';
  }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function evid(r, i) { return texts(r.evidence)[i] || ''; }
  var STAKE_SEGS = [['together', 'All big money'], ['promoters', 'Promoters'], ['fii', 'FIIs'], ['mf', 'Mutual funds']];
  function money(S, ui) {
    var m = O(ui.money), r = O(m.res);
    var h = pageHead('Money flow', T(r.asof).trim() ? 'NSE data to ' + esc(isoDate(r.asof)) + ' · ' + grp(String(N(r.liquid) || 0)) + ' liquid stocks' : 'NSE turnover, delivery and filings',
      'money', 'Every NSE stock, from NSE’s daily turnover and delivery data. Sectors are ranked by net money coming in over 20 sessions. Promoter, FII (foreign institutions) and mutual-fund stakes come from quarterly filings. Updates every evening after 7:30 pm. Not investment advice.',
      'money-refresh', m.loading === true, ui);
    if (!isObj(m.res)) {
      if (T(m.err).trim()) return h + '<div class="empty" role="alert"><div class="ei">' + ic('warn') + '</div><h3>Could not load money flow</h3><p>' + esc(T(m.err).trim()) + '</p><div class="btns">' + btn('money-refresh', null, 'Try again', 'sm', { icon: 'refresh' }) + '</div></div>';
      return h + skCard('Sectors', 6) + skCard('Money coming in', 5);
    }
    if (r.ready !== true) return h + '<div class="empty"><div class="ei">' + ic('clock') + '</div><h3>Money-flow data is not ready yet</h3><p>The daily NSE data job runs every evening after the market closes. Pull to refresh later.</p></div>';
    var secs = A(r.sectors), max = 0;
    secs.forEach(function (x) { max = Math.max(max, Math.abs(N(x.flowPct) || 0)); });
    // 1. sectors
    h += sech('Sectors', { cnt: secs.length, info: ['sect', 'Net money = value of delivered shares on up days minus down days, in ₹ crore over 20 sessions. The % is that as a share of the sector’s normal trading. Tap a sector for its industries and stocks.'], right: '<span class="sr2">money in vs out, 20 days</span>' }, ui) + '<div class="card mv">' + secs.map(function (x) {
      var f = N(x.flowPct) || 0;
      var tops = A(x.top).slice(0, 3).map(function (t) { return esc(T(O(t).sym)); }).join(', ');
      return '<button type="button" class="lrow secrow2" data-c="sector" data-id="' + esc(T(x.name)) + '">' +
        '<span class="l"><b>' + tx(x.name) + '</b><small class="clip">' + (N(x.n) || 0) + ' stocks' + (tops ? ' · ' + tops : '') + '</small></span>' +
        '<span class="r"><b class="num ' + tone(f) + '">' + crSigned(x.net20) + '</b><small class="num ' + tone(f) + '">' + (f > 0 ? '+' : '') + f.toFixed(1) + '%</small></span></button>';
    }).join('') + '</div>';
    // 2. picks
    var picks = A(r.picks);
    h += sech('Setups in money-in sectors', { cnt: picks.length || '', info: evid(r, 0) ? ['picks', evid(r, 0)] : null }, ui);
    h += picks.length ? '<div class="card mv">' + picks.map(function (x) { return flowRow(x); }).join('') + '</div>' :
      '<p class="none">No BUY-grade setup in the top 5 money-flow sectors right now' + (N(S.lastScanAt) > 0 ? '.' : ' (run a scan on Today first).') + '</p>';
    // 3. money coming in / big money / leaving
    h += sech('Most money coming in', { cnt: A(r.inflow).length }, ui) +
      (A(r.inflow).length ? '<div class="card mv">' + A(r.inflow).map(function (x) { return flowRow(x); }).join('') + '</div>' : '<p class="none">No stock stands out today.</p>');
    h += sech('Biggest buying, 5 sessions', { info: evid(r, 1) ? ['big5', evid(r, 1)] : null }, ui) +
      (A(r.bigMoney).length ? '<div class="card mv">' + A(r.bigMoney).map(function (x) { return flowRow(x, { net5: true }); }).join('') + '</div>' : '');
    // 4. stakes
    var st = O(r.stakes), seg = T(m.seg) || 'together', lst = A(st[seg]);
    h += sech('Big holders buying', { info: ['stk', T(evid(r, 2)) + ' Thresholds: promoters +0.25 points, FIIs (foreign institutions) and funds +0.5 points of all shares.'], right: T(st.quarter).trim() ? '<span class="sr2">' + esc(qName(st.quarter)) + '</span>' : '' }, ui) +
      '<div class="rc segs" role="group" aria-label="Holder type">' + STAKE_SEGS.map(function (g) {
        var n = A(st[g[0]]).length;
        return '<button type="button" class="rchip' + (g[0] === seg ? ' on' : '') + '" data-c="money-seg" data-id="' + g[0] + '" aria-pressed="' + (g[0] === seg) + '"><span>' + g[1] + (n ? ' · ' + n : '') + '</span></button>';
      }).join('') + '</div>';
    var kk = seg === 'promoters' ? 0 : seg === 'fii' ? 1 : seg === 'mf' ? 2 : -1;
    if (!N(st.withInst) && seg !== 'promoters') h += '<p class="none">FII and mutual-fund numbers are still being collected from the filings.</p>';
    h += lst.length ? '<div class="card mv">' + lst.map(function (x) { return holderRow(x, kk); }).join('') + '</div>' :
      '<p class="none">' + (seg === 'together' ? 'No stock had FIIs and mutual funds both adding (with promoters not selling) last quarter.' : 'Nobody in this group raised a stake by the threshold last quarter.') + '</p>';
    // 5. deals
    var dl = A(r.deals);
    if (dl.length) {
      h += sech('Bulk &amp; block buys', { cnt: dl.length }, ui) + '<div class="card mv">' + dl.slice(0, 25).map(function (x) {
        x = O(x);
        return '<button type="button" class="srow frow" data-c="stock" data-id="' + esc(T(x.sym)) + '" data-name="' + esc(T(x.name)) + '">' +
          '<div class="fr1"><b class="wrapn">' + tx(x.sym) + '</b>' + tag('neutral', T(x.kind)) + '<span class="sp"></span><span class="num up">' + croreTxt(x.valueCr) + '</span></div>' +
          '<div class="fr2"><span class="nm wrapn">' + tx(x.client) + '</span></div>' +
          '<div class="fr3"><span class="mut">' + esc(isoDate(x.date)) + ' · ' + grp(String(Math.round(N(x.qty) || 0))) + ' shares at ' + px(x.price) + '</span></div></button>';
      }).join('') + '</div>';
    }
    return h + '<p class="foot">Source: NSE bhavcopy, sector lists and shareholding filings. Not investment advice.</p>';
  }
  function sectorSheet(S, ui, data) {
    var name = T(data.id), r = O(O(ui.sectors)[name]);
    var foot = btn('sheet-close', null, 'Close', '');
    if (!isObj(O(ui.sectors)[name])) return shell(name || 'Sector', skCard('Stocks', 6), foot);
    if (r.ok !== true) return shell(name || 'Sector', '<div class="empty" role="alert"><div class="ei">' + ic('warn') + '</div><p>' + esc(T(r.error) || 'Could not load this sector') + '</p></div>', foot);
    var f = N(r.flowPct) || 0, inds = A(r.industries), max = 0;
    inds.forEach(function (x) { max = Math.max(max, Math.abs(N(x.flowPct) || 0)); });
    var h = '<p class="lead">#' + (N(r.rank) || DASH) + ' of ' + (N(r.of) || DASH) + ' sectors for money coming in · net ' + crSigned(r.net20) + ' over 20 sessions (' + (f > 0 ? '+' : '') + f.toFixed(1) + '% of normal trading), ' + crSigned(r.net5) + ' in the last 5. ' +
      Math.round(N(r.breadth) || 0) + '% of its stocks have money coming in.</p>';
    if (inds.length) h += '<h3 class="skh">Industries</h3><div class="card mv">' + inds.map(function (x) {
      var v = N(x.flowPct) || 0;
      return '<div class="srow"><div class="fr1"><b>' + tx(x.name) + '</b><span class="sp"></span><span class="num ' + tone(v) + '">' + crSigned(x.net20) + '</span></div><div class="fr1">' + heat(v, max) + '<span class="num ' + tone(v) + ' fp">' + (v > 0 ? '+' : '') + v.toFixed(1) + '%</span></div><div class="fr3"><span class="mut">' + (N(x.n) || 0) + ' stocks</span></div></div>';
    }).join('') + '</div>';
    h += '<h3 class="skh">Stocks · money coming in first</h3><div class="card mv">' + A(r.stocks).map(function (x) { return flowRow(x); }).join('') + '</div>';
    return shell(name, h, foot);
  }
  function moneyCard(d) {
    var m = O(d.money);
    if (!isObj(d.money)) return '';
    var f = O(m.flow), hd = O(m.holders), tiles = [];
    if (isObj(m.flow)) {
      tiles.push(tile('Net money, 20 sessions', crSigned(f.net20), 'delivered value, up days minus down days', N(f.net20) > 0 ? 'up' : N(f.net20) < 0 ? 'down' : ''));
      tiles.push(tile('Net money, 5 sessions', crSigned(f.net5), '', N(f.net5) > 0 ? 'up' : N(f.net5) < 0 ? 'down' : ''));
      tiles.push(tile('Delivery', N(f.dlv20) > 0 ? Math.round(N(f.dlv20)) + '%' : DASH, N(f.dlv1) > 0 ? 'today ' + Math.round(N(f.dlv1)) + '% · 20-day average shown' : '20-day average'));
      tiles.push(tile('Money-in rank', N(f.moneyIn) >= 0 ? Math.round(N(f.moneyIn)) + ' / 100' : DASH, N(f.moneyIn) >= 0 ? 'vs all liquid NSE stocks' : 'too thinly traded'));
    }
    if (T(m.sector).trim()) tiles.push(tile('Sector', '#' + (N(m.sectorRank) || DASH) + ' of ' + (N(m.sectorOf) || DASH), esc(T(m.sector)) + (T(m.industry).trim() ? ' · ' + esc(T(m.industry)) : '')));
    var hold = '';
    if (isObj(m.holders)) {
      var names = ['Promoters', 'FIIs', 'Mutual funds', 'Other institutions', 'Small retail'], nw = arr(hd.now), pv = arr(hd.prev), has = arr(hd.has);
      hold = '<h3 class="skh sub">Shareholding · ' + esc(qName(hd.qdate)) + '</h3><table class="ht"><tr><th></th><th>Now</th><th>Prev qtr</th><th>Change</th></tr>' + names.map(function (n, i) {
        var a = N(nw[i]), b = N(pv[i]);
        if (i > 0 && has[i] !== true && !(a > 0)) return '';
        var dd = has[i] === true && a !== null && b !== null ? a - b : null;
        return '<tr><td>' + n + '</td><td class="num">' + (a !== null ? a.toFixed(2) + '%' : DASH) + '</td><td class="num">' + (has[i] === true && b !== null ? b.toFixed(2) + '%' : DASH) + '</td><td class="num ' + tone(dd) + '">' + (dd === null ? DASH : (dd > 0 ? '+' : dd < 0 ? '−' : '') + Math.abs(dd).toFixed(2)) + '</td></tr>';
      }).join('') + '</table><p class="sk-p mut">Filed ' + esc(isoDate(hd.filed)) + '. Change is in percentage points of all shares.</p>';
    }
    var deals = A(m.deals).map(function (x) { x = O(x); return '<li>' + esc(isoDate(x.date)) + ' · ' + esc(T(x.kind)) + ' ' + esc(T(x.side)) + ' · ' + tx(x.client) + ' · ' + croreTxt(x.valueCr) + '</li>'; }).join('');
    return '<section class="card sk-card" id="sk-money"><h3 class="skh">Money flow & big holders</h3>' +
      (T(m.line).trim() ? '<p class="sk-p">' + esc(T(m.line).trim()) + '</p>' : '') +
      (tiles.length ? '<div class="sg">' + tiles.join('') + '</div>' : '') + hold +
      (deals ? '<h3 class="skh sub">Bulk / block deals</h3><ul class="dl">' + deals + '</ul>' : '') +
      '<p class="sk-p mut">NSE data up to ' + esc(isoDate(m.asof)) + '. Money flow alone did not predict returns in testing; read it with the setup.</p></section>';
  }
  /* ---------- sheets ---------- */
  function shell(title, body, foot) {
    return '<div class="scrim" data-c="sheet-close"></div><section class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
      '<div class="grab"></div><div class="sh"><h2>' + esc(title) + '</h2><button type="button" class="iconbtn" data-c="sheet-close" aria-label="Close">' + ic('x') + '</button></div>' +
      '<form class="sb" id="sheetform" novalidate autocomplete="off">' + body + '</form>' + (foot ? '<div class="sf">' + foot + '</div>' : '') + '</section>';
  }
  function field(name, label, value, o) {
    o = o || {};
    return '<label class="fld" data-f="' + name + '"><span class="lb"><span>' + esc(label) + '</span>' + (o.hint ? '<i>' + esc(o.hint) + '</i>' : '') + '</span>' +
      '<span class="inp">' + (o.pre ? '<span class="u">' + esc(o.pre) + '</span>' : '') +
      '<input name="' + name + '" type="' + (o.secret ? 'password' : 'text') + '" autocomplete="' + (o.secret ? 'current-password' : 'off') + '" inputmode="' + (o.mode || 'decimal') + '" value="' + esc(value) + '"' + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') +
      (o.caps ? ' autocapitalize="characters" spellcheck="false" autocorrect="off"' : '') + ' maxlength="' + (o.max || 14) + '" enterkeyhint="' + (o.enter || 'next') + '">' +
      (o.post ? '<span class="u post">' + esc(o.post) + '</span>' : '') + '</span>' +
      '<span class="err"></span>' + (o.help ? '<span class="help">' + esc(o.help) + '</span>' : '') + '</label>';
  }
  function takeCalc(g, price, qty) {
    g = O(g);
    var p = N(price), q = N(qty), sl = N(g.sl), t2 = N(g.t2), mx = N(g.entryMax);
    var ok = p !== null && p > 0 && q !== null && q > 0;
    var h = '<div><span>You invest</span><b>' + (ok ? rs(p * q) : DASH) + '</b></div>' +
      '<div><span>Loss if stop-loss ' + pxBare(sl) + ' hits</span><b class="down">' + (ok && sl !== null && sl > 0 && p > sl ? rs((p - sl) * q) : DASH) + '</b></div>' +
      '<div><span>Gain if Target 2 ' + pxBare(t2) + ' hits</span><b class="up">' + (ok && t2 !== null && t2 > p ? rs((t2 - p) * q) : DASH) + '</b></div>';
    if (ok && mx !== null && mx > 0 && p > mx) h += '<div><span class="down">Above the entry zone (max ' + px(mx) + '). Risk grows and reward shrinks.</span></div>';
    if (ok && sl !== null && sl > 0 && p <= sl) h += '<div><span class="down">This price is at or below the stop-loss.</span></div>';
    return h;
  }
  function closeCalc(t, price) {
    t = O(t);
    var p = N(price), e = N(t.entry), q = N(t.qty);
    var ok = p !== null && p > 0 && e !== null && e > 0 && q !== null && q > 0;
    var d = ok ? (p - e) * q : null;
    return '<div><span>Bought</span><b>' + qtyStr(q) + ' × ' + px(e) + '</b></div>' +
      '<div><span>Result before charges</span><b class="' + tone(d) + '">' + (ok ? rs(d, true) + ' (' + pc((p - e) / e * 100, true) + ')' : DASH) + '</b></div>';
  }
  function deviceList(dev) {
    var known = dev && typeof dev === 'object';
    function row(ok, title, good, bad, cmd, cta) {
      var st = !known ? 'unk' : ok === true ? 'ok' : 'no';
      return '<div class="chk ' + st + '"><span class="ci">' + ic(st === 'ok' ? 'check' : st === 'no' ? 'warn' : 'info') + '</span>' +
        '<div class="t"><b>' + title + '</b><span>' + (st === 'ok' ? good : st === 'no' ? bad : 'Could not check this setting.') + '</span></div>' +
        (st === 'ok' ? '<span class="okl">OK</span>' : btn(cmd, null, cta, 'sm')) + '</div>';
    }
    dev = O(dev);
    return row(dev.notifications, 'Notifications', 'Allowed. Alerts can show on your phone.', 'Blocked. You will not see buy or sell alerts.', 'dev-notif', 'Allow') +
      row(dev.batteryUnrestricted, 'Battery', 'Unrestricted. Scans can run in the background.', 'Restricted. Android may stop the 15-minute scans.', 'dev-battery', 'Fix') +
      row(dev.exactAlarms, 'Exact alarms', 'Allowed. Scans run on time.', 'Not allowed. Scans may run late.', 'dev-alarm', 'Allow');
  }
  function toggle(name, on, title, sub) {
    return '<button type="button" class="tog" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" data-c="tog" data-id="' + name + '">' +
      '<span class="t"><b>' + title + '</b><span>' + sub + '</span></span><span class="st">' + (on ? 'On' : 'Off') + '</span><span class="sw"></span></button>';
  }
  function nums(v) { return Array.isArray(v) ? v.map(function (x) { var n = N(x); return n === null ? 0 : n; }) : []; }
  function volTxt(v) {
    var n = N(v); if (n === null || n <= 0) return DASH;
    if (n >= 1e7) return (n / 1e7).toFixed(2) + ' Cr';
    if (n >= 1e5) return (n / 1e5).toFixed(2) + ' L';
    return grp(String(Math.round(n)));
  }
  /* o (optional) = {emas:{10:true,..}, vol:true, levels:[{k:'sup'|'res'|'stop', t, v}]}. Without o this is the original chart. */
  function chartSvg(res, o) {
    var c = nums(res.c), op = nums(res.o), hi = nums(res.h), lo = nums(res.l), d = nums(res.d), m50 = nums(res.sma50), m200 = nums(res.sma200), vv = nums(res.v);
    var n = Math.min(c.length, op.length, hi.length, lo.length);
    if (n < 5) return '<p class="lead">Not enough price history to draw a chart.</p>';
    var useVol = !!(o && o.vol) && vv.length >= n && vv.slice(0, n).some(function (x) { return x > 0; });
    var Wd = 360, L = 6, R = o ? 50 : 52, Tp = 8, pw = Wd - L - R, i;
    var ph = o ? 190 : 202, vTop = Tp + ph + 8, vh = useVol ? 30 : 0;
    var Ht = o ? (useVol ? vTop + vh + 18 : Tp + ph + 22) : 230, labY = Ht - 5;
    var xa = o && o.ext ? chartExt(res) : null, rTop = Ht - 12, rH = 40;            /* indicators (chartind.js): RSI pane, Darvas boxes */
    if (xa && O(o.ext).rsi) { Ht += rH + 6; labY = Ht - 5; }
    var mn = Infinity, mx = -Infinity;
    for (i = 0; i < n; i++) { if (lo[i] > 0 && lo[i] < mn) mn = lo[i]; if (hi[i] > mx) mx = hi[i]; }
    if (!(mx > mn)) { mx = mn * 1.01 + 1; }
    var lv = (o ? A(o.levels) : A(res.levels)).map(function (x) { return { k: T(x.k || x.kind), t: T(x.t || x.label), v: N(x.v) }; }).filter(function (x) { return x.v > 0; });
    var span = mx - mn;
    lv = lv.filter(function (x) { return x.v > mn - span * 0.6 && x.v < mx + span * 0.6; });
    lv.forEach(function (x) { if (x.v < mn) mn = x.v; if (x.v > mx) mx = x.v; });
    var emaKeys = [200, 100, 50, 20, 10].filter(function (k) { return o && O(o.emas)[k]; });
    var span2 = mx - mn;
    emaKeys.forEach(function (k) { var a = nums(res['ema' + k]), lastv = a.length ? a[Math.min(a.length, n) - 1] : 0; if (lastv > 0 && lastv > mn - span2 * 0.25 && lastv < mx + span2 * 0.25) { if (lastv < mn) mn = lastv; if (lastv > mx) mx = lastv; } });
    var pad = (mx - mn) * 0.06; mn -= pad; mx += pad;
    var X = function (k) { return L + (k + 0.5) * pw / n; }, Y = function (v) { return Tp + (mx - v) / (mx - mn) * ph; };
    var area = !!(o && o.area), lineMode = !!o && (n > 300 || area);
    var bw = Math.max(o ? 0.7 : 1, Math.min(5, pw / n * 0.62));
    var g = '<defs><clipPath id="cclip"><rect x="' + L + '" y="' + Tp + '" width="' + pw + '" height="' + ph + '"/></clipPath></defs>';
    for (i = 0; i < 3; i++) {                                  /* three quiet gridlines, price labels in the right gutter */
      var gv = mn + (mx - mn) * (i + 0.5) / 3, gy = Y(gv);
      g += '<line x1="' + L + '" x2="' + (Wd - R) + '" y1="' + gy.toFixed(1) + '" y2="' + gy.toFixed(1) + '" class="grid"/><text x="' + (Wd - R + 4) + '" y="' + (gy + 3.5).toFixed(1) + '" class="ax">' + esc(pxNum(gv)) + '</text>';
    }
    var lastM = -1, lastLX = -99;
    for (i = 0; i < n; i++) {
      var t = ts(d[i]); if (t === null) continue;
      var dt = ist(t), mo = dt.getUTCMonth();
      if (mo !== lastM) {
        if (lastM !== -1 && X(i) < Wd - R - 14 && (!o || X(i) - lastLX >= 36)) {
          g += '<text x="' + X(i).toFixed(1) + '" y="' + labY + '" class="ax">' + MON[mo] + (o && mo === 0 ? ' ’' + String(dt.getUTCFullYear()).slice(2) : '') + '</text>'; lastLX = X(i);
        }
        lastM = mo;
      }
    }
    var line = function (arr, cls) {
      var pts = [], seg = '';
      for (var k = 0; k < n; k++) { if (arr[k] > 0) pts.push(X(k).toFixed(1) + ',' + Y(arr[k]).toFixed(1)); else if (pts.length) { if (pts.length > 1) seg += '<polyline class="' + cls + '" points="' + pts.join(' ') + '"/>'; pts = []; } }
      if (pts.length > 1) seg += '<polyline class="' + cls + '" points="' + pts.join(' ') + '"/>';
      return seg;
    };
    var cl = '';
    if (o) { emaKeys.forEach(function (k) { cl += line(nums(res['ema' + k]), 'e' + k); }); }
    else {
      var x50 = nums(res.ema50), x200 = nums(res.ema200);
      cl += line(x200.length ? x200 : m200, 'ma200') + line(x50.length ? x50 : m50, 'ma50') + line(nums(res.ema20), 'ema20') + line(nums(res.ema10), 'ema10');
    }
    var cs = '';
    if (area) {
      var f0 = 0, fl = 0, k0 = -1, k1 = -1;
      for (i = 0; i < n; i++) if (c[i] > 0) { if (k0 < 0) { k0 = i; f0 = c[i]; } k1 = i; fl = c[i]; }
      var upd = fl >= f0, ac = upd ? 'au' : 'ad';
      if (k0 >= 0 && k1 > k0) {
        var pts2 = []; for (i = k0; i <= k1; i++) if (c[i] > 0) pts2.push(X(i).toFixed(1) + ',' + Y(c[i]).toFixed(1));
        cs += '<defs><linearGradient id="agr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="' + ac + 's0"/><stop offset="1" class="' + ac + 's1"/></linearGradient></defs>' +
          '<polygon fill="url(#agr)" points="' + X(k0).toFixed(1) + ',' + (Tp + ph).toFixed(1) + ' ' + pts2.join(' ') + ' ' + X(k1).toFixed(1) + ',' + (Tp + ph).toFixed(1) + '"/>' +
          '<line x1="' + L + '" x2="' + (Wd - R) + '" y1="' + Y(f0).toFixed(1) + '" y2="' + Y(f0).toFixed(1) + '" class="startln"/>' +
          '<polyline class="' + ac + '" points="' + pts2.join(' ') + '"/><circle cx="' + X(k1).toFixed(1) + '" cy="' + Y(fl).toFixed(1) + '" r="4" class="' + ac + 'dot"/>';
      }
    } else if (lineMode) cs += line(c.slice(0, n), 'cls');
    else for (i = 0; i < n; i++) {
      if (!(c[i] > 0)) continue;
      var up = c[i] >= op[i], x = X(i), y1 = Y(Math.max(op[i], c[i])), y2 = Y(Math.min(op[i], c[i]));
      cs += '<line x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + Y(hi[i]).toFixed(1) + '" y2="' + Y(lo[i] > 0 ? lo[i] : c[i]).toFixed(1) + '" class="' + (up ? 'cu' : 'cd') + '"/>' +
        '<rect x="' + (x - bw / 2).toFixed(1) + '" y="' + y1.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(0.8, y2 - y1).toFixed(1) + '" class="' + (up ? 'bu' : 'bd') + '"/>';
    }
    var ls = '', lbl = '', prevY = -99;
    lv.slice().sort(function (a, b) { return b.v - a.v; }).forEach(function (x) {
      var y = Y(x.v), cls = x.k === 'stop' ? 'lstop' : x.k === 'target' ? 'ltgt' : x.k === 'sup' ? 'lsup' : x.k === 'res' ? 'lres' : x.k === 'trail' ? 'lstop' : 'lent';
      ls += '<line x1="' + L + '" x2="' + (Wd - R) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '" class="lvl ' + cls + '"/>';
      if (o && x.t) { var ly = Math.max(y - 3, prevY + 10); if (ly > Tp + ph - 2) ly = Tp + ph - 2; prevY = ly; lbl += '<text x="' + (L + 3) + '" y="' + ly.toFixed(1) + '" class="lvt ' + cls + '">' + esc(x.t.slice(0, 18) + ' ' + pxNum(x.v)) + '</text>'; }
    });
    var dvx = xa && O(o.ext).dv ? CIx().svgBoxes(xa, X, Y, Math.max(0.6, Math.min(5, pw / n * 0.62)) / 2) : '';
    g += '<g clip-path="url(#cclip)">' + dvx + cl + cs + ls + '</g>' + lbl;
    if (xa && O(o.ext).rsi) g += CIx().svgRsi(xa, X, L, pw, rTop, rH, 0);
    if (o) {
      var lc = c[n - 1];
      if (lc > 0 && lc >= mn && lc <= mx) {
        var ly2 = Y(lc);
        g += '<line x1="' + L + '" x2="' + (Wd - R) + '" y1="' + ly2.toFixed(1) + '" y2="' + ly2.toFixed(1) + '" class="lastl"/><rect x="' + (Wd - R + 1) + '" y="' + (ly2 - 7).toFixed(1) + '" width="' + (R - 2) + '" height="14" rx="3" class="lastb"/><text x="' + (Wd - R + 4) + '" y="' + (ly2 + 3.5).toFixed(1) + '" class="lastt">' + esc(pxNum(lc)) + '</text>';
      }
    }
    if (useVol) {
      var maxV = 0; for (i = 0; i < n; i++) if (vv[i] > maxV) maxV = vv[i];
      var vw = Math.max(0.6, Math.min(5, pw / n * 0.7));
      for (i = 0; i < n; i++) {
        if (!(vv[i] > 0) || !(maxV > 0)) continue;
        var bh = Math.max(0.6, vv[i] / maxV * vh);
        g += '<rect x="' + (X(i) - vw / 2).toFixed(1) + '" y="' + (vTop + vh - bh).toFixed(1) + '" width="' + vw.toFixed(1) + '" height="' + bh.toFixed(1) + '" class="' + (c[i] >= op[i] ? 'vu' : 'vd') + '"/>';
      }
    }
    var geo = '', xh = '';
    if (o) { /* geometry for the press-and-hold crosshair (app.js reads these) */
      geo = ' data-n="' + n + '" data-l="' + L + '" data-pw="' + pw + '" data-vw="' + Wd + '" data-tp="' + Tp + '" data-ph="' + ph + '" data-mn="' + mn + '" data-mx="' + mx + '"';
      xh = '<g class="xh" id="xh"><line class="xl" x1="0" x2="0" y1="' + Tp + '" y2="' + (Tp + ph) + '"/><circle class="xd" r="3.4" cx="0" cy="0"/></g>';
    }
    return '<svg class="chart' + (o ? ' big' : '') + '" viewBox="0 0 ' + Wd + ' ' + Ht + '"' + geo + ' role="img" aria-label="' + (useVol ? 'Price chart with volume' : 'Price chart') + '">' + g + xh + '</svg>';
  }
  function chartSheet(sym, ch) {
    var res = O(ch.res), title = sym || 'Chart';
    if (T(ch.err).trim()) return shell(title, '<p class="lead">' + esc(T(ch.err).trim()) + '</p>', btn('sheet-close', null, 'Close', ''));
    if (!ch.res) return shell(title, '<div class="cload"><span class="spin"></span>Loading price history…</div>', btn('sheet-close', null, 'Close', ''));
    var st = O(res.stats), nm = T(res.name).trim();
    var lv = A(res.levels).filter(function (x) { return N(x.v) > 0; });
    var body = (nm && nm !== sym ? '<p class="lead cname">' + esc(nm) + '</p>' : '') +
      '<div class="cpx"><span class="big num">' + px(st.ltp) + '</span><span class="num ' + tone(st.ret5) + '">' + pc(st.ret5, true) + ' in a week</span></div>' +
      chartSvg(res) +
      '<div class="cleg"><span><i class="e10"></i>10-day EMA</span><span><i class="e20"></i>20-day EMA</span><span><i class="s50"></i>50-day EMA</span><span><i class="s200"></i>200-day EMA</span></div>';
    if (lv.length) body += '<div class="clv">' + lv.map(function (x) {
      var k = T(x.kind), cls = k === 'stop' ? 'lstop' : k === 'target' ? 'ltgt' : 'lent';
      var diff = N(st.ltp) > 0 ? (N(x.v) / N(st.ltp) - 1) * 100 : null;
      return '<div class="' + cls + '"><i></i><span class="t">' + tx(x.label) + '</span><b class="num">' + px(x.v) + '</b><span class="num mut">' + (diff === null ? '' : pc(diff, true)) + '</span></div>';
    }).join('') + '</div>';
    var cell = function (k, v, cls) { return '<div><div class="k">' + k + '</div><div class="v num ' + (cls || '') + '">' + v + '</div></div>'; };
    var vs = function (ma) { var a = N(ma), l = N(st.ltp); return a > 0 && l > 0 ? pc((l / a - 1) * 100, true) : DASH; };
    var vt = function (ma) { var a = N(ma), l = N(st.ltp); return a > 0 && l > 0 ? tone(l - a) : ''; };
    body += '<div class="cst">' + cell('1 month', pc(st.ret21, true), tone(st.ret21)) + cell('3 months', pc(st.ret63, true), tone(st.ret63)) + cell('6 months', pc(st.ret126, true), tone(st.ret126)) +
      cell('vs 50-day avg', vs(st.sma50), vt(st.sma50)) + cell('vs 200-day avg', vs(st.sma200), vt(st.sma200)) + cell('RSI (14)', N(st.rsi14) > 0 ? String(Math.round(N(st.rsi14))) : DASH) +
      cell('52-week high', px(st.high52)) + cell('52-week low', px(st.low52)) + cell('From high', N(st.high52) > 0 && N(st.ltp) > 0 ? pc((N(st.ltp) / N(st.high52) - 1) * 100, true) : DASH) + '</div>';
    return shell(title, body, btn('sheet-close', null, 'Close', ''));
  }
  /* ---------- stock page ---------- */
  var EMAS = [10, 20, 50, 100, 200];
  var EMA_COL = { 10: '#E5B04C', 20: '#F08A5D', 50: '#6BA6FF', 100: '#4DC4D8', 200: '#B48CF2' };
  var RANGES = [[130, '6M'], [260, '1Y'], [500, '2Y']];
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function emaOn(ui) { var o = O(ui.emaOn), r = {}; EMAS.forEach(function (k) { r[k] = (k in o) ? !!o[k] : (k === 20 || k === 50); }); return r; }
  /* a value the page can trust: null when unknown (missing, or 0 meaning "not enough bars") */
  function pv(v, need, bars) {
    var n = N(v); if (n === null) return null;
    var b = N(bars);
    if (b !== null && b > 0 && b < need) return null;
    if (n === 0 && !(b !== null && b >= need)) return null;
    return n;
  }
  function croreTxt(v) {
    var n = N(v); if (n === null || n <= 0) return DASH;
    return '₹' + (n >= 1000 ? grp(String(Math.round(n))) : n >= 10 ? n.toFixed(1) : n.toFixed(2)) + ' cr';
  }
  function arrow(n) { return n > 0 ? '▲ ' : n < 0 ? '▼ ' : ''; }
  function skel(cls) { return '<div class="skel ' + (cls || '') + '"></div>'; }
  function skCard(h, lines) {
    var b = '';
    for (var i = 0; i < lines; i++) b += skel('l' + (i % 3));
    return '<section class="card sk-card"><h3 class="skh">' + esc(h) + '</h3>' + b + '</section>';
  }

  function stockHead(sym, ui) {
    var st = O(ui.stock), info = O(st.info), name = T(info.name).trim() || T(st.name).trim();
    return '<div class="sid"><b class="clip">' + (T(sym).trim() ? esc(T(sym).trim()) : DASH) + '</b><span class="clip">' + (name && name !== T(sym).trim() ? esc(name) : '&nbsp;') + '</span></div>' +
      '<button type="button" class="iconbtn" data-c="sheet-close" aria-label="Close">' + ic('x') + '</button>';
  }
  function stockPrice(ui) {
    var st = O(ui.stock);
    if (!isObj(st.info)) {
      if (T(st.err).trim()) return '';
      return '<div class="sk-px"><div class="skel pxb"></div><div class="skel pxs"></div></div>';
    }
    var d = st.info, ltp = N(d.ltp), prev = N(d.prevClose), pct = N(d.dayChgPct);
    var chg = ltp !== null && ltp > 0 && prev !== null && prev > 0 ? ltp - prev : null;
    var cls = tone(pct !== null ? pct : chg);
    var when;
    if (d.live === true) when = '<span class="lv-tag"><i></i>live' + (ts(d.asOf) !== null ? ' · ' + hm(d.asOf) : '') + '</span>';
    else when = '<span class="lc-tag">last close' + (barDayText(d.barDay) ? ' · ' + esc(barDayText(d.barDay)) : '') + '</span>';
    return '<div class="sk-px"><div class="pxl"><span class="big num">' + px(d.ltp) + '</span>' +
      '<span class="chg num ' + cls + '">' + (pct !== null || chg !== null ? arrow(pct !== null ? pct : chg) + (chg !== null ? (Math.abs(chg) > 0 ? px(Math.abs(chg)) : '₹0.00') + ' ' : '') + (pct !== null ? '(' + pc(pct, true, true) + ')' : '') : DASH) + '</span></div>' +
      '<div class="pxm">' + when + (d.liquid === false ? '<span class="nl-tag">' + ic('warn') + 'not liquid</span>' : '') + '</div></div>';
  }
  function stockActions(S, ui) {
    var st = O(ui.stock), sym = T(st.sym).trim();
    if (!isObj(st.info)) {
      if (T(st.err).trim()) return '';
      return '<div class="sk-act"><div class="skel b"></div><div class="skel b"></div></div>';
    }
    var inW = st.info.inWatch === true, busy = pend(ui, 'addWatch:' + sym) || pend(ui, 'removeWatch:' + sym);
    var held = st.info.isHolding === true || A(O(S).holdings).some(function (h) { return T(h.sym).trim().toUpperCase() === sym.toUpperCase(); });
    return '<div class="sk-act"><button type="button" class="btn grow wbtn' + (inW ? ' on' : '') + '" data-c="watch" aria-pressed="' + (inW ? 'true' : 'false') + '"' + (busy ? ' disabled' : '') + '>' +
      (inW ? ic('check') + 'In watchlist' : ic('plus') + 'Watchlist') + '</button>' +
      (held ? '<div class="inhold">' + ic('check') + 'In portfolio</div>' : btn('stock-add', sym, 'Add to portfolio', 'grow', { icon: 'portfolio' })) +
      targetButton(S, ui, sym) + '</div>';
  }
  function stockChartPart(ui, which) {
    var st = O(ui.stock), info = O(st.info), on = emaOn(ui), res = isObj(st.chart) ? st.chart : null;
    var want = N(st.want) || 130, loading = N(st.inflight) > 0;
    if (!res && T(st.err).trim() && !isObj(st.info)) return '';
    var NL = isObj(info.listing), nb = N(O(info.listing).bars) || N(info.bars) || 0;
    var rl = !NL ? RANGES : nb > 130 ? [[130, '6M'], [500, 'Since listing']] : [[500, 'Since listing']];
    var ctype = T(O(ui.cfOpts).type) === 'line' ? 'line' : 'candle';
    var chips = '<div class="cxbar"><span class="rc" role="group" aria-label="Chart range">' + rl.map(function (r) {
      var on = want === r[0] || (NL && nb <= 130);
      return '<button type="button" class="rchip' + (on ? ' on' : '') + '" data-c="range" data-id="' + r[0] + '" aria-pressed="' + on + '"><span>' + r[1] + '</span></button>';
    }).join('') + '</span><span class="cfsp"></span>' + cfTypeBtns(ctype, 'ctype') + (res ? '<button type="button" class="xpand" data-c="chartfull" aria-label="Expand the chart to full screen">' + ic('expand') + '</button>' : '') + '</div>';
    var lvls = [], lv = O(info.levels);
    if (N(lv.support) > 0) lvls.push({ k: 'sup', t: 'Support', v: lv.support });
    if (N(lv.resistance) > 0) lvls.push({ k: 'res', t: 'Resistance', v: lv.resistance });
    if (N(lv.trailStop) > 0) lvls.push({ k: 'stop', t: 'Trail stop', v: lv.trailStop });
    var body;
    var cx = CIx() ? CIx().inlineOpts() : null, xa = cx && res ? chartExt(res) : null, alv = xa && cx.lv ? CIx().inlineLevels(xa) : [];
    if (res) body = chartSvg(res, { emas: on, vol: true, levels: cx && cx.lv ? (O(ui).fullCards === true ? lvls.concat(alv) : alv) : [], area: ctype === 'line', ext: cx });
    else if (T(st.chartErr).trim()) body = '<div class="cerr">' + ic('warn') + '<span>' + esc(T(st.chartErr).trim()) + '</span>' + btn('chart-retry', null, 'Retry', 'sm') + '</div>';
    else body = '<div class="skel chartsk"></div>';
    var ema = EMAS.map(function (k) {
      var v = N(O(info.ema)['e' + k]);
      if (!(v > 0) && res) { var a = nums(res['ema' + k]); v = a.length ? a[a.length - 1] : null; }
      if (NL && !(v > 0)) return '';
      return '<button type="button" class="echip' + (on[k] ? ' on' : '') + '" data-c="ema" data-id="' + k + '" aria-pressed="' + (on[k] ? 'true' : 'false') + '" style="--c:' + EMA_COL[k] + '">' +
        '<span class="el"><i></i>EMA ' + k + '</span><span class="ev num">' + emaNum(v) + '</span></button>';
    }).join('');
    var legend = lvls.length && cx && cx.lv ? '<div class="clg">' + lvls.map(function (x) { return '<span class="' + (x.k === 'stop' ? 'lstop' : x.k === 'sup' ? 'lsup' : 'lres') + '"><i></i>' + esc(x.t) + '</span>'; }).join('') + '</div>' : '';
    var chartHtml = chips + (res ? '<div class="cro" id="st-cro" aria-live="off">' + croHtml(null) + '</div>' : '') + '<div class="cwrap' + (loading && res ? ' loading' : '') + (res ? ' live' : '') + '">' + body + (loading && res ? '<div class="cov"><span class="spin"></span>Loading</div>' : '') + '</div>';
    var chipHtml = '<div class="elg" role="group" aria-label="Moving averages">' + ema + '</div>' + (cx && res ? inlineIndChips(cx, xa) : '') + legend;
    return which === 'chips' ? chipHtml : chartHtml;
  }
  /* ---------- chart indicators (chartind.js); absent in node unless required ---------- */
  function CIx() {
    if (root.CI) return root.CI;
    try { if (typeof require === 'function') return require('./chartind.js'); } catch (e) { /* not available */ }
    return null;
  }
  function chartExt(res) { var C = CIx(); if (!C) return null; try { var a = C.analyze(res); return a && a.ok ? a : null; } catch (e) { return null; } }
  function inlineIndChips(cx, xa) {
    var rv = xa ? xa.rsi[xa.n - 1] : NaN, nb = xa ? xa.sr.res.length + xa.sr.sup.length : 0, db = xa && xa.darvas.length ? xa.darvas[xa.darvas.length - 1] : null;
    var items = [['rsi', 'RSI', rv === rv && rv !== undefined ? rv.toFixed(0) : ''], ['lv', 'Levels', nb ? String(nb) : ''], ['dv', 'Darvas', db ? (db.out === 0 ? 'in box' : db.out > 0 ? 'out' : 'down') : '']];
    return '<div class="xlg" role="group" aria-label="Chart indicators">' + items.map(function (it) {
      var on = cx[it[0]] === true;
      return '<button type="button" class="xchip' + (on ? ' on' : '') + '" data-c="cx" data-id="' + it[0] + '" aria-pressed="' + on + '"><span class="el">' + esc(it[1]) + '</span>' + (it[2] ? '<span class="ev num">' + esc(it[2]) + '</span>' : '') + '</button>';
    }).join('') + '</div>';
  }
  function cfIndBtn() { return CIx() ? '<button type="button" class="cfib" id="cf-indb" data-c="cf-ind" aria-haspopup="dialog" aria-expanded="false" aria-label="Indicators">' + ic('layers') + '<span class="cfit">Indicators</span><em></em></button>' : ''; }

  function daysAgo(n) { n = N(n); if (n === null) return ''; if (n < 0) return 'over 60 days ago'; if (n === 0) return 'today'; return n === 1 ? '1 day ago' : n + ' days ago'; }
  function crossCard(d) {
    var c = O(d.cross), above = c.state === 'ABOVE', below = c.state === 'BELOW';
    var gap = N(c.gapPct), ds = N(c.daysSince), conv = c.converging === true ? 1 : c.converging === false ? 0 : -1;
    var stt = above ? tag('hold', '10 above 20', 'up') : below ? tag('sell', '10 below 20', 'down') : tag('neutral', 'Not clear');
    var big, unit;
    if (ds === null) { big = DASH; unit = ''; }
    else if (ds === 0) { big = 'Today'; unit = 'crossed on the latest bar'; }
    else if (ds < 0) { big = '60+'; unit = 'days, no recent cross'; }
    else { big = String(Math.round(ds)); unit = ds === 1 ? 'day since the cross' : 'days since the cross'; }
    var pos = gap === null ? null : 50 + Math.max(-1, Math.min(1, gap / 2)) * 46;
    var gauge = '<div class="gz"><div class="gt" role="img" aria-label="Gap between the 10 and 20 EMA"><i class="gl"></i><i class="gr"></i><i class="gc"></i>' +
      (pos !== null ? '<i class="gm ' + tone(gap) + '" style="left:' + pos.toFixed(1) + '%"></i>' : '') + '</div>' +
      '<div class="gs"><span>10 below 20</span><span>cross</span><span>10 above 20</span></div></div>';
    var dir = conv === 1 ? '<div class="gdir"><b>→ ←</b> gap narrowing: the two lines are moving together</div>' : conv === 0 ? '<div class="gdir"><b>← →</b> gap widening: the two lines are moving apart</div>' : '';
    return '<section class="card sk-card" id="sk-cross"><h3 class="skh">10 / 20 EMA</h3>' +
      '<div class="xt"><div><div class="k">Now</div><div class="xv">' + stt + '</div></div>' +
      '<div><div class="k">Last cross</div><div class="xv num">' + esc(big) + '</div><div class="xs">' + esc(unit) + '</div></div>' +
      '<div><div class="k">Gap</div><div class="xv num ' + tone(gap) + '">' + (gap === null ? DASH : arrow(gap) + pc(Math.abs(gap), false, true)) + '</div><div class="xs">' + (conv === 1 ? 'narrowing' : conv === 0 ? 'widening' : '') + '</div></div></div>' +
      gauge + dir + (T(c.text).trim() ? '<p class="sk-p">' + esc(T(c.text).trim()) + '</p>' : '') + '</section>';
  }
  function emaTable(d) {
    var e = O(d.ema), dist = O(d.emaDist), ltp = N(d.ltp), st = O(d.stack), g = O(d.golden);
    var NL = isObj(d.listing);
    var rows = EMAS.map(function (k) {
      var v = N(e['e' + k]), dv = N(dist['e' + k]);
      if (!(v > 0)) { v = null; dv = null; if (NL) return ''; }
      else if (dv === null && ltp > 0) dv = (ltp / v - 1) * 100;
      return '<div class="et"><span class="ek"><i style="background:' + EMA_COL[k] + '"></i>EMA ' + k + '</span><span class="num ev">' + (v === null ? DASH : px(v)) + '</span>' +
        '<span class="num ed ' + (dv === null ? 'mut' : tone(dv)) + '">' + (dv === null ? DASH : arrow(dv) + pc(Math.abs(dv), false, true)) + '</span></div>';
    }).join('');
    var gl = g.state === 'ABOVE' ? tag('hold', '50 above 200', 'up') : g.state === 'BELOW' ? tag('sell', '50 below 200', 'down') : tag('neutral', '50 / 200');
    return '<section class="card sk-card" id="sk-ema"><h3 class="skh">Moving averages</h3>' +
      '<div class="et eh"><span>Average</span><span>Value</span><span>Price vs it</span></div>' + rows +
      (NL && !(N(e.e200) > 0) ? '' : '<div class="sr"><div class="srl">' + (stackTag(st.label, T(st.label) === 'BULLISH' ? 'up' : T(st.label) === 'BEARISH' ? 'down' : 'minus') || tag('neutral', 'Stack')) + '<span class="srk">Order of the averages</span></div>' + (T(st.text).trim() ? '<p class="sk-p">' + esc(T(st.text).trim()) + '</p>' : '') + '</div>' +
      '<div class="sr"><div class="srl">' + gl + '<span class="srk">50 / 200 EMA</span></div>' + (T(g.text).trim() ? '<p class="sk-p">' + esc(T(g.text).trim()) + '</p>' : '') + '</div>') + '</section>';
  }
  function checksCard(d) {
    var cs = A(d.checks).slice(0, 14);
    return '<section class="card sk-card" id="sk-checks"><h3 class="skh">Technical checklist</h3>' + (cs.length ? '<ul class="tks">' + cs.map(function (x) {
      var ok = x.ok === true;
      return '<li class="tk ' + (ok ? 'ok' : 'no') + '"><span class="ti">' + ic(ok ? 'check' : 'x') + '</span><div class="tt"><b>' + tx(x.label) + '<em class="sr-only">' + (ok ? ' (passes)' : ' (does not pass)') + '</em></b>' + (T(x.text).trim() ? '<span>' + esc(T(x.text).trim()) + '</span>' : '') + '</div></li>';
    }).join('') + '</ul>' : '<p class="sk-p mut">No checks available for this stock yet.</p>') + '</section>';
  }
  function barRow(label, v, mx, fmt) {
    if (v === null) return '<div class="mr"><span class="ml">' + label + '</span><span class="mb"><i class="mz"></i></span><span class="mv num mut">' + DASH + '</span></div>';
    var w = Math.min(50, Math.abs(v) / mx * 50), t = tone(v);
    return '<div class="mr"><span class="ml">' + label + '</span><span class="mb"><i class="mz"></i><i class="mf ' + t + '" style="left:' + (v >= 0 ? 50 : 50 - w).toFixed(1) + '%;width:' + Math.max(0.8, w).toFixed(1) + '%"></i></span><span class="mv num ' + t + '">' + arrow(v) + fmt(Math.abs(v)) + '</span></div>';
  }
  function momentumCard(d) {
    var r = O(d.ret), vs = O(d.vsNifty), bars = d.bars;
    var R = [['d5', '1 week', 6], ['d21', '1 month', 22], ['d63', '3 months', 64], ['d126', '6 months', 127], ['d250', '1 year', 251]];
    var vals = R.map(function (x) { return pv(r[x[0]], x[2], bars); });
    var mx = Math.max.apply(null, [5].concat(vals.filter(function (x) { return x !== null; }).map(Math.abs)));
    var V = [['d21', '1 month', 22], ['d63', '3 months', 64], ['d126', '6 months', 127]];
    var vv = V.map(function (x) { return pv(vs[x[0]], x[2], bars); });
    var mx2 = Math.max.apply(null, [3].concat(vv.filter(function (x) { return x !== null; }).map(Math.abs)));
    var pts = function (a) { return a.toFixed(1) + ' pts'; };
    var NL = isObj(d.listing), r1 = [], r2 = [];
    R.forEach(function (x, i) { if (!(NL && vals[i] === null)) r1.push(barRow(x[1], vals[i], mx, function (a) { return pc(a, false, true); })); });
    V.forEach(function (x, i) { if (!(NL && vv[i] === null)) r2.push(barRow(x[1], vv[i], mx2, pts)); });
    return '<section class="card sk-card" id="sk-mom"><h3 class="skh">Momentum</h3>' + (r1.length ? '<div class="mh">Price change over</div>' + r1.join('') : '<p class="sk-p mut">Not enough history yet for a return over a full week or more.</p>') +
      (r2.length ? '<div class="mh m2">Compared with the Nifty <span>stock return minus Nifty return</span></div>' + r2.join('') : '') + '</section>';
  }
  function tile(k, v, s, cls) { return '<div class="stt"><div class="k">' + k + '</div><div class="v num ' + (cls || '') + '">' + v + '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div>'; }
  function statsCard(d) {
    var b = d.bars, ltp = N(d.ltp);
    var rsi14 = pv(d.rsi14, 15, b), rsi2 = pv(d.rsi2, 3, b), atr = N(d.atr), atrp = N(d.atrPct);
    var vr = N(d.volRatio), hiD = N(d.high52), loD = N(d.low52), fh = N(d.fromHighPct), fl = N(d.fromLowPct);
    var h20 = N(d.high20), l20 = N(d.low20);
    var rel = function (lvl) { if (!(lvl > 0) || !(ltp > 0)) return ''; var x = (ltp / lvl - 1) * 100; return Math.abs(x) < 0.05 ? 'price is at this level' : 'price is ' + pc(Math.abs(x), false, true) + (x < 0 ? ' below' : ' above'); };
    var rng = N(d.dayLow) > 0 && N(d.dayHigh) > 0 ? emaNum(d.dayLow) + ' – ' + emaNum(d.dayHigh) : DASH;
    var tiles = [
      tile('RSI 14 (momentum, 0–100)', rsi14 === null ? DASH : String(Math.round(rsi14)), rsi14 === null ? '' : rsi14 >= 70 ? 'high, above 70' : rsi14 <= 30 ? 'low, below 30' : 'neutral zone'),
      tile('RSI 2 (very short-term)', rsi2 === null ? DASH : String(Math.round(rsi2)), rsi2 === null ? '' : rsi2 <= 10 ? 'very short-term low' : rsi2 >= 90 ? 'very short-term high' : 'mid-range'),
      tile('Typical daily move (ATR)', atr > 0 ? px(atr) : DASH, atrp > 0 ? pc(atrp, false, true) + ' of price' : ''),
      tile('Volume vs 20-day avg', vr > 0 ? vr.toFixed(2) + '×' : DASH, vr > 0 ? volTxt(d.volume) + ' vs ' + volTxt(d.avgVol20) : '', vr >= 1.5 ? 'up' : ''),
      tile('Turnover', croreTxt(d.turnoverCr), d.liquid === false ? 'thin trading' : 'traded value today'),
      tile('Today’s range (₹)', rng, N(d.open) > 0 ? 'opened at ' + px(d.open) : ''),
      tile('52-week high', hiD > 0 ? px(hiD) : DASH, fh !== null && hiD > 0 ? (Math.abs(fh) < 0.05 ? 'at the high' : pc(Math.abs(fh), false, true) + ' below the high') : ''),
      tile('52-week low', loD > 0 ? px(loD) : DASH, fl !== null && loD > 0 ? (Math.abs(fl) < 0.05 ? 'at the low' : pc(Math.abs(fl), false, true) + ' above the low') : ''),
      tile('20-day high', h20 > 0 ? px(h20) : DASH, rel(h20)),
      tile('20-day low', l20 > 0 ? px(l20) : DASH, rel(l20))
    ];
    if (isObj(d.listing)) tiles = tiles.filter(function (t) { return t.indexOf('class="v num ">' + DASH + '<') < 0; });
    return '<section class="card sk-card" id="sk-stats"><h3 class="skh">Key numbers</h3><div class="sg">' + tiles.join('') + '</div></section>';
  }
  function levelsCard(d) {
    var lv = O(d.levels), ltp = N(d.ltp);
    var R = [['sup', 'Support', 'Lowest price, last 20 days', lv.support], ['res', 'Resistance', 'Highest price, last 20 days', lv.resistance], ['stop', 'Trailing stop', 'Exit level that rises with the price', lv.trailStop]];
    return '<section class="card sk-card" id="sk-lv"><h3 class="skh">Key levels <span>dashed on the chart</span></h3>' + R.map(function (x) {
      var v = N(x[3]), ok = v > 0, df = ok && ltp > 0 ? (v / ltp - 1) * 100 : null;
      return '<div class="lr"><i class="ls ' + x[0] + '"></i><div class="lt"><b>' + x[1] + '</b><span>' + x[2] + '</span></div><div class="lrv"><b class="num">' + (ok ? px(v) : DASH) + '</b><span class="num ' + (df === null ? 'mut' : tone(df)) + '">' + (df === null ? '' : arrow(df) + pc(Math.abs(df), false, true)) + '</span></div></div>';
    }).join('') + '</section>';
  }
  function heldCard(d) {
    var v = O(d.verdict), vd = VERDICT[v.label], sg = N(d.strength);
    return '<section class="card sk-card" id="sk-held"><h3 class="skh">If you held it <span>same check as your portfolio</span></h3>' +
      '<div class="vh">' + (vd ? tag(vd.cls, vd.label, vd.icon) : tag('neutral', T(v.label).trim().toUpperCase().slice(0, 10) || 'NO CALL', 'info')) + '</div>' +
      (T(v.headline).trim() ? '<p class="sk-p hl">' + esc(T(v.headline).trim()) + '</p>' : '') +
      (sg !== null && sg > 0 ? '<div class="str big"><span>Trend strength</span><i><b style="width:' + Math.min(100, Math.round(sg)) + '%" class="' + (sg >= 65 ? 'g' : sg >= 40 ? 'a' : 'r') + '"></b></i><span class="num">' + Math.min(100, Math.round(sg)) + '</span></div>' : '') +
      '</section>';
  }
  function setupsCard(d) {
    var ss = A(d.setups).slice(0, 12);
    return '<section class="card sk-card" id="sk-setups"><h3 class="skh">Setups it matches</h3>' + (ss.length ? '<ul class="tks">' + ss.map(function (x) {
      var m = x.match === true;
      return '<li class="tk ' + (m ? 'ok' : 'na') + '"><span class="ti">' + ic(m ? 'check' : 'minus') + '</span><div class="tt"><b>' + tx(x.label) + ' ' + (m ? tag('hold', 'MATCH') : tag('neutral', 'NO MATCH')) + '</b>' + (T(x.text).trim() ? '<span>' + esc(T(x.text).trim()) + '</span>' : '') + '</div></li>';
    }).join('') + '</ul>' : '<p class="sk-p mut">No setups to compare against.</p>') + '</section>';
  }
  function stockBody(S, ui) {
    var st = O(ui.stock);
    if (!isObj(st.info)) {
      if (T(st.err).trim()) {
        return '<div class="empty sk-err" role="alert"><div class="ei">' + ic('warn') + '</div><h3>Could not load ' + tx(st.sym) + '</h3><p>' + esc(T(st.err).trim()) + '</p>' +
          '<div class="btns">' + btn('stock-retry', null, 'Retry', 'sm', { icon: 'refresh' }) + btn('sheet-close', null, 'Close', 'sm ghost') + '</div></div>';
      }
      return skCard('10 / 20 EMA', 4) + skCard('Moving averages', 5) + skCard('Technical checklist', 5) + skCard('Momentum', 4);
    }
    var d = st.info;
    var more = O(ui).stMore === true, NL = isObj(d.listing);
    var rc = ratingCard(ui);
    var tech = '<div id="st-chips" class="stk-chips">' + stockChartPart(ui, 'chips') + '</div>' + levelsCard(d) + checksCard(d) +
      '<div class="btns hintpad">' + btn('st-more', null, more ? 'Fewer indicators' : 'More indicators', 'sm ghost', { icon: 'layers' }) + '</div>' +
      (more ? crossCard(d) + emaTable(d) + momentumCard(d) + statsCard(d) : '');
    var rsiN = pv(d.rsi14, 15, d.bars);
    var about = listingCard(d) + '<section class="card sk-card" id="sk-sum">' + (T(d.summary).trim() ? '<p class="sk-p">' + esc(T(d.summary).trim()) + '</p>' : '<p class="sk-p mut">No summary available.</p>') + '</section>';
    return keyStats(d) +
      stSec(ui, 'tech', 'Technicals', rsiN === null ? 'EMAs, RSI, levels' : 'RSI ' + Math.round(rsiN) + ' · EMAs, levels', tech) +
      (rc ? stSec(ui, 'rate', 'Factor rating', N(O(st.rating).rating) === null || O(st.rating).rated !== true ? '' : String(Math.round(N(O(st.rating).rating))) + (N(O(st.rating).rank) ? ' · #' + grp(String(N(O(st.rating).rank))) : ''), rc) : '') +
      stSec(ui, 'setups', 'Setups, history and flow', '', heldCard(d) + setupsCard(d) + moneyCard(d)) +
      stSec(ui, 'about', NL ? 'About and listing' : 'About', '', about, NL) +
      '<p class="sk-foot">Describes the chart; not investment advice.</p>';
  }
  /* collapsible section: header button + body (always in the DOM, hidden by CSS while closed) */
  function stSec(ui, key, title, sub, inner, dflt) {
    var ov = O(O(ui).stSec), open = key in ov ? !!ov[key] : dflt === true;
    return '<section class="stsec' + (open ? ' open' : '') + '" id="stsec-' + key + '"><button type="button" class="stsh" data-c="stsec" data-id="' + key + '" aria-expanded="' + open + '"><b>' + esc(title) + '</b>' +
      (sub ? '<em>' + esc(sub) + '</em>' : '') + ic('chev') + '</button><div class="stsb">' + inner + '</div></section>';
  }
  function rangeBar(label, lo, hi, v) {
    lo = N(lo); hi = N(hi); v = N(v);
    if (!(lo > 0) || !(hi > 0) || hi < lo) return '<div class="stk-rng"><span class="stk-rk">' + label + '</span><div class="stk-rb"><span class="num">' + DASH + '</span><i class="stk-rt"></i><span class="num">' + DASH + '</span></div></div>';
    var pos = v > 0 && hi > lo ? Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100)) : null;
    return '<div class="stk-rng"><span class="stk-rk">' + label + '</span><div class="stk-rb"><span class="num">' + px(lo) + '</span><i class="stk-rt" role="img" aria-label="' + esc(label) + ': price at ' + (pos === null ? 'unknown' : Math.round(pos) + ' percent between low and high') + '">' + (pos !== null ? '<b style="left:' + pos.toFixed(1) + '%"></b>' : '') + '</i><span class="num">' + px(hi) + '</span></div></div>';
  }
  function keyStats(d) {
    var NL = isObj(d.listing);
    var cells = [['Open', px(d.open)], ['Prev close', px(d.prevClose)], ['High', px(d.dayHigh)], ['Low', px(d.dayLow)],
      ['52W high', px(d.high52)], ['52W low', px(d.low52)], ['Volume', N(d.volume) > 0 ? volTxt(d.volume) : DASH], ['Avg volume', N(d.avgVol20) > 0 ? volTxt(d.avgVol20) : DASH]];
    if (NL) cells = cells.filter(function (c) { return c[1] !== DASH; });
    return '<section class="stk-stats" id="st-stats" aria-label="Key stats">' +
      (cells.length ? '<div class="stg">' + cells.map(function (c) { return '<div class="stc"><span>' + c[0] + '</span><b class="num">' + c[1] + '</b></div>'; }).join('') + '</div>' : '') +
      rangeBar('Day range', d.dayLow, d.dayHigh, d.ltp) + (NL && !(N(d.high52) > 0) ? '' : rangeBar('52-week range', d.low52, d.high52, d.ltp)) + '</section>';
  }
  function verdictPart(S, ui) { return stockSummary(S, ui) + (O(ui).fullCards === true ? verdictCard(S, ui) : ''); }
  function stockPart(part, S, ui, data) {
    S = O(S); ui = O(ui); data = O(data);
    var sym = T(O(ui.stock).sym) || T(data.id);
    if (part === 'head') return stockHead(sym, ui);
    if (part === 'price') return stockPrice(ui);
    if (part === 'act') return stockActions(S, ui);
    if (part === 'verdict') return verdictPart(S, ui);
    if (part === 'panel') return O(ui).fullCards === true ? panelCard(S, ui) : '';
    if (part === 'chart') return stockChartPart(ui);
    if (part === 'chips') return stockChartPart(ui, 'chips');
    return stockBody(S, ui);
  }
  function stockSheet(S, ui, data) {
    var sym = T(O(ui.stock).sym) || T(data.id);
    return '<div class="scrim"></div><section class="sheet full stk" role="dialog" aria-modal="true" aria-label="' + esc((sym || 'Stock') + ' stock page') + '">' +
      '<div class="sh stkh" id="st-head">' + stockHead(sym, ui) + '</div>' +
      '<div class="sb" id="st-scroll"><div id="st-price">' + stockPrice(ui) + '</div><div id="st-verdict">' + verdictPart(S, ui) + '</div><div id="st-act">' + stockActions(S, ui) + '</div><div id="st-panel">' + (O(ui).fullCards === true ? panelCard(S, ui) : '') + '</div><div id="st-chart" class="st-chart">' + stockChartPart(ui) + '</div><div id="st-body">' + stockBody(S, ui) + '</div></div></section>';
  }

  /* =====================================================================================================
     v5 (SPEC5): analyst panel, new-listing card
     ===================================================================================================== */
  var STANCE = { FOR: { cls: 'for', icon: 'check' }, AGAINST: { cls: 'ag', icon: 'x' }, NEUTRAL: { cls: 'ne', icon: 'minus' } };
  var MGR_IC = { trend: 'setups', momentum: 'up', risk: 'shield', liquidity: 'layers', timing: 'clock', market: 'chart', newlisting: 'star' };
  function mgrs(p) {
    return A(O(p).managers).slice(0, 10).map(function (m, i) {
      var st = T(m.stance).trim().toUpperCase(), sg = N(m.strength);
      return { i: i, id: T(m.id).trim().toLowerCase(), name: T(m.name).trim() || T(m.id).trim() || 'Manager', stance: STANCE[st] ? st : 'NEUTRAL', strength: sg === null ? 0 : Math.max(0, Math.min(3, Math.round(sg))),
        evidence: T(m.evidence).trim(), text: T(m.text).trim(), answers: T(m.answers).trim().toLowerCase(), rebuttal: T(m.rebuttal).trim(), metrics: A(m.metrics).filter(function (x) { return T(x.label).trim() && T(x.value).trim(); }).slice(0, 6) };
    });
  }
  function strongest(ms, stance) {
    var b = null; ms.forEach(function (m) { if (m.stance === stance && (!b || m.strength > b.strength)) b = m; });
    return b;
  }
  function pnlOpen(ui, ms, m) {
    var ov = O(O(ui).pnl);
    if (m.i in ov) return !!ov[m.i];
    var f = strongest(ms, 'FOR'), a = strongest(ms, 'AGAINST');
    return (!!f && f.i === m.i) || (!!a && a.i === m.i);
  }
  function pips(n) { return '<span class="pips" role="img" aria-label="strength ' + n + ' of 3">' + [1, 2, 3].map(function (k) { return '<i' + (k <= n ? ' class="on"' : '') + '></i>'; }).join('') + '</span>'; }
  function pnlRow(ui, ms, m) {
    var o = pnlOpen(ui, ms, m), sc = STANCE[m.stance];
    var h = '<div class="pm ' + sc.cls + (o ? ' open' : '') + '"><button type="button" class="pmb" data-c="pnl" data-id="' + m.i + '" aria-expanded="' + o + '">' +
      '<span class="pmi">' + ic(MGR_IC[m.id] || 'info') + '</span><span class="pmn"><b class="clip">' + esc(m.name) + '</b>' + (m.evidence ? '<em>' + esc(m.evidence) + '</em>' : '') + '</span>' +
      '<span class="pms ' + sc.cls + '">' + ic(sc.icon) + m.stance + '</span>' + pips(m.strength) + ic('chev') + '</button>';
    if (o) {
      var to = ms.filter(function (x) { return x.id && x.id === m.answers; })[0];
      h += '<div class="pmx">' + (m.text ? '<p>' + esc(m.text) + '</p>' : '') +
        (m.metrics.length ? '<div class="pmm">' + m.metrics.map(function (x) { return '<span><i>' + esc(T(x.label).trim()) + '</i><b class="num">' + esc(T(x.value).trim()) + '</b></span>'; }).join('') + '</div>' : '') +
        (m.rebuttal ? '<p class="pmr"><b>Replies to ' + esc(to ? to.name : (m.answers || 'another manager')) + ':</b> ' + esc(m.rebuttal) + '</p>' : '') + '</div>';
    }
    return h + '</div>';
  }
  function voteBar(ms) {
    return '<div class="vbar" aria-hidden="true">' + ms.map(function (m) { return '<i class="' + STANCE[m.stance].cls + '" style="height:' + (5 + m.strength * 9) + 'px"></i>'; }).join('') + '</div>';
  }
  function chairBlock(S, d, ui) {
    var ch = O(O(d.panel).chair), lab = T(ch.label).trim().toUpperCase() || T(O(d.call).label).trim().toUpperCase(), k = CALLS[lab];
    if (!k) return '';
    var proven = ch.proven === true || (!('proven' in ch) && O(d.call).proven === true);
    var pillText = lab === 'BUY' && !proven ? 'BUY CANDIDATE' : lab === 'NA' ? 'NOT RATED' : lab;
    var pros = texts(ch.pros).slice(0, 4), cons = texts(ch.cons).slice(0, 4), up = T(ch.flipUp).trim(), dn = T(ch.flipDown).trim();
    var list = function (t, arr, cls) { return '<div class="pcc ' + cls + '"><h4>' + t + '</h4>' + (arr.length ? '<ul>' + arr.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '<p class="mut">' + DASH + '</p>') + '</div>'; };
    return '<div class="pch" id="st-chair"><div class="pchh"><span class="pk">Chair</span><span class="vpill ' + k.cls + '">' + ic(k.icon) + pillText + '</span></div>' +
      (T(ch.text).trim() ? '<p class="pct">' + esc(T(ch.text).trim()) + '</p>' : '') +
      (pros.length || cons.length ? '<div class="pcols">' + list('Pros', pros, 'pro') + list('Cons', cons, 'con') + '</div>' : '') +
      (up || dn ? '<div class="pflip"><h4>What would change the call</h4>' + (up ? '<p class="fu">' + ic('up') + '<span><b>Upgrade</b> ' + esc(up) + '</span></p>' : '') + (dn ? '<p class="fd">' + ic('down') + '<span><b>Downgrade</b> ' + esc(dn) + '</span></p>' : '') + '</div>' : '') + '</div>';
  }
  function panelCard(S, ui) {
    var st = O(O(ui).stock), d = st.info;
    if (!isObj(d) || !isObj(d.panel)) return '';
    var ms = mgrs(d.panel); if (!ms.length) return '';
    var f = ms.filter(function (m) { return m.stance === 'FOR'; }).length, a = ms.filter(function (m) { return m.stance === 'AGAINST'; }).length, n = ms.length - f - a;
    return '<section class="card apn" id="st-pnl" aria-label="Analyst panel"><h3 class="pnh">Analyst panel <span>· ' + ms.length + (ms.length === 1 ? ' manager' : ' managers') + '</span></h3>' +
      voteBar(ms) + '<p class="pnt" id="pnl-tally"><b class="for">' + f + ' for</b> · <b class="ag">' + a + ' against</b> · <b class="ne">' + n + ' neutral</b></p>' +
      '<p class="pnn">' + ic('info') + '<span>The call comes from the tested score. The panel explains it; the vote does not decide.</span></p>' +
      '<div class="pml">' + ms.map(function (m) { return pnlRow(ui, ms, m); }).join('') + '</div>' + chairBlock(S, d, ui) + '</section>';
  }

  /* listing facts for stocks with fewer than 253 bars of history */
  function listingCard(d) {
    var L = d.listing; if (!isObj(L)) return '';
    var ltp = N(L.ltp) > 0 ? N(L.ltp) : N(d.ltp), lp = N(L.listPrice), since = N(L.sinceListingPct);
    if (since === null && lp > 0 && ltp > 0) since = (ltp / lp - 1) * 100;
    var ld = N(L.listedDay), dl = N(L.daysListed), hi = N(L.highSince), lo = N(L.lowSince), dd = N(L.maxDdPct), av = N(L.avgValueCr), nr = N(L.barsToRated), bars = N(L.bars) > 0 ? N(L.bars) : N(d.bars);
    var pos = N(L.rangePos);
    if (hi > 0 && lo > 0 && hi > lo && ltp > 0) pos = (ltp - lo) / (hi - lo);
    else if (pos !== null && pos > 1) pos = pos / 100;
    if (pos !== null) pos = Math.max(0, Math.min(1, pos));
    var badge = 'NEW · ' + (dayNum(ld) ? 'listed ' + dayTxt(ld) : 'listing date not known') + (dl !== null && dl >= 0 ? ' · ' + cnt(dl) + (dl === 1 ? ' day' : ' days') : '');
    var row = function (k, v, s, cls) { return '<div class="lst"><div class="k">' + k + '</div><div class="v num ' + (cls || '') + '">' + v + '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div>'; };
    var tiles = [];
    if (hi > 0) tiles.push(row('High since listing', px(hi), dayNum(L.highDay) ? dayTxt(L.highDay, true) : ''));
    if (lo > 0) tiles.push(row('Low since listing', px(lo), dayNum(L.lowDay) ? dayTxt(L.lowDay, true) : ''));
    if (dd !== null) tiles.push(row('Worst fall from a high', dd === 0 ? '0%' : '−' + pc(Math.abs(dd), false, true), 'peak to trough', dd === 0 ? '' : 'down'));
    if (av !== null && av > 0) tiles.push(row('Average traded', croreTxt(av), 'per day'));
    return '<section class="card sk-card lcard" id="sk-listing"><div class="lbadge">' + ic('star') + '<b>' + esc(badge) + '</b></div>' +
      '<div class="lpx"><div><div class="k">Listing price</div><div class="v num">' + (lp > 0 ? px(lp) : DASH) + '</div></div><span class="la">' + ic('chev') + '</span><div><div class="k">Now</div><div class="v num">' + (ltp > 0 ? px(ltp) : DASH) + '</div></div>' +
      (since !== null ? '<div class="lret ' + tone(since) + '"><span class="num">' + arrow(since) + pc(Math.abs(since), false, true) + '</span><small>since listing</small></div>' : '') + '</div>' +
      (pos !== null ? '<div class="lrng"><div class="lrt" role="img" aria-label="Price is ' + Math.round(pos * 100) + ' percent of the way from the low to the high since listing"><i style="left:' + (pos * 100).toFixed(1) + '%"></i></div><div class="lrs"><span>Low ' + (lo > 0 ? pxBare(lo) : DASH) + '</span><span>High ' + (hi > 0 ? pxBare(hi) : DASH) + '</span></div></div>' : '') +
      (tiles.length ? '<div class="lg">' + tiles.join('') + '</div>' : '') +
      (nr !== null && nr > 0 ? '<p class="lnr">' + ic('clock') + '<span>A rating becomes possible in <b class="num">' + cnt(nr) + '</b> trading days' + (bars > 0 ? ' (' + cnt(bars) + ' of 253 so far)' : '') + '.</span></p>' : '') +
      (T(L.baseRate).trim() ? '<p class="lbr"><b>Base rate</b> ' + esc(T(L.baseRate).trim()) + '</p>' : '') + '</section>';
  }

  /* ---------- search sheet ---------- */
  function lookupSym(q) { var x = T(q).replace(/\s+/g, '').toUpperCase(); return /^[A-Z0-9&\-]{1,20}$/.test(x) ? x : ''; }
  function srRow(x, icon, now) {
    var sym = T(x.sym).trim(); if (!sym) return '';
    var nm = T(x.name).trim(), ld = dayNum(x.listedDay), isNew = x.isNew === true && !!ld;
    var yr = N(now) !== null && ts(now) !== null ? ist(ts(now)).getUTCFullYear() : new Date().getFullYear();
    return '<button type="button" class="srr" data-c="stock" data-id="' + esc(sym) + '" data-name="' + esc(nm) + '">' + (icon ? '<span class="sri">' + ic(icon) + '</span>' : '') +
      '<span class="ssym"><b class="clip">' + esc(sym) + (T(x.board).trim().toUpperCase() === 'SME' ? ' <i class="sme">SME</i>' : '') + '</b><span class="clip">' + (nm && nm !== sym ? esc(nm) : '&nbsp;') + '</span></span>' +
      (isNew ? '<span class="nchip"><b>NEW</b><small>listed ' + dayTxt(x.listedDay, ld.y === yr) + '</small></span>' : '') +
      (x.tracked === true ? '<span class="trk" title="Scanned every 15 minutes">tracked</span>' : '') + ic('chev') + '</button>';
  }
  /* freshness line + quick filters, shown above every search state */
  function listMetaLine(ui) {
    var L = ui.listMeta; if (!isObj(L)) return '';
    var n = N(L.count), up = ts(L.updatedAt), now = ts(ui.now) !== null ? ts(ui.now) : Date.now(), stale = L.stale === true, pendR = pend(ui, 'refreshSymbols');
    var cntTxt = n !== null && n > 0 ? ' · ' + grp(String(Math.round(n))) + ' stocks' : '';
    var when;
    if (up !== null) {
      var dd = dayNo(now) - dayNo(up);
      when = 'updated ' + (dd <= 0 ? 'today' : dd === 1 ? 'yesterday' : dm(up, now)) + ' ' + hm(up);
    } else when = T(L.source) === 'bundled' ? 'is the copy bundled with the app' : 'update time unknown';
    return '<div class="slist' + (stale ? ' stale' : '') + '" id="sr-list">' + ic(stale ? 'warn' : 'check') + '<span>Stock list ' + esc(when) + cntTxt + (stale ? '. It may miss new listings.' : '') + '</span>' +
      (stale ? '<button type="button" class="btn sm" data-c="refresh-symbols"' + (pendR ? ' disabled' : '') + '>' + (pendR ? '<span class="spin"></span>Refreshing' : ic('refresh') + 'Refresh') + '</button>' : '') + '</div>';
  }
  function sFilters(ui) {
    var f = T(O(ui.search).filter) || 'all', nc = N(O(ui.listMeta).newCount);
    var L = [['all', 'All'], ['new', 'New listings' + (nc !== null && nc > 0 ? ' (' + Math.round(nc) + ')' : '')], ['watch', 'Watchlist'], ['held', 'Held']];
    return '<div class="sfs" role="group" aria-label="Quick filters">' + L.map(function (x) {
      return '<button type="button" class="sfc' + (f === x[0] ? ' on' : '') + '" data-c="sfilter" data-id="' + x[0] + '" aria-pressed="' + (f === x[0]) + '">' + esc(x[1]) + '</button>';
    }).join('') + '</div>';
  }
  function filterBody(S, ui, f) {
    var ss = O(ui.search), q = T(ss.q).trim().toLowerCase(), rows, empty;
    if (f === 'new') {
      if (!Array.isArray(ss.newList)) {
        if (T(ss.newErr).trim()) return '<div class="sempty">' + ic('warn') + '<b>New listings are not available</b><span>' + esc(T(ss.newErr).trim()) + '</span></div>';
        return '<div class="srl2">' + skel('srow0') + skel('srow0') + '</div>';
      }
      rows = A(ss.newList).filter(function (x) { return T(x.sym).trim(); }).map(function (x, i) { return { x: Object.assign({}, x, { isNew: true }), i: i }; });
      rows.sort(function (a, b) { return (N(b.x.listedDay) || 0) - (N(a.x.listedDay) || 0) || a.i - b.i; });
      rows = rows.map(function (r) { return r.x; });
      empty = 'No stocks listed in the last year are in the stock list yet.';
    } else if (f === 'watch') { rows = A(S.myWatch); empty = 'Your watchlist is empty. Open any stock and tap Add to watchlist.'; }
    else { rows = A(S.holdings); empty = 'You have no holdings added yet.'; }
    if (q) rows = rows.filter(function (x) { return (T(x.sym) + ' ' + T(x.name)).toLowerCase().indexOf(q) >= 0; });
    rows = rows.filter(function (x) { return T(x.sym).trim(); });
    if (!rows.length) return '<div class="sempty">' + ic('search') + '<b>' + (q ? 'No match in this list' : 'Nothing here') + '</b><span>' + esc(q ? 'Clear the filter to search all NSE stocks.' : empty) + '</span></div>';
    return '<div class="srl2">' + rows.slice(0, 100).map(function (x) { return srRow(x, null, ui.now); }).join('') + '</div>';
  }
  function searchBody(S, ui) {
    S = O(S); ui = O(ui);
    var f = T(O(ui.search).filter) || 'all';
    return listMetaLine(ui) + sFilters(ui) + (f === 'new' || f === 'watch' || f === 'held' ? filterBody(S, ui, f) : searchAll(S, ui));
  }
  function searchAll(S, ui) {
    var ss = O(ui.search), q = T(ss.q).trim();
    if (!q) {
      var rec = A(ui.recent).filter(function (x) { return T(x.sym).trim(); }).slice(0, 8);
      var hs = A(S.holdings).filter(function (x) { return T(x.sym).trim(); }).slice(0, 14), ws = A(S.myWatch).filter(function (x) { return T(x.sym).trim(); }).slice(0, 14);
      var chip = function (x) { return '<button type="button" class="qchip" data-c="stock" data-id="' + esc(T(x.sym).trim()) + '" data-name="' + esc(T(x.name).trim()) + '">' + esc(T(x.sym).trim()) + '</button>'; };
      var h = '';
      if (rec.length) h += '<div class="shd"><h3>Recent</h3><button type="button" class="linkbtn" data-c="recent-clear">Clear</button></div><div class="srl2">' + rec.map(function (x) { return srRow(x, 'clock'); }).join('') + '</div>';
      if (hs.length) h += '<div class="shd"><h3>Your holdings</h3></div><div class="qchips">' + hs.map(chip).join('') + '</div>';
      if (ws.length) h += '<div class="shd"><h3>Your watchlist</h3></div><div class="qchips">' + ws.map(chip).join('') + '</div>';
      if (!h) h = '<div class="sempty">' + ic('search') + '<b>Look up any NSE stock</b><span>Type a symbol or part of a company name, for example “tata mot” or “RELIANCE”.</span></div>';
      else h += '<p class="shint">Type a symbol or part of a company name to search all NSE stocks.</p>';
      return h;
    }
    if (q.length < 2) return '<p class="shint">Type at least 2 letters of a symbol or company name.</p>';
    var res = Array.isArray(ss.results) ? A(ss.results).filter(function (x) { return T(x.sym).trim(); }) : null;
    var look = lookupSym(q);
    var lookBtn = look ? '<div class="btns">' + btn('lookup', look, 'Look up ' + look + ' anyway', 'sm', { icon: 'search' }) + '</div>' : '';
    if (res === null) {
      if (T(ss.err).trim()) return '<div class="sempty">' + ic('warn') + '<b>Search is not available right now</b><span>' + esc(T(ss.err).trim()) + '</span>' + lookBtn + '</div>';
      return '<div class="srl2">' + skel('srow0') + skel('srow0') + skel('srow0') + '</div>';
    }
    if (!res.length) {
      if (ss.loading === true) return '<div class="srl2 stale"><div class="shint">Searching…</div></div>';
      return '<div class="sempty">' + ic('search') + '<b>No NSE stock matches “' + esc(q.slice(0, 40)) + '”</b><span>' +
        (look ? 'Check the spelling, or look it up by this symbol anyway.' : 'Check the spelling, or try the stock’s symbol.') + '</span>' + lookBtn + '</div>';
    }
    return '<div class="srl2' + (ss.loading === true && T(ss.shown) !== q ? ' stale' : '') + '">' + res.slice(0, 25).map(function (x) { return srRow(x, null, ui.now); }).join('') + '</div>';
  }
  function searchSheet(S, ui) {
    var ss = O(ui.search), q = T(ss.q);
    return '<div class="scrim"></div><section class="sheet full srchs" role="dialog" aria-modal="true" aria-label="Search stocks">' +
      '<form class="srch" id="sheetform" role="search" novalidate autocomplete="off"><label class="sinp">' + ic('search') +
      '<input name="q" type="text" inputmode="search" enterkeyhint="search" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="40" placeholder="Search symbol or company" aria-label="Search NSE stocks" value="' + esc(q) + '">' +
      '<button type="button" class="sclr" data-c="search-clear" aria-label="Clear search"' + (q ? '' : ' hidden') + '>' + ic('x') + '</button></label>' +
      '<button type="button" class="sx" data-c="sheet-close">Close</button></form>' +
      '<div class="sb" id="sr-body">' + searchBody(S, ui) + '</div></section>';
  }

  /* =====================================================================================================
     v4 (SPEC4): live track record of the score's calls
     ===================================================================================================== */
  var TRK_N = 150;
  function bandLine(b) {
    var t = T(b).trim().replace(/(\d)\s*[-–—]\s*(\d)/g, '$1–$2');
    return t ? '<div class="vk vk2">Score band <span class="nw">' + esc(t) + '</span></div>' : '';
  }
  function shortPt(l) {
    return T(l).trim().replace(/-month/g, '-mo').replace(/-week/g, '-wk').replace(/risk-adjusted/g, 'risk-adj.').replace(/^(Near|Above) its /, '$1 ');
  }
  function dayNum(v) {
    var n = N(v); if (n === null) return null;
    var y = Math.floor(n / 10000), m = Math.floor(n / 100) % 100, d = n % 100;
    return (y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) ? { y: y, m: m, d: d } : null;
  }
  function dayTxt(v, noYear) { var o = dayNum(v); return o ? o.d + ' ' + MON[o.m - 1] + (noYear ? '' : ' ' + o.y) : DASH; }
  function trk(S) { var t = O(O(S).track); return Object.keys(t).length ? t : null; }
  function gC(g) { var n = N(O(g).closed); return n !== null && n > 0 ? n : 0; }
  function trackSummary(S) {
    var t = trk(S); if (!t) return '';
    var L = O(t.live), p1 = O(L.P1), b = O(p1.buy), c = O(p1.control), n = gC(b);
    if (L.upgraded === true) return 'Upgraded: BUY beat random stocks in live trading';
    if (!n) return dayNum(t.startedDay) ? 'Live record since ' + dayTxt(t.startedDay) + ': no closed trades yet' : 'No live trades recorded yet';
    return 'Live since ' + dayTxt(t.startedDay, true) + ': ' + cnt(n) + ' closed, BUY avg ' + pc(b.avgPct, true) + ' vs random ' + pc(c.avgPct, true);
  }
  function trackLine(S) {
    var t = trk(S); if (!t) return '';
    var L = O(t.live), b = O(O(L.P1).buy), c = O(O(L.P1).control), n = gC(b), since = dayNum(t.startedDay) ? ' since ' + dayTxt(t.startedDay) : '';
    return '<div class="vtrk">' + ic('flask') + '<span class="t">Live record' + since + ': ' + (n ? cnt(n) + ' closed, BUY avg <b class="num ' + tone(b.avgPct) + '">' + pc(b.avgPct, true) + '</b> vs random <b class="num ' + tone(c.avgPct) + '">' + pc(c.avgPct, true) + '</b>' : 'no closed trades yet') +
      '. <button type="button" class="linkbtn inl" data-c="track">See the live record</button></span></div>';
  }
  function trackRow(S) {
    var sum = trackSummary(S);
    return '<button type="button" class="card trkrow" data-c="track" aria-label="Open the track record">' + ic('flask') + '<span class="tx"><b>Track record of the buy calls</b><span>' + (sum ? esc(sum) : 'Live results of the score, checked after each close') + '</span></span>' + ic('chev') + '</button>';
  }
  function trkCell(v, fn) { return '<span class="num ' + (fn || '') + '">' + v + '</span>'; }
  function statTable(a, b, la, lb, brief) {
    a = O(a); b = O(b);
    var ca = gC(a), cb = gC(b);
    var row = function (k, fa, fb, tn) {
      return '<div class="tr"><span class="k">' + k + '</span>' + trkCell(ca ? fa : DASH, ca && tn ? tone(a[tn]) : '') + trkCell(cb ? fb : DASH, cb && tn ? tone(b[tn]) : '') + '</div>';
    };
    var sess = function (g) { var n = N(g.avgSessions); return n !== null && n > 0 ? n.toFixed(1) : DASH; };
    var head = '<div class="trkt"><div class="tr th"><span class="k"></span><span>' + esc(la) + '</span><span>' + esc(lb) + '</span></div>';
    var core = '<div class="tr"><span class="k">Closed / open</span>' + trkCell(cnt(ca) + ' / ' + cnt(N(a.open) > 0 ? N(a.open) : 0)) + trkCell(cnt(cb) + ' / ' + cnt(N(b.open) > 0 ? N(b.open) : 0)) + '</div>' +
      row('Win rate', pc(a.winPct), pc(b.winPct)) + row('Average', pc(a.avgPct, true), pc(b.avgPct, true), 'avgPct');
    if (brief) return head + core + '</div>';
    return head + core + row('Median', pc(a.medianPct, true), pc(b.medianPct, true), 'medianPct') +
      row('Worst 5%', pc(a.worstPct, true), pc(b.worstPct, true), 'worstPct') + '<div class="tr"><span class="k">Avg sessions</span>' + trkCell(ca ? sess(a) : DASH) + trkCell(cb ? sess(b) : DASH) + '</div></div>';
  }
  function edgeBox(e, tt) {
    var n = N(e), t = N(tt);
    if (n === null) return '';
    return '<div class="trkedge"><span>BUY minus CONTROL, per trade</span><b class="num ' + tone(n) + '">' + pc(n, true) + '</b><span class="tt">t = <b class="num">' + (t === null ? DASH : t.toFixed(1)) + '</b></span></div>';
  }
  function trkBar(label, n) {
    var c = Math.max(0, n || 0), w = Math.min(100, c / TRK_N * 100);
    return '<div class="prog trkbar' + (c >= TRK_N ? ' done' : '') + '"><div class="pl"><span>' + esc(label) + '</span><span class="num">' + cnt(c) + ' / ' + TRK_N + '</span></div><div class="pb"><i style="width:' + (c > 0 ? Math.max(2, w) : 0).toFixed(0) + '%"></i></div></div>';
  }
  function recentPick(x) {
    var sym = T(x.sym).trim(); if (!sym) return '';
    var g = T(x.group).trim().toUpperCase(), st = T(x.status).trim().toUpperCase(), ret = N(x.retPct), ss = N(x.sessions);
    var r = st === 'CLOSED' ? (ret === null ? DASH : pc(ret, true)) : st === 'SKIPPED' ? 'skipped' : 'open' + (ss !== null && ss >= 0 ? ' · d' + Math.round(ss) : '');
    var gc = g === 'BUY' ? 'buy' : g === 'AVOID' ? 'sell' : 'neutral';
    return '<button type="button" class="wl trkp" data-c="stock" data-id="' + esc(sym) + '" data-name=""><b>' + esc(sym) + '</b><span class="tag plain ' + gc + '">' + esc(g || '—') + '</span><span class="pd">' + dayTxt(x.day, true) + ' · ' + esc({ P1: 'Old rules', P2: 'Current rules' }[T(x.plan).trim()] || T(x.plan).trim() || DASH) + '</span><span class="num ' + (st === 'CLOSED' ? tone(ret) : 'mut') + '">' + r + '</span></button>';
  }
  function trackSheet(S, ui) {
    S = O(S); ui = O(ui);
    var t = trk(S), busy = isBusy(S) || pend(ui, 'replayTrack') || (t && t.busyReplay === true);
    var foot = btn('sheet-close', null, 'Close', '');
    var h = '<p class="lead">Live results of the buy calls. After each close the app records every BUY and as many random uptrend stocks (CONTROL), and follows them for up to 60 sessions. All after charges.</p>';
    var L = O(t && t.live), R = O(t && t.replay), anyLive = t && (gC(O(L.P1).buy) || gC(O(L.P1).control) || gC(O(L.P2).buy) || gC(O(L.P2).control) || gC(L.avoid) || A(t.recent).length);
    if (!t) {
      h += '<div class="empty"><div class="ei">' + ic('flask') + '</div><h3>No record yet</h3><p>The record starts after the first full scan following a market close. Nothing is recorded or shown until then.</p></div>';
    } else {
      h += '<h3>Live record' + (dayNum(t.startedDay) ? ' <small>since ' + dayTxt(t.startedDay) + '</small>' : '') + '</h3>';
      if (L.upgraded === true) h += '<div class="vevid ok">' + ic('check') + '<div><b>Upgraded to BUY</b><span>BUY beat the random control in live trading, so the label no longer says candidate.</span></div></div>';
      if (!anyLive) h += '<div class="hint hintpad">' + ic('info') + '<span class="t">No picks have closed yet. A pick closes at its exit or after 60 sessions, so the first results take a few weeks.</span></div>';
      h += '<div class="trkh">Current rules <small>stop 5× the typical daily move (ATR), otherwise hold 60 trading days</small></div>' + statTable(O(L.P2).buy, O(L.P2).control, 'BUY', 'CONTROL', true) +
        (gC(O(L.P2).buy) && gC(O(L.P2).control) ? edgeBox(L.edgePct, L.edgeT) : '');
      h += '<details class="disc"><summary>Details</summary>' +
        '<div class="trkh">Current rules, full table</div>' + statTable(O(L.P2).buy, O(L.P2).control, 'BUY', 'CONTROL') +
        '<div class="trkh">Old rules <small>stop 3× the typical daily move (ATR), exit on a close below the 50-day average</small></div>' + statTable(O(L.P1).buy, O(L.P1).control, 'BUY', 'CONTROL') +
        '<h3>Progress to the upgrade</h3>' + trkBar('BUY, closed trades (current rules)', gC(O(L.P2).buy)) + trkBar('CONTROL, closed trades (current rules)', gC(O(L.P2).control)) +
        (T(L.needText).trim() ? '<p class="trkneed">' + esc(T(L.needText).trim()) + '</p>' : '') +
        '<h3>AVOID calls <small>should do worse than random</small></h3>' + statTable(L.avoid, L.avoidCtrl, 'AVOID', 'CONTROL') + '</details>';
      var rec = A(t.recent).filter(function (x) { return T(x.sym).trim(); }).slice(0, 20);
      h += '<h3>Recent picks</h3>' + (rec.length ? '<div class="card mv trkl">' + rec.map(recentPick).join('') + '</div>' : '<div class="hint hintpad">' + ic('info') + '<span class="t">No picks recorded yet.</span></div>');
      var hasR = gC(O(R.P1).buy) || gC(O(R.P1).control) || gC(O(R.P2).buy);
      h += '<h3>Replay <small>' + (dayNum(R.fromDay) && dayNum(R.toDay) ? dayTxt(R.fromDay, true) + ' to ' + dayTxt(R.toDay) : 'past 12–18 months') + '</small></h3>' +
        '<div class="hint hintpad">' + ic('warn') + '<span class="t">The replay covers the same period used to design the score, so it does not count toward the upgrade. Only the live record does.</span></div>';
      if (hasR) h += '<div class="trkh">Old rules</div>' + statTable(O(R.P1).buy, O(R.P1).control, 'BUY', 'CONTROL') +
        '<div class="trkh">Current rules</div>' + statTable(O(R.P2).buy, O(R.P2).control, 'BUY', 'CONTROL') + (gC(O(R.P2).buy) && gC(O(R.P2).control) ? edgeBox(R.edgePct, R.edgeT) : '') +
        '<div class="trkh">AVOID</div>' + statTable(R.avoid, R.avoidCtrl, 'AVOID', 'CONTROL');
      else h += '<div class="hint hintpad">' + ic('info') + '<span class="t">' + (t.replayDone === true ? 'The replay found no completed picks.' : 'The replay has not run yet.') + '</span></div>';
      if (busy && isBusy(S)) h += '<div class="card"><div class="cb" style="padding-top:2px">' + progress(S.busy) + '</div></div>';
      h += '<div class="btns">' + btn('replay', null, busy ? 'Replaying' : 'Replay', 'grow', { busy: busy, icon: 'refresh' }) +
        btn('resettrack', null, 'Reset live record', 'grow ghost dan', { disabled: busy, icon: 'reset' }) + '</div>';
    }
    return shell('Track record', h, foot);
  }

  function sheet(kind, S, ui, data) {
    S = O(S); ui = O(ui); data = O(data);
    var id = T(data.id);
    if (kind === 'chart') return chartSheet(id, O(ui.chart));
    if (kind === 'stock') return stockSheet(S, ui, data);
    if (kind === 'chartfull') return cfSheet(S, ui, data);
    if (kind === 'target') return targetSheet(S, ui, data);
    if (kind === 'search') return searchSheet(S, ui);
    if (kind === 'track') return trackSheet(S, ui);
    if (kind === 'sector') return sectorSheet(S, ui, data);
    if (kind === 'fund') return fundSheet(S, ui, data);
    if (kind === 'index') return indexSheet(S, ui);
    if (kind === 'opt') return optSheet(S, ui);
    if (kind === 'fno') return fnoSheet(S, ui);
    if (kind === 'resettrack') return shell('Reset the live record?', '<p class="lead">All picks recorded on this phone since the live record began will be deleted and the count starts again from zero. The replay is kept. Trades, holdings and strategies are not affected.</p>',
        btn('sheet-close', null, 'Keep it', 'ghost') + btn('submit', null, 'Reset record', 'dan'));
    if (kind === 'take') {
      var g = A(S.signals).filter(function (x) { return T(x.id) === id; })[0];
      if (!g) return shell('Buy idea', '<p class="lead">This buy idea is no longer available.</p>', btn('sheet-close', null, 'Close', ''));
      return shell('Bought ' + (T(g.sym).trim() || 'this stock'),
        '<p class="lead">Enter what you actually paid. SwingEdge will then follow this trade and tell you when to book or exit. Idea: buy <b>' + px(g.entry) + ' – ' + pxBare(g.entryMax) + '</b>, stop-loss <b>' + px(g.sl) + '</b>.</p>' +
        '<div class="two">' + field('price', 'Buy price', inputNum(g.entry), { pre: '₹' }) + field('qty', 'Quantity', inputNum(g.qty), { mode: 'numeric', post: 'shares', enter: 'done', max: 9 }) + '</div>' +
        '<div class="calc" id="calc">' + takeCalc(g, g.entry, g.qty) + '</div><div class="formerr" id="formerr" hidden></div>',
        btn('sheet-close', null, 'Cancel', 'ghost') + btn('submit', null, 'Save trade', 'pri', { icon: 'check' }));
    }
    if (kind === 'close') {
      var t = A(S.trades).filter(function (x) { return T(x.id) === id; })[0];
      if (!t) return shell('Close trade', '<p class="lead">This trade is no longer open.</p>', btn('sheet-close', null, 'Close', ''));
      return shell('Close ' + (T(t.sym).trim() || 'trade'),
        '<p class="lead">Enter the price you sold at. The trade moves to your scorecard and follow-ups stop.</p>' +
        field('price', 'Exit price', inputNum(t.ltp), { pre: '₹', hint: 'last price ' + pxBare(t.ltp), enter: 'done' }) +
        '<div class="calc" id="calc">' + closeCalc(t, t.ltp) + '</div><div class="formerr" id="formerr" hidden></div>',
        btn('sheet-close', null, 'Cancel', 'ghost') + btn('submit', null, 'Close trade', 'dan'));
    }
    if (kind === 'add') {
      return shell('Add holding',
        field('sym', 'NSE symbol', T(data.sym).trim().toUpperCase().slice(0, 24), { mode: 'text', caps: true, ph: 'e.g. RELIANCE', max: 24 }) +
        '<div class="two">' + field('qty', 'Quantity', '', { mode: 'decimal', post: 'shares', max: 10 }) + field('avg', 'Average buy price', '', { pre: '₹', enter: 'done' }) + '</div>' +
        '<div class="formerr" id="formerr" hidden></div>',
        btn('sheet-close', null, 'Cancel', 'ghost') + btn('submit', null, 'Add holding', 'pri', { icon: 'plus' }));
    }
    if (kind === 'paste') {
      return shell('Paste holdings',
        '<p class="lead">Paste rows from your broker or a spreadsheet: symbol, quantity, average price. A header row is fine.</p>' +
        '<label class="fld" data-f="text"><textarea class="ta" name="text" spellcheck="false" autocapitalize="characters" placeholder="RELIANCE, 20, 2456.00&#10;ITC, 150, 301.50&#10;SBIN  60  742"></textarea><span class="err"></span></label>' +
        '<div class="formerr" id="formerr" hidden></div>',
        btn('sheet-close', null, 'Cancel', 'ghost') + btn('submit', null, 'Import rows', 'pri'));
    }
    if (kind === 'remove' || kind === 'sold') {
      var sold = kind === 'sold';
      return shell((sold ? 'Sold ' : 'Remove ') + (id || 'holding') + '?',
        '<p class="lead">' + (sold ? 'This removes <b>' + esc(id) + '</b> from your portfolio list so it is no longer checked.'
          : '<b>' + esc(id) + '</b> will be removed from your portfolio list. This does not sell anything; it only stops the checks.') + '</p>',
        btn('sheet-close', null, 'Keep it', 'ghost') + btn('submit', null, sold ? 'Yes, remove it' : 'Remove', 'dan'));
    }
    if (kind === 'clearfeed') {
      return shell('Clear all alerts?', '<p class="lead">The alert history on this screen will be emptied. Trades, holdings and strategies are not affected.</p>',
        btn('sheet-close', null, 'Keep them', 'ghost') + btn('submit', null, 'Clear alerts', 'dan'));
    }
    if (kind === 'broker') return brokerSheet(ui);
    if (kind === 'settings') {
      var s = O(S.settings);
      function sv(v) { var n = N(v); return n === null ? '' : String(n); }
      return shell('Settings',
        '<h3>Account and broker</h3><div class="box flat">' + brokerRow(ui) + priceRow(ui) + '</div>' +
        '<h3>Alerts</h3><div class="box flat">' +
        toggle('notifyBuy', s.notifyBuy !== false, 'Buy ideas', 'When a live strategy finds a setup') +
        toggle('notifySell', s.notifySell !== false, 'Sell and exit calls', 'Stop-loss, targets, time exits, portfolio sells') +
        toggle('notifyBrief', s.notifyBrief !== false, 'Morning brief', 'One summary before the market opens') + '</div>' +
        '<h3>Phone setup</h3><div class="box flat" id="devlist">' + deviceList(ui.device) + '</div>' +
        '<h3>Money and risk</h3>' +
        field('capital', 'Trading capital', sv(s.capital), { pre: '₹', mode: 'numeric', max: 12 }) +
        '<div class="two">' + field('riskPct', 'Risk per trade', sv(s.riskPct), { post: '%', max: 5 }) + field('maxOpenTrades', 'Max open trades', sv(s.maxOpenTrades), { mode: 'numeric', max: 2 }) + '</div>' +
        field('costPct', 'Charges, round trip', sv(s.costPct), { post: '% of turnover', max: 5, enter: 'done', help: 'Brokerage, STT, stamp duty and other costs for one buy plus one sell. All results are shown after this.' }) +
        '<div class="calc" id="calc">' + settingsCalc(s.capital, s.riskPct) + '</div>' +
        '<h3>App and updates</h3><div class="box flat" id="updbox">' + updRow(ui) + '</div>' +
        '<div class="formerr" id="formerr" hidden></div>' +
        '<details class="disc"><summary>How this works, and the risk</summary><ul class="risk">' +
        '<li>Signals come from fixed rules that were tested on past prices. The test numbers are shown with every buy idea.</li>' +
        '<li>Results vary. A rule that worked before can stop working, and losing trades are a normal part of this.</li>' +
        '<li>A stop-loss limits a loss but does not remove it. Prices can gap past the stop.</li>' +
        '<li>Only use money you can afford to have at risk. You place every order yourself with your broker.</li>' +
        '<li>This app is a personal tool. It is not SEBI-registered investment advice.</li></ul></details>',
        btn('sheet-close', null, 'Cancel', 'ghost') + btn('submit', null, 'Save settings', 'pri'));
    }
    return shell('SwingEdge', '<p class="lead">Nothing to show.</p>', btn('sheet-close', null, 'Close', ''));
  }
  function brokerRow(ui) {
    var b = O(ui.broker);
    var au = O(b.auto), aon = au.on === true;
    var autoLine = aon ? 'Auto-login on' + (N(au.lastOkAt) ? ' · logged in ' + hm(au.lastOkAt) : '') : '';
    if (aon && T(au.lastError) && b.connected !== true) autoLine = 'Auto-login failed: ' + T(au.lastError);
    if (b.connected === true) return '<div class="brow"><div><b>m.Stock (Mirae Asset)</b><span class="mut">Connected' + (T(b.clientCode) ? ' · ' + esc(T(b.clientCode)) : '') + (N(b.lastSync) ? ' · synced ' + hm(b.lastSync) : '') + (autoLine ? ' · ' + esc(autoLine) : '') + '</span></div></div>' +
      '<div class="btns">' + btn('broker-sync', null, 'Sync holdings', 'sm', { busy: pend(ui, 'brokerSync') }) + (aon ? btn('broker-auto-off', null, 'Turn off auto-login', 'sm ghost', {}) : btn('broker-open', null, 'Set up auto-login', 'sm ghost', {})) + btn('broker-disc', null, 'Disconnect', 'sm ghost', {}) + '</div>';
    if (aon) return '<div class="brow"><div><b>m.Stock (Mirae Asset)</b><span class="mut' + (T(au.lastError) ? ' down' : '') + '">' + esc(autoLine || 'Auto-login on · logging in…') + '</span></div></div>' +
      '<div class="btns">' + btn('broker-auto-now', null, 'Log in now', 'sm', { busy: pend(ui, 'brokerAutoSave') }) + btn('broker-open', null, 'Change details', 'sm ghost', {}) + btn('broker-auto-off', null, 'Turn off', 'sm ghost', {}) + '</div>';
    return '<div class="brow"><div><b>m.Stock (Mirae Asset)</b><span class="mut">' + (T(b.message) ? esc(T(b.message)) : 'Not connected. Syncs your holdings, positions, funds and gives live prices.') + '</span></div></div>' +
      '<div class="btns">' + btn('broker-open', null, b.otpPending ? 'Enter OTP' : 'Connect', 'sm', {}) + '</div>';
  }
  /** Live-price source in use and its health (from brokerStatus.prices). Empty when nothing was fetched yet. */
  function priceRow(ui) {
    var pr = O(O(ui.broker).prices);
    if (!T(pr.text)) return '';
    return '<div class="brow"><div><b>Live prices</b><span class="mut">' + esc(T(pr.text)) + '</span></div></div>';
  }
  function brokerSheet(ui) {
    var b = O(ui.broker);
    if (b.otpPending === true) return shell('Enter the OTP', '<p class="lead">m.Stock sent an OTP to your phone by SMS.</p>' + field('otp', 'OTP', '', { mode: 'numeric', max: 8, enter: 'done' }) + '<div class="formerr" id="formerr" hidden></div>',
      btn('sheet-close', null, 'Cancel', 'ghost') + btn('submit', null, 'Connect', 'pri'));
    if (ui.brokerManual !== true) return shell('m.Stock auto-login', '<p class="lead">Log in once here; after that SwingEdge logs in to m.Stock by itself every day, using a code it makes on this phone from your TOTP setup key — the same as SwingEdge Pro. Everything is stored encrypted on this phone (Android Keystore) and sent only to m.Stock.</p>' +
      field('clientId', 'Client ID', T(b.clientCode), { mode: 'text', max: 30, ph: 'Your m.Stock login ID' }) +
      field('password', 'Password', '', { mode: 'text', max: 64, secret: true, ph: 'Your m.Stock password' }) +
      field('apiKey', 'API key', '', { mode: 'text', secret: true, max: 120, ph: 'trade.mstock.com → Trading APIs' }) +
      field('secret', 'TOTP setup key', '', { mode: 'text', secret: true, max: 300, ph: 'The key (or otpauth:// link) from your authenticator setup', enter: 'done' }) +
      '<p class="hint">Turn on TOTP for your m.Stock login first; the setup key is shown when you add m.Stock to an authenticator app.</p>' +
      '<div class="formerr" id="formerr" hidden></div><p><button type="button" class="linkbtn" data-c="broker-manual">Log in once with a code instead</button></p>',
      btn('sheet-close', null, 'Cancel', 'ghost') + btn('submit', null, 'Save and log in', 'pri'));
    return shell('Connect m.Stock', '<p class="lead">Get your API key at trade.mstock.com → Key Products → Trading APIs. With an authenticator (TOTP) set up there, the API key and the 6-digit code are all you need. Sessions end at midnight, so you log in once a day.</p>' +
      field('apiKey', 'API key', '', { mode: 'text', secret: true, ph: b.apiKeySaved ? 'Saved (leave blank to keep)' : 'Paste your API key', max: 120 }) +
      field('totp', 'Authenticator code (recommended)', '', { mode: 'numeric', max: 8, ph: '6 digits from your authenticator app', enter: 'done' }) +
      field('clientCode', 'Client code (login ID)', T(b.clientCode), { mode: 'text', max: 30, ph: 'Only needed for SMS OTP' }) +
      field('password', 'Password (only for SMS OTP)', '', { mode: 'text', max: 64, ph: 'Used once, not saved', secret: true }) +
      '<div class="formerr" id="formerr" hidden></div>', btn('sheet-close', null, 'Cancel', 'ghost') + btn('submit', null, 'Continue', 'pri'));
  }
  function settingsCalc(capital, riskPct) {
    var c = N(capital), r = N(riskPct);
    var ok = c !== null && c > 0 && r !== null && r > 0;
    return '<div><span>Trading capital</span><b>' + (c !== null && c > 0 ? rs(c) : DASH) + '</b></div><div><span>Most you can lose on one trade at its stop-loss</span><b>' + (ok ? rs(c * r / 100) : DASH) + '</b></div>';
  }

  var api = {
    N: N, T: T, O: O, A: A, esc: esc, rs: rs, px: px, pc: pc, cnt: cnt, hm: hm, dm: dm, rel: rel, ts: ts, ic: ic, volTxt: volTxt, pxBare: pxBare,
    trackSummary: trackSummary, cfReadout: cfReadout, cfTypeBtns: cfTypeBtns, croHtml: croHtml, cfRangeChips: cfRangeChips, cfToggles: cfToggles, cfHead: function (S, ui, sym) { return cfHead(O(S), O(ui), sym); }, cfMsg: function (ui) { return cfMsg(O(ui)); },
    targetCalc: targetCalc, targetOf: function (S, sym) { return targetOf(S, sym); }, myTarget: function (S, ui) { return myTarget(O(S), O(ui)); }, scoreRing: scoreRing,
    header: function (S, ui) { return header(O(S), O(ui)); },
    tabbar: function (S, ui) { return tabbar(O(S), O(ui)); },
    panelOpen: function (ui, i) { var ms = mgrs(O(O(O(ui).stock).info).panel); var m = ms[i]; return m ? pnlOpen(ui, ms, m) : false; },
    stockPart: stockPart, searchBody: searchBody, view: view, sheet: sheet, deviceList: deviceList, deviceIssues: deviceIssues,
    takeCalc: takeCalc, closeCalc: closeCalc, settingsCalc: settingsCalc, isBusy: function (S) { return isBusy(O(S)); },
    actItems: function (S) { return actItems(O(S)); },
    intradayView: function (S, ui) { return intradayView(O(S), O(ui)); }, updRow: function (ui) { return updRow(O(ui)); }, updBanner: function (ui) { return updBanner(O(ui)); },
    fnoPart: fnoPart, tickTile: tickTile, tickLabel: function (S, ui) { return tickLabel(O(S), O(ui)); }, fmtIdx: fmtIdx, tickChg: tickChg, liveTicker: function (ui, big, S) { return liveTicker(O(ui), big, O(S)); },
    liveScanView: function (S, ui) { return liveScanView(O(S), O(ui)); }
  };

  /* ===================================================================== MARKETS TERMINAL (markets dept) =====
     Top-level Markets tab: segments Overview · Sectors/Money · Breadth · Calendar · News. Every section is a part
     (<section id="mk-NAME">) so app.js patches them in place on each live tick (scroll kept). Data: the `markets`
     action (core/Terminal.kt), kept in ui.mk.res. */
  IC.markets = '<rect x="3.5" y="4" width="17" height="13" rx="2"/><path d="M7 13l3-3 2.5 2L17 8"/><path d="M9 20.5h6M12 17v3.5"/>';
  var MK_SEGS = [['overview', 'Indices'], ['money', 'Sectors'], ['breadth', 'Breadth'], ['calendar', 'Calendar'], ['news', 'News'], ['funds', 'Funds']];
  var MK_PARTS = { overview: ['status', 'india', 'global'], money: ['status', 'heat', 'secagg'],
    breadth: ['status', 'breadth', 'fii', 'movers', 'hilo'], calendar: ['status', 'holidays', 'events', 'econ'], news: ['status', 'news'], funds: ['status', 'funds'] };
  function mkSeg(ui) { var s = T(O(ui.mk).seg); return MK_PARTS[s] ? s : 'overview'; }
  function mkNum(v, d) {
    var n = N(v); if (n === null) return DASH;
    var a = Math.abs(n), f = a.toFixed(d).split('.');
    return (n < 0 ? '−' : '') + grp(f[0]) + (f[1] ? '.' + f[1] : '');
  }
  function mkDec(v, unit) { var a = Math.abs(N(v) || 0); return unit === 'yld' ? 3 : unit === 'inr' ? 3 : a >= 10000 ? 0 : a >= 100 ? 2 : a >= 10 ? 2 : 3; }
  function mkPct(v) { var n = N(v); return n === null ? DASH : (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(2) + '%'; }
  function mkChg(x) {
    var c = N(x.chg); if (c === null) return '';
    if (T(x.unit) === 'yld') return (c > 0 ? '+' : c < 0 ? '−' : '') + Math.abs(c * 100).toFixed(1) + ' bp';
    return (c > 0 ? '+' : c < 0 ? '−' : '') + mkNum(Math.abs(c), mkDec(x.last, T(x.unit)));
  }
  function mkFlash(ui, key, v) { var p = O(O(ui.mk).prev)[key], n = N(v); return typeof p === 'number' && n !== null && n !== p ? (n > p ? ' fup' : ' fdn') : ''; }
  function mkSpark(vals, dir) {
    var v = (Array.isArray(vals) ? vals : []).map(N).filter(function (x) { return x !== null; });
    if (v.length < 3) return '<span class="mk-sp"></span>';
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), r = hi - lo || 1, w = 48, h = 16;
    var pts = v.map(function (y, i) { return (i * w / (v.length - 1)).toFixed(1) + ',' + (h - 1 - (y - lo) / r * (h - 2)).toFixed(1); }).join(' ');
    return '<svg class="mk-sp ' + dir + '" viewBox="0 0 48 16" preserveAspectRatio="none" aria-hidden="true"><polyline points="' + pts + '"/></svg>';
  }
  function mkAgo(t, now) { var x = ts(t); return x === null ? '' : rel(x, now); }
  function mkEmpty(msg) { return '<p class="none">' + msg + '</p>'; }
  function mkSec(title, o, ui) { return sech(title, o || {}, ui); }

  function mkStatus(r, ui) {
    var s = O(r.src), bits = [];
    if (ts(s.india)) bits.push('<span class="mk-dot' + (r.marketOpen === true ? ' on' : '') + '"></span>India ' + (r.marketOpen === true ? 'live' : 'closed') + ' · ' + esc(hm(s.india)));
    if (ts(s.global)) bits.push('Global ' + esc(hm(s.global)));
    if (T(s.stocks) === 'tv') bits.push('Stocks ' + (N(s.delayMin) || 15) + '-min delayed' + (ts(s.stocksAt) ? ' · ' + esc(hm(s.stocksAt)) : ''));
    else if (T(s.stocks) === 'scan') bits.push('Stocks: close of ' + esc(isoDate(s.stocksAsof)));
    if (!bits.length) return r.loading === true || !isObj(r) || !Object.keys(r).length ? '<span class="mk-st"><span class="spin"></span>Loading markets…</span>' : '<span class="mk-st">No live data yet. Pull to refresh.</span>';
    return '<span class="mk-st">' + bits.join('<i>·</i>') + '</span>';
  }
  function mkTile(x, ui, key) { /* plain index row: name · value · change % */
    x = O(x); var d = tone(x.pct), nm = T(x.name);
    return '<div class="mk-r mk-i ' + d + mkFlash(ui, key + nm, x.last) + '"><span class="n">' + esc(nm) + '</span><b class="num l">' + mkNum(x.last, mkDec(x.last, T(x.unit))) + '</b><span class="num p ' + d + '">' + mkPct(x.pct) + '</span></div>';
  }
  function mkIndia(r, ui) {
    var l = A(r.india), g = O(r.gift), tiles = [];
    if (N(g.last) > 0) tiles.push(mkTile(g, ui, 'i:'));
    l.forEach(function (x) { tiles.push(mkTile(x, ui, 'i:')); });
    if (!tiles.length) return mkSec('India', {}, ui) + (r.loading === true ? '<div class="mk-tb">' + '<div class="mk-r sk"></div>'.repeat(6) + '</div>' : mkEmpty('Index prices are not available right now.'));
    return mkSec('India', { right: N(g.last) > 0 ? '<span class="sr2">GIFT Nifty ~15 min delayed</span>' : '' }, ui) + '<div class="mk-tb">' + tiles.join('') + '</div>';
  }
  function mkGlobal(r, ui) {
    var l = A(r.global);
    if (!l.length) return mkSec('Global', {}, ui) + (r.loading === true ? '<div class="mk-tb">' + '<div class="mk-r sk"></div>'.repeat(5) + '</div>' : mkEmpty('Global prices are not available right now.'));
    var h = '', grpName = '';
    l.forEach(function (x) {
      var g = T(x.grp);
      if (g !== grpName) { grpName = g; h += '<div class="mk-gh">' + esc(g) + '</div>'; }
      var d = tone(x.pct);
      h += '<div class="mk-r' + mkFlash(ui, 'g:' + T(x.sym), x.last) + '"><span class="n">' + tx(x.name) + '</span>' + mkSpark(x.spark, d) +
        '<b class="num l">' + (T(x.unit) === 'yld' ? mkNum(x.last, 3) + '%' : mkNum(x.last, mkDec(x.last, T(x.unit)))) + '</b><span class="num c ' + d + '">' + esc(mkChg(x)) + '</span><span class="num p ' + d + '">' + mkPct(x.pct) + '</span></div>';
    });
    return mkSec('Global', { info: ['mkglob', 'Futures and global markets from Yahoo Finance; prices can lag by up to 15 minutes. Change is against the previous session’s close. US 10Y is the yield, change in basis points.'] }, ui) + '<div class="mk-tb">' + h + '</div>';
  }
  function mkAdBar(b) {
    var a = N(b.adv) || 0, d = N(b.dec) || 0, u = N(b.unch) || 0, t = a + d + u;
    if (!t) return '';
    return '<div class="mk-ad" role="img" aria-label="' + a + ' up, ' + d + ' down, ' + u + ' unchanged"><i class="up" style="width:' + (a * 100 / t).toFixed(1) + '%"></i><i class="fl" style="width:' + (u * 100 / t).toFixed(1) + '%"></i><i class="down" style="width:' + (d * 100 / t).toFixed(1) + '%"></i></div>';
  }
  function mkPulse(r, ui) {
    var b = O(r.breadth);
    if (!N(b.total)) return mkSec('Breadth', {}, ui) + mkEmpty(r.loading === true ? 'Loading…' : 'Breadth needs the stock list; it is not available yet.');
    return mkSec('Breadth', { cnt: grp(String(N(b.total))) + ' NSE stocks', right: '<button type="button" class="mk-more" data-c="mk-seg" data-id="breadth">More</button>' }, ui) +
      '<div class="mk-pulse">' + mkAdBar(b) + '<div class="mk-adl"><span class="up num">' + grp(String(N(b.adv) || 0)) + ' up</span><span class="mut num">' + grp(String(N(b.unch) || 0)) + ' flat</span><span class="down num">' + grp(String(N(b.dec) || 0)) + ' down</span></div>' +
      '<div class="mk-kv"><span>Above 50 DMA<b class="num">' + (N(b.above50) === null ? DASH : Math.round(N(b.above50)) + '%') + '</b></span><span>Above 200 DMA<b class="num">' + (N(b.above200) === null ? DASH : Math.round(N(b.above200)) + '%') + '</b></span>' +
      '<span>52W highs<b class="num up">' + (N(b.hi52) || 0) + '</b></span><span>52W lows<b class="num down">' + (N(b.lo52) || 0) + '</b></span></div></div>';
  }
  function mkHeatTiles(l) {
    var max = 0; l.forEach(function (x) { max = Math.max(max, Math.abs(N(x.pct) || 0)); });
    return '<div class="mk-heat">' + l.map(function (x) {
      var p = N(x.pct) || 0, k = max > 0 ? Math.min(4, Math.max(1, Math.ceil(Math.abs(p) / max * 4))) : 1;
      return '<div class="mk-h ' + (p > 0 ? 'u' : p < 0 ? 'd' : 'z') + k + '"><span class="n">' + tx(x.name) + '</span><b class="num">' + mkPct(x.pct) + '</b>' +
        (N(x.adv) !== null && N(x.dec) !== null ? '<span class="a num">' + N(x.adv) + '↑ ' + N(x.dec) + '↓</span>' : '') + '</div>';
    }).join('') + '</div>';
  }
  function mkHeat(r, ui) {
    var l = A(r.sectors), seg = mkSeg(ui);
    if (!l.length) l = A(r.sectorAgg).slice(0, 12);
    if (!l.length) return mkSec('Sectors', {}, ui) + mkEmpty(r.loading === true ? 'Loading…' : 'Sector prices are not available right now.');
    return mkSec('Sectors', { cnt: l.length, info: ['mkheat', A(r.sectors).length ? 'NSE sectoral indices, % change today. Darker = bigger move. ↑↓ = stocks up and down in the index.' : 'From NSE stocks grouped by sector, % change weighted by size.'],
      right: seg === 'overview' ? '<button type="button" class="mk-more" data-c="mk-seg" data-id="money">Money flow</button>' : '' }, ui) + mkHeatTiles(seg === 'overview' ? l.slice(0, 9) : l);
  }
  function mkSecAgg(r, ui) {
    var l = A(r.sectorAgg);
    if (!l.length) return '';
    var max = 0; l.forEach(function (x) { max = Math.max(max, Math.abs(N(x.pct) || 0)); });
    return mkSec('All sectors, from stocks', { cnt: l.length, info: ['mkagg', 'Every NSE stock grouped by sector: % change today weighted by size, and how many stocks are up and down.'] }, ui) +
      '<div class="mk-tb">' + l.map(function (x) {
        var p = N(x.pct) || 0, w = max > 0 ? Math.abs(p) / max * 100 : 0;
        return '<div class="mk-r sa"><span class="n">' + tx(x.name) + '</span><span class="mk-bar"><i class="' + (p >= 0 ? 'up' : 'down') + '" style="width:' + w.toFixed(0) + '%"></i></span><span class="num a"><span class="up">' + (N(x.adv) || 0) + '</span>/<span class="down">' + (N(x.dec) || 0) + '</span></span><span class="num p ' + tone(p) + '">' + mkPct(p) + '</span></div>';
      }).join('') + '</div>' + '<div class="mk-div"></div>';
  }
  function mkRow(x) {
    x = O(x); var vx = N(x.volX);
    return '<button type="button" class="mk-sr" data-c="stock" data-id="' + esc(T(x.sym)) + '" data-name="' + esc(T(x.name)) + '"><span class="s"><b>' + tx(x.sym) + '</b><span class="nm">' + tx(x.name, '') + '</span></span>' +
      (vx !== null ? '<span class="num vx">' + vx.toFixed(1) + '×</span>' : '') + '<span class="num l">' + pxBare(x.ltp) + '</span><span class="num p ' + tone(x.pct) + '">' + mkPct(x.pct) + '</span></button>';
  }
  function mkMini(x) {
    x = O(x);
    return '<button type="button" class="mk-mi" data-c="stock" data-id="' + esc(T(x.sym)) + '" data-name="' + esc(T(x.name)) + '"><b>' + tx(x.sym) + '</b><span class="num ' + tone(x.pct) + '">' + mkPct(x.pct) + '</span></button>';
  }
  var MK_MV = [['gainers', 'Gainers'], ['losers', 'Losers'], ['volume', 'Volume shockers']];
  function mkChips(cmd, list, on, counts) {
    return '<div class="rc segs" role="group">' + list.map(function (g) {
      var n = counts ? counts[g[0]] : null;
      return '<button type="button" class="rchip' + (g[0] === on ? ' on' : '') + '" data-c="' + cmd + '" data-id="' + g[0] + '" aria-pressed="' + (g[0] === on) + '"><span>' + esc(g[1]) + (n ? ' · ' + n : '') + '</span></button>';
    }).join('') + '</div>';
  }
  function mkMovers(r, ui) {
    var m = O(r.movers), mk = O(ui.mk);
    if (!isObj(r.movers)) return mkSec('Top movers', {}, ui) + mkEmpty(r.loading === true ? 'Loading…' : 'Movers need the stock list; it is not available yet.');
    var info = ['mkmv', 'NSE stocks with at least ₹5 crore traded today. Volume shockers trade 2.5× or more of their 30-day average volume (× = times normal).'];
    if (mkSeg(ui) === 'overview') {
      var g = A(m.gainers).slice(0, 5), l = A(m.losers).slice(0, 5);
      return mkSec('Top movers', { info: info, right: '<button type="button" class="mk-more" data-c="mk-seg" data-id="breadth">All</button>' }, ui) +
        '<div class="mk-2c"><div><div class="mk-gh">Gainers</div>' + (g.map(mkMini).join('') || mkEmpty('None')) + '</div><div><div class="mk-gh">Losers</div>' + (l.map(mkMini).join('') || mkEmpty('None')) + '</div></div>';
    }
    var on = MK_MV.some(function (x) { return x[0] === T(mk.mv); }) ? T(mk.mv) : 'gainers', lst = A(m[on]);
    return mkSec('Top movers', { info: info }, ui) + mkChips('mk-mv', MK_MV, on, null) +
      (lst.length ? '<div class="card mv">' + lst.map(mkRow).join('') + '</div>' : mkEmpty('No stock qualifies right now.'));
  }
  function mkBreadth(r, ui) {
    var b = O(r.breadth), s = O(r.src);
    if (!N(b.total)) return mkSec('Market breadth', {}, ui) + mkEmpty(r.loading === true ? 'Loading…' : 'Breadth needs the stock list; it is not available yet.');
    function bar(lbl, v, n) {
      var p = N(v);
      return '<div class="mk-dm"><span class="n">' + lbl + '</span><span class="mk-bar"><i class="' + (p !== null && p >= 50 ? 'up' : 'down') + '" style="width:' + (p === null ? 0 : Math.max(0, Math.min(100, p))).toFixed(0) + '%"></i><em></em></span><b class="num">' + (p === null ? DASH : Math.round(p) + '%') + '</b><span class="mut num">' + grp(String(N(n) || 0)) + '</span></div>';
    }
    var adr = N(b.adRatio);
    return mkSec('Market breadth', { cnt: grp(String(N(b.total))) + ' NSE stocks', info: ['mkbr', 'Advances and declines across every NSE stock today' + (T(s.stocks) === 'tv' ? ' (TradingView, about 15 minutes delayed)' : ' (close of ' + esc(isoDate(s.stocksAsof)) + ')') + '. DMA = day moving average; the line marks 50%. 52-week highs/lows: stocks that touched their 52-week high or low today' + (O(r.src).lowApprox === true ? ' (lows: within 1% of it, from the closing price)' : '') + '.'] }, ui) +
      '<div class="mk-pulse">' + mkAdBar(b) + '<div class="mk-adl"><span class="up num">' + grp(String(N(b.adv) || 0)) + ' advancing</span><span class="mut num">' + grp(String(N(b.unch) || 0)) + '</span><span class="down num">' + grp(String(N(b.dec) || 0)) + ' declining</span></div>' +
      '<div class="mk-kv"><span>A/D ratio<b class="num ' + (adr === null ? '' : adr >= 1 ? 'up' : 'down') + '">' + (adr === null ? DASH : adr.toFixed(2)) + '</b></span><span>52W highs<b class="num up">' + (N(b.hi52) || 0) + '</b></span><span>52W lows<b class="num down">' + (N(b.lo52) || 0) + '</b></span></div>' +
      bar('Above 50 DMA', b.above50, b.n50) + bar('Above 200 DMA', b.above200, b.n200) + '</div>';
  }
  function mkHilo(r, ui) {
    var m = O(r.movers), mk = O(ui.mk), on = T(mk.hl) === 'lows' ? 'lows' : 'highs', lst = A(m[on]);
    if (!isObj(r.movers)) return '';
    return mkSec('52-week highs &amp; lows', {}, ui) + mkChips('mk-hl', [['highs', 'New highs'], ['lows', 'New lows']], on, { highs: A(m.highs).length + (A(m.highs).length >= 40 ? '+' : ''), lows: A(m.lows).length + (A(m.lows).length >= 40 ? '+' : '') }) +
      (lst.length ? '<div class="card mv">' + lst.map(mkRow).join('') + '</div>' : mkEmpty(on === 'highs' ? 'No stock made a new 52-week high today.' : 'No stock is at a 52-week low today.'));
  }
  function mkCr(v) { var n = N(v); if (n === null) return DASH; return (n > 0 ? '+' : n < 0 ? '−' : '') + '₹' + grp(String(Math.round(Math.abs(n)))) + ' cr'; }
  function mkFii(r, ui) {
    var f = O(r.fii);
    if (f.ready !== true) return mkSec('FII / DII', {}, ui) + mkEmpty('FII and DII cash figures come after 6 pm on trading days; none saved yet.');
    var days = A(f.days).slice(0, 10).reverse(), max = 0;
    days.forEach(function (x) { max = Math.max(max, Math.abs(N(x.fii) || 0), Math.abs(N(x.dii) || 0)); });
    var bars = days.map(function (x) {
      var a = N(x.fii) || 0, b = N(x.dii) || 0, ha = max ? Math.abs(a) / max * 20 : 0, hb = max ? Math.abs(b) / max * 20 : 0;
      return '<span class="mk-fb" title="' + esc(isoDate(x.date)) + '"><i class="' + (a >= 0 ? 'up' : 'down') + '" style="height:' + ha.toFixed(1) + 'px;' + (a >= 0 ? 'bottom:20px' : 'top:20px') + '"></i><i class="d ' + (b >= 0 ? 'up' : 'down') + '" style="height:' + hb.toFixed(1) + 'px;' + (b >= 0 ? 'bottom:20px' : 'top:20px') + '"></i></span>';
    }).join('');
    return mkSec('FII / DII cash', { right: '<span class="sr2">' + esc(isoDate(f.date)) + '</span>', info: ['mkfii', 'Net buying (+) or selling (−) in the cash market by foreign (FII/FPI) and domestic (DII: mutual funds, insurers, banks) institutions, ₹ crore, provisional NSE figures. Bars: last 10 days, FII left, DII right (faded).'] }, ui) +
      '<div class="mk-fii"><div class="mk-kv f"><span>FII today<b class="num ' + tone(f.fii) + '">' + mkCr(f.fii) + '</b></span><span>DII today<b class="num ' + tone(f.dii) + '">' + mkCr(f.dii) + '</b></span>' +
      '<span>FII 5 days<b class="num ' + tone(f.fii5) + '">' + mkCr(f.fii5) + '</b></span><span>DII 5 days<b class="num ' + tone(f.dii5) + '">' + mkCr(f.dii5) + '</b></span></div>' +
      (days.length > 1 ? '<div class="mk-fbs" aria-hidden="true">' + bars + '</div>' : '') + '</div>';
  }
  var MK_KIND = { RESULTS: 'Results', BOARD: 'Board meeting', DIVIDEND: 'Dividend', BONUS: 'Bonus', SPLIT: 'Split', RIGHTS: 'Rights', BUYBACK: 'Buyback', ACTION: 'Corporate action' };
  var MK_EV = [['all', 'All'], ['results', 'Results'], ['actions', 'Dividends & actions']];
  function mkDayLbl(iso, now) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(T(iso)); if (!m) return DASH;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]), today = dayNo(ts(now) || Date.now()), d = Math.round(t / DAYMS) - today;
    var wd = WD[new Date(t).getUTCDay()] + ' ' + (+m[3]) + ' ' + MON[+m[2] - 1];
    return d === 0 ? 'Today · ' + wd : d === 1 ? 'Tomorrow · ' + wd : wd;
  }
  function mkEvents(r, ui) {
    var all = A(r.events), mk = O(ui.mk), ov = mkSeg(ui) === 'overview';
    var on = MK_EV.some(function (x) { return x[0] === T(mk.ev); }) ? T(mk.ev) : 'all';
    var l = ov ? all : all.filter(function (x) { var k = T(x.kind); return on === 'all' || (on === 'results' ? (k === 'RESULTS' || k === 'BOARD') : (k !== 'RESULTS' && k !== 'BOARD')); });
    if (ov) l = l.slice(0, 6);
    var head = mkSec(ov ? 'Coming up' : 'Results &amp; corporate actions', { cnt: ov ? '' : l.length, info: ov ? null : ['mkev', 'Board meetings and results dates from NSE and TradingView; dividends, bonuses, splits and rights by ex-date (buy before the ex-date to be entitled). Updated every evening.'],
      right: ov ? '<button type="button" class="mk-more" data-c="mk-seg" data-id="calendar">Calendar</button>' : '' }, ui) + (ov ? '' : mkChips('mk-ev', MK_EV, on, null));
    if (!l.length) return head + mkEmpty(all.length ? 'Nothing in this group.' : 'No upcoming results or corporate actions saved yet.');
    var h = '', day = '';
    l.forEach(function (x) {
      if (T(x.date) !== day) { day = T(x.date); h += '<div class="mk-gh">' + esc(mkDayLbl(day, ui.now)) + '</div>'; }
      var k = T(x.kind);
      h += '<button type="button" class="mk-ev" data-c="stock" data-id="' + esc(T(x.sym)) + '" data-name="' + esc(T(x.name)) + '"><b>' + tx(x.sym) + '</b><span class="k">' + esc(MK_KIND[k] || 'Event') + '</span><span class="d">' + tx(x.detail, '') + '</span></button>';
    });
    return head + '<div class="mk-tb">' + h + '</div>';
  }
  function mkHolidays(r, ui) {
    var l = A(r.holidays);
    if (!l.length) return '';
    return mkSec('Market holidays', { cnt: l.length }, ui) + '<div class="mk-tb">' + l.slice(0, 8).map(function (x) {
      return '<div class="mk-r hd"><span class="n">' + esc(mkDayLbl(x.date, ui.now)) + '</span><span class="mut">' + tx(x.name, 'NSE closed') + '</span></div>';
    }).join('') + '</div>';
  }
  function mkEcon(r, ui) {
    var l = A(r.econ);
    if (!l.length) return '';
    var h = '', day = '';
    l.forEach(function (x) {
      var t = ts(x.at); if (t === null) return;
      var d = dm(t, ui.now); if (d !== day) { day = d; h += '<div class="mk-gh">' + esc(WD[ist(t).getUTCDay()] + ' ' + d) + '</div>'; }
      var act = T(x.actual).trim();
      h += '<div class="mk-r ec"><span class="num tm">' + esc(hm(t)) + '</span><span class="cc' + (T(x.impact) === 'High' ? ' hi' : '') + '">' + tx(x.ccy) + '</span><span class="n">' + tx(x.title) + '</span><span class="num v">' + (act ? esc(act) : T(x.forecast).trim() ? 'f ' + esc(T(x.forecast).trim()) : '') + '</span></div>';
    });
    return mkSec('World economy this week', { info: ['mkecon', 'High- and medium-impact releases for the US, China, Europe, Japan and UK (Forex Factory). Times are IST; f = forecast; a filled value is the actual. Strong colour = high impact.'] }, ui) + '<div class="mk-tb">' + h + '</div>';
  }
  function mkNewsRows(l, now) {
    return l.map(function (x) {
      var u = T(x.url); if (!/^https:\/\//.test(u)) return '';
      return '<a class="mk-nw" href="' + esc(u) + '" rel="noopener noreferrer"><span class="t">' + tx(x.title) + '</span><span class="m">' + tx(x.src, '') + (ts(x.at) ? (T(x.src) ? ' · ' : '') + esc(rel(x.at, now)) : '') + '</span></a>';
    }).join('');
  }
  function mkHeadlines(r, ui) {
    var l = A(r.news).slice(0, 5);
    if (!l.length) return '';
    return mkSec('Headlines', { right: '<button type="button" class="mk-more" data-c="mk-seg" data-id="news">All news</button>' }, ui) + '<div class="card mv">' + mkNewsRows(l, ui.now) + '</div>';
  }
  function mkNews(r, ui) {
    var l = A(r.news);
    if (!l.length) return mkSec('Market news', {}, ui) + (r.loading === true || !ts(O(r.src).news) ? '<div class="card mv">' + '<div class="mk-nw sk"></div>'.repeat(6) + '</div>' : mkEmpty('No headlines right now. Pull to refresh.'));
    return mkSec('Market news', { cnt: l.length, info: ['mknews', 'Headlines from Google News about Indian markets in the last day. Tap one to read it in your browser.'] }, ui) + '<div class="card mv">' + mkNewsRows(l, ui.now) + '</div>';
  }
  var MK_FN = { status: mkStatus, india: mkIndia, global: mkGlobal, pulse: mkPulse, heat: mkHeat, secagg: mkSecAgg, movers: mkMovers, breadth: mkBreadth, hilo: mkHilo,
    fii: mkFii, events: mkEvents, holidays: mkHolidays, econ: mkEcon, headlines: mkHeadlines, news: mkNews, funds: function (r, ui) { return fundsView({}, ui); } };
  function mkPart(p, S, ui) {
    ui = O(ui); var f = MK_FN[p]; if (!f) return '';
    try { return f(O(O(ui.mk).res), ui); } catch (e) { return ''; }
  }
  function marketsView(S, ui) {
    var mk = O(ui.mk), seg = mkSeg(ui), r = O(mk.res);
    var h = '<div class="phead mk-head"><div class="pt"><h1>Markets</h1><span class="ps" id="mk-status">' + mkPart('status', S, ui) + '</span></div>' +
      '<button type="button" class="iconbtn" data-c="mk-refresh" aria-label="Refresh markets"' + (mk.loading === true ? ' disabled' : '') + '>' + (mk.loading === true ? '<span class="spin"></span>' : ic('refresh')) + '</button></div>';
    h += '<div class="mk-segs" role="tablist">' + MK_SEGS.map(function (g) {
      return '<button type="button" role="tab" class="mk-seg' + (g[0] === seg ? ' on' : '') + '" data-c="mk-seg" data-id="' + g[0] + '" aria-selected="' + (g[0] === seg) + '">' + g[1] + '</button>';
    }).join('') + '</div>';
    if (!isObj(mk.res) && T(mk.err).trim()) h += '<div class="empty" role="alert"><div class="ei">' + ic('warn') + '</div><h3>Could not load markets</h3><p>' + esc(T(mk.err).trim()) + '</p><div class="btns">' + btn('mk-refresh', null, 'Try again', 'sm', { icon: 'refresh' }) + '</div></div>';
    h += MK_PARTS[seg].filter(function (p) { return p !== 'status'; }).map(function (p) { return '<section class="mk-part" id="mk-' + p + '">' + mkPart(p, S, ui) + '</section>'; }).join('');
    if (seg === 'money') h += '<div class="mk-money">' + money(S, ui) + '</div>';
    return h;
  }
  api.marketsView = function (S, ui) { return marketsView(O(S), O(ui)); };
  api.mkPart = function (p, S, ui) { return mkPart(String(p), O(S), O(ui)); };
  api.mkParts = function (ui) { var s = mkSeg(O(ui)); return MK_PARTS[s].slice(); };
  /* ===================================================================== end MARKETS TERMINAL ===== */
  root.SE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
