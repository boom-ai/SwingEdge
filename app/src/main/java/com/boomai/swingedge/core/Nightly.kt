package com.boomai.swingedge.core

/**
 * "Intraday calls for tomorrow" (nightly-calls).
 *
 *  - [Holidays]: NSE trading holidays (bundled fallback + data/holidays.json from the workflow) and next-trading-day maths.
 *  - [NightCalls]: mechanical next-day setups from daily bars (NR7, NR7 + inside day, narrow CPR, previous-day-high break,
 *    gap-fade / gap-and-go as conditional triggers, plus three short swing entries), each back-tested on the same history
 *    the server job holds (~259 sessions), ranked by tested expectancy, written to data/intraday.csv by scan/ScanMain.kt.
 *  - [NightDesk]: the phone side: downloads intraday.csv after 20:30 IST, posts one notification at 22:00 IST on the
 *    evening before a trading day, and serves the "Tomorrow" card.
 *
 * Daily-bar back-test approximation (documented in the file and on the card):
 *  - OHLC path assumption: an up-close day trades open -> low -> high -> close, a down-close day open -> high -> low ->
 *    close (see [NightCalls.walk]); a buy-stop fills where the path first crosses the trigger (a gap through fills at the
 *    open), and stop / target are whichever the path reaches first after the fill; a sell-stop mirrors it;
 *  - no stop/target hit -> exit at the day's close (proxy for the 15:15 square-off);
 *  - costs 0.10% of the entry per round trip (intraday) / 0.25% (delivery swing), charged in R.
 */
object Holidays {
    const val FILE = "holidays.json"
    const val URL = "https://raw.githubusercontent.com/boom-ai/SwingEdge/main/data/holidays.json"

    /**
     * Fallback NSE equity-segment trading holidays (weekdays only). 2026: NSE circular "Trading holidays for the calendar
     * year 2026" (Dec 2025) incl. the 15 Jan 2026 Maharashtra municipal-election closure. 2027: NSE had not published its
     * list when this was written; only fixed-date holidays falling on weekdays are listed (provisional) — the workflow
     * replaces this with the NSE API list as soon as it exists.
     */
    val BUNDLED_LIST: List<Pair<String, String>> = listOf(
        "2026-01-15" to "Municipal Corporation elections (Maharashtra)", "2026-01-26" to "Republic Day", "2026-03-03" to "Holi",
        "2026-03-26" to "Shri Ram Navami", "2026-03-31" to "Shri Mahavir Jayanti", "2026-04-03" to "Good Friday",
        "2026-04-14" to "Dr. Baba Saheb Ambedkar Jayanti", "2026-05-01" to "Maharashtra Day", "2026-05-28" to "Bakri Id",
        "2026-06-26" to "Muharram", "2026-09-14" to "Ganesh Chaturthi", "2026-10-02" to "Mahatma Gandhi Jayanti",
        "2026-10-20" to "Dussehra", "2026-11-10" to "Diwali Balipratipada", "2026-11-24" to "Prakash Gurpurb Sri Guru Nanak Dev",
        "2026-12-25" to "Christmas",
        "2027-01-26" to "Republic Day (provisional)", "2027-03-26" to "Good Friday (provisional)", "2027-04-14" to "Dr. Baba Saheb Ambedkar Jayanti (provisional)"
    )
    val BUNDLED: Set<Int> = BUNDLED_LIST.map { Bhav.parseDay(it.first) }.filter { it > 0 }.toHashSet()

    /** Days from the downloaded / committed holidays.json (empty until one is installed). */
    @Volatile var extra: Set<Int> = emptySet()
    @Volatile var names: Map<Int, String> = BUNDLED_LIST.associate { Bhav.parseDay(it.first) to it.second }

    /** Off only in simulations that run on a synthetic calendar (the legacy test harness); the app always has it on. */
    @Volatile var enabled = true
    fun all(): Set<Int> = if (!enabled) emptySet() else if (extra.isEmpty()) BUNDLED else BUNDLED + extra
    fun isHoliday(day: Int, hol: Set<Int> = all()): Boolean = Clock.isWeekday(day) && hol.contains(day)
    fun isTradingDay(day: Int, hol: Set<Int> = all()): Boolean = Clock.isWeekday(day) && !hol.contains(day)

    /** First trading day strictly after [day]. */
    fun nextTradingDay(day: Int, hol: Set<Int> = all()): Int {
        var d = day + 1
        var k = 0
        while (!isTradingDay(d, hol) && k++ < 40) d++
        return d
    }

    /** Last trading day strictly before [day]. */
    fun prevTradingDay(day: Int, hol: Set<Int> = all()): Int {
        var d = day - 1
        var k = 0
        while (!isTradingDay(d, hol) && k++ < 40) d--
        return d
    }

    /**
     * Parses our holidays.json ({"days":[{"date":"2026-01-26","name":"..."}]}) or the raw NSE API answer
     * ({"CM":[{"tradingDate":"26-Jan-2026","description":"..."}], "FO":[...]}; the CM list is used). Weekend dates are
     * dropped. Empty map when nothing usable. Never throws.
     */
    fun parse(text: String?): Map<Int, String> {
        val out = java.util.TreeMap<Int, String>()
        try {
            val o = Json.parseObject(text) ?: return out
            val list = when {
                o["days"] is List<*> -> o["days"].asList()
                o["CM"] is List<*> -> o["CM"].asList()
                else -> emptyList()
            }
            for (x in list) {
                val m = x.asObj()
                val d = Bhav.parseDay(m.str("date").ifEmpty { m.str("tradingDate") })
                if (d > 0 && Clock.isWeekday(d)) out[d] = m.str("name").ifEmpty { m.str("description") }.trim()
            }
        } catch (t: Throwable) {}
        return out
    }

    /** holidays.json text. */
    fun encode(days: Map<Int, String>, source: String, updatedAt: String): String {
        val list = days.toSortedMap().map { (d, n) -> linkedMapOf("date" to java.time.LocalDate.ofEpochDay(d.toLong()).toString(), "name" to n) }
        return Json.stringify(linkedMapOf("source" to source, "updatedAt" to updatedAt, "count" to list.size, "days" to list)) + "\n"
    }

    /** Installs a downloaded / saved holidays.json; false when it holds no day. */
    fun install(text: String?): Boolean {
        val m = parse(text)
        if (m.isEmpty()) return false
        extra = m.keys.toHashSet()
        val nm = HashMap(names); nm.putAll(m); names = nm
        return true
    }
}

/**
 * One rule's tested record, after costs. Swing: 2012-2026 daily bars (research/REPORT6.md). Intraday: replayed on real
 * intraday bars (data/intraday_proof.csv). [avgR] = the WEAKER of the two test periods. [pass] = allowed to make calls.
 */
class RuleStat(val id: String, val kind: String, val name: String, val text: String) {
    var trades = 0
    var winPct = 0.0
    var avgR = 0.0
    /** average % per trade over the whole test (NaN = not published) */
    var avgPct = Double.NaN
    var pass = false
    val status: String get() = if (trades < NightCalls.MIN_TRADES) "FEW" else if (pass) "TESTED+" else "TESTED-"
}

/** Result of one intraday rule and side on real intraday bars; worst / best = bounds for bars whose inner path is unknown. */
class IntraProof(val rule: String, val side: String, val n: Int, val winPct: Double, val worstR: Double, val bestR: Double, val pass: Boolean)

/** One published swing call and what became of it. status: WAIT (not bought yet) | OPEN | TARGET | STOP | TIME. */
class CallLog(val asof: Int, val sym: String, val rule: String, val stopPct: Double, val tgtPct: Double, val days: Int,
              var status: String = "WAIT", var entry: Double = Double.NaN, var exitDay: Int = 0, var pct: Double = Double.NaN) {
    val closed: Boolean get() = status == "TARGET" || status == "STOP" || status == "TIME"
}

/** One call for the next session. side BUY/SELL; [cond] = the human trigger text; prices in rupees. */
class NightSetup(
    val sym: String, val name: String, val rule: String, val kind: String, val side: String,
    val trigger: Double, val stop: Double, val target: Double, val exit: String, val qty: Int, val riskRs: Double,
    val fno: Boolean, val cond: String, val score: Double,
    /** the rule's tested record (see [RuleStat]); [ok] = its rule passed, [hc] = high conviction, [why] = one plain reason */
    var ok: Boolean = false,
    var conv: Double = Double.NaN, var convWin: Double = Double.NaN, var convN: Int = 0, var hc: Boolean = false, var why: String = ""
)

/** Index levels for the next session (classic floor pivots + CPR). */
class IndexLevels(val name: String, val pdh: Double, val pdl: Double, val pdc: Double) {
    val pivot = (pdh + pdl + pdc) / 3
    val bc = (pdh + pdl) / 2
    val tc = 2 * pivot - bc
    val r1 = 2 * pivot - pdl
    val s1 = 2 * pivot - pdh
    val r2 = pivot + (pdh - pdl)
    val s2 = pivot - (pdh - pdl)
    val cprPct = if (pdc > 0) Math.abs(tc - bc) / pdc * 100 else 0.0
}

class NightData(
    val asof: Int, val forDay: Int, val builtAt: Long, val sessions: Int, val stocks: Int,
    val rules: List<RuleStat>, val setups: List<NightSetup>, val index: List<IndexLevels>, val notes: List<String>,
    /** live record of published swing calls: closed, wins, average %, still open */
    val liveClosed: Int = 0, val liveWins: Int = 0, val liveAvg: Double = 0.0, val liveOpen: Int = 0, val liveSince: Int = 0
)

object NightCalls {
    const val FILE = "intraday.csv"
    const val URL = "https://raw.githubusercontent.com/boom-ai/SwingEdge/main/data/intraday.csv"
    const val MAGIC = "#SWINGEDGE_INTRADAY"
    const val VERSION = 1
    const val CAPITAL = 100_000.0
    const val RISK_PCT = 1.0
    /** a rule needs at least this many back-test trades before its record counts */
    const val MIN_TRADES = 30
    const val MAX_SETUPS = 60
    const val MAX_PER_RULE = 10
    const val MAX_SWING = 60
    const val MAX_PER_SWING_RULE = 8
    const val COST_SWING = 0.0025
    /** liquidity screen for intraday: price and 20-day average turnover (rupees) */
    const val MIN_PRICE = 50.0
    const val MIN_TURNOVER = 25e7
    const val SWING_MIN_TURNOVER = 10e7
    const val NARROW_CPR_PCT = 0.15

    // IST minutes of the evening schedule (phone)
    const val FETCH_MIN = 20 * 60 + 35
    const val NOTIFY_MIN = 22 * 60
    const val LAST_TRY_MIN = 23 * 60 + 30
    val WAKE_MINUTES = intArrayOf(FETCH_MIN, NOTIFY_MIN, 22 * 60 + 30, 23 * 60, LAST_TRY_MIN)

    val RULES: List<Triple<String, String, String>> = listOf(
        Triple("nr7", "NR7 breakout", "Yesterday was the narrowest range of 7 days. With the trend (close vs 50-day average): buy above its high / sell below its low; stop at the bar's midpoint; target 2R; else exit 15:15."),
        Triple("nr7id", "NR7 inside-day breakout", "NR7 that is also an inside day (Crabel's NR7ID). Same orders as NR7."),
        Triple("cpr", "Narrow CPR breakout", "Central pivot range under 0.15% of price (trend day expected). Close above the CPR and the 20-day average: buy above the previous high, stop below the CPR; mirror for shorts; target 2R; else exit 15:15."),
        Triple("pdh", "Previous-day high break", "Uptrend (close > 20-day > 50-day average) and closed in the top 30% of its range: buy above the previous high, stop 0.5 ATR below it, target 1 ATR (2R); mirror for downtrends."),
        Triple("gapfade", "Small-gap fade", "Only knowable at the open: if it opens 0.3–1% away from the previous close, trade back toward that close at 9:30 (target = previous close, stop = one gap beyond the open); else no trade."),
        Triple("gapgo", "Gap-and-go", "Only knowable at the open: in an uptrend, if it opens at least 1.5% up and above the previous high, buy above the open + 0.1 ATR after 9:30 (opening-range high proxy), stop 0.3 ATR under the open, target 2R; exit 15:15."),
        Triple("bwash", "Market sell-off dip (swing)", "Fewer than 1 in 4 liquid stocks are above their 50-day average, and this one is still above its 200-day average, in the stronger half of the market, with RSI(2) under 10. Buy next open; stop 5 ATR, target 8 ATR, max 20 days."),
        Triple("washout", "Sharp market dip (swing)", "The whole market just fell hard (market RSI(2) ≤ 10); this stock is in the top 20% by 6-month strength, above its 200-day average, RSI(2) ≤ 5. Buy next open; stop 5 ATR, target 8 ATR, max 20 days."),
        Triple("leadip", "Leader on a dip (swing)", "One of the 30 strongest liquid stocks by risk-adjusted momentum (6- and 12-month gain ÷ volatility), above its 50-day average, after a 1–3 day dip (RSI(2) under 20). Buy next open; stop 5 ATR, target 8 ATR, max 20 days."),
        Triple("quick", "Quick bounce (swing)", "OMEGA quick: market RSI(2) ≤ 5 and stock RSI(2) ≤ 2 above its 200-day average. Buy next open; sell on the first close with RSI(2) > 70 or on day 5; 3 ATR disaster stop."),
        Triple("daily", "Daily leader dip (swing)", "OMEGA daily (non-washout days): top 10% strength, above its 200-day average, RSI(2) ≤ 1. Half size. Buy next open; exit RSI(2) > 70 or day 5; 3 ATR disaster stop."),
        Triple("brk", "55-day breakout (swing)", "Close above the highest high of the last 55 days on at least 1.5× average volume, above the 50-day average, closing in the top 30% of the day's range. Buy next open; stop 2 ATR, target 4 ATR, max 20 days."),
        Triple("darvas", "Darvas / tight-base breakout (swing)", "Uptrend (50-day > 200-day average) within 25% of the 52-week high; the last 15 days sat in a box no wider than 3.5 ATR; today closed above the box top on 1.3× volume. Buy next open; stop at the box bottom (max 3 ATR), target 2× the risk, max 20 days."),
        Triple("pb20", "Pullback to 20-day average (swing)", "Strong trend (20 > 50 > 200-day average, top 30% 6-month strength); today dipped to the 20-day average and closed green above it. Buy next open; stop 1.5 ATR, target 3 ATR, max 10 days."),
        Triple("hi52", "52-week high on volume (swing)", "New 52-week closing high (from 6 months of history on) on at least 1.5× average volume. Buy next open; stop 2.5 ATR, target 5 ATR, max 30 days."),
        Triple("vols", "Volume surge (swing)", "Volume at least 3× its 20-day average, up 4% or more, closing in the top 25% of the range, above the 50-day average. Buy next open; stop 2 ATR, target 4 ATR, max 15 days.")
    )
    val SWING_RULES = setOf("bwash", "leadip", "washout", "quick", "daily", "brk", "darvas", "pb20", "hi52", "vols")
    fun isSwing(rule: String) = rule in SWING_RULES
    /** the swing rules that beat a random uptrend stock with the same exits, in both halves of 2012-2026 */
    val PASSED = setOf("bwash", "washout", "leadip")
    const val SW_STOP_ATR = 5.0
    const val SW_TGT_ATR = 8.0
    const val SW_DAYS = 20
    const val LEADERS = 30

    /** Long test, 2012-2026, NSE incl. delisted stocks, buy next open, 0.25% costs, stop counted first: trades, won %, average %, average R of the weaker half. */
    class LongRec(val n: Int, val win: Double, val pct: Double, val r: Double)
    val LONG: Map<String, LongRec> = mapOf(
        "bwash" to LongRec(1968, 65.0, 4.09, 0.18), "washout" to LongRec(2816, 55.7, 2.03, 0.07), "leadip" to LongRec(11023, 53.5, 1.69, 0.08),
        "quick" to LongRec(5413, 66.4, Double.NaN, 0.07), "daily" to LongRec(446, 61.4, Double.NaN, -0.05), "brk" to LongRec(24130, 39.1, Double.NaN, -0.06),
        "darvas" to LongRec(17879, 46.4, Double.NaN, 0.02), "pb20" to LongRec(27731, 41.9, Double.NaN, -0.01), "hi52" to LongRec(36335, 42.4, Double.NaN, 0.0),
        "vols" to LongRec(14642, 40.1, Double.NaN, -0.03))
    /** max of a[k] over [i - w, i - 1] (NaN until a full window exists) */
    fun priorMax(a: DoubleArray, n: Int, w: Int, minW: Int = w): DoubleArray {
        val out = DoubleArray(n) { Double.NaN }; val dq = java.util.ArrayDeque<Int>()
        for (i in 0 until n) {
            while (dq.isNotEmpty() && dq.peekFirst() < i - w) dq.pollFirst()
            if (i >= minW && dq.isNotEmpty()) out[i] = a[dq.peekFirst()]
            while (dq.isNotEmpty() && a[dq.peekLast()] <= a[i]) dq.pollLast()
            dq.addLast(i)
        }
        return out
    }
    fun priorMin(a: DoubleArray, n: Int, w: Int): DoubleArray { val neg = DoubleArray(n) { -a[it] }; return priorMax(neg, n, w).map { -it }.toDoubleArray() }

    // ------------------------------------------------------------------ evening schedule (pure)

    /** True when the 22:00 notification belongs to the evening of [day]: a weekday whose next weekday is a trading day. */
    fun notifyEvening(day: Int, hol: Set<Int> = Holidays.all()): Boolean =
        Clock.isWeekday(day) && Holidays.isTradingDay(Clock.nextWeekday(day), hol)

    /** The session the evening of [day] announces (only meaningful when [notifyEvening]). */
    fun targetOf(day: Int): Int = Clock.nextWeekday(day)

    const val MORNING_MIN = 8 * 60 + 40
    const val MORNING_END = 9 * 60 + 14

    /**
     * Next evening wake strictly after [now]: 20:35 (download) and 22:00 (+ retries to 23:30) on notify evenings whose
     * target session has not been announced yet ([doneFor] = last announced session). When the list missed the evening, the
     * next try is [MORNING_MIN] on the trading day itself.
     */
    fun nextWake(now: Long, doneFor: Int, hol: Set<Int> = Holidays.all()): Long {
        val d0 = Clock.epochDay(now)
        for (d in d0..d0 + 10) {
            if (Holidays.isTradingDay(d, hol) && d > doneFor) { val t = Clock.msAt(d, MORNING_MIN); if (t > now) return t }
            if (!notifyEvening(d, hol) || targetOf(d) <= doneFor) continue
            for (m in WAKE_MINUTES) { val t = Clock.msAt(d, m); if (t > now) return t }
        }
        return Long.MAX_VALUE
    }

    // ------------------------------------------------------------------ sizing

    /** Shares for [CAPITAL] at [RISK_PCT] risk (x [frac] for half size), capped at the capital itself. */
    fun qty(entry: Double, stop: Double, frac: Double = 1.0): Int {
        val r = Math.abs(entry - stop)
        if (!(entry > 0) || !(r > 0)) return 0
        val byRisk = Math.floor(CAPITAL * RISK_PCT / 100.0 * frac / r + 1e-9)
        val byCap = Math.floor(CAPITAL / entry + 1e-9)
        val q = minOf(byRisk, byCap)
        return if (q < 1 || q.isNaN()) 0 else q.toInt()
    }

    // ------------------------------------------------------------------ per-bar features

    /** Indicator arrays of one series, computed once. */
    class Feat(val s: Series) {
        val n = s.n
        val atr = DoubleArray(n) { Double.NaN }
        val sma20 = DoubleArray(n) { Double.NaN }
        val sma50 = DoubleArray(n) { Double.NaN }
        val sma200 = DoubleArray(n) { Double.NaN }
        val rsi2 = DoubleArray(n) { Double.NaN }
        val to20 = DoubleArray(n) { Double.NaN }
        val r126 = DoubleArray(n) { Double.NaN }
        /** 20-day average volume of the PRIOR 20 days, prior 55-day high, prior 251-day closing high, prior 15-day box */
        val vavg = DoubleArray(n) { Double.NaN }
        val hi55: DoubleArray by lazy { priorMax(s.h, n, 55) }
        val chi251: DoubleArray by lazy { priorMax(s.c, n, 251, 120) }   // up to a year of history, at least 6 months
        val hi252: DoubleArray by lazy { priorMax(s.h, n, 252, 120) }
        val box15h: DoubleArray by lazy { priorMax(s.h, n, 15) }
        val box15l: DoubleArray by lazy { priorMin(s.l, n, 15) }
        init {
            var vs = 0.0
            for (i in 0 until n) { if (i >= 20) { vavg[i] = vs / 20; vs -= s.v[i - 20] }; vs += s.v[i] }
            var tr = 0.0; var a = Double.NaN; var g = 0.0; var ls = 0.0
            var s20 = 0.0; var s50 = 0.0; var s200 = 0.0; var t20 = 0.0
            for (i in 0 until n) {
                val c = s.c[i]
                val trv = if (i == 0) s.h[i] - s.l[i] else maxOf(s.h[i] - s.l[i], Math.abs(s.h[i] - s.c[i - 1]), Math.abs(s.l[i] - s.c[i - 1]))
                if (i < 14) { tr += trv; if (i == 13) a = tr / 14 } else a = (a * 13 + trv) / 14
                atr[i] = a
                s20 += c; s50 += c; s200 += c; t20 += c * s.v[i]
                if (i >= 20) { s20 -= s.c[i - 20]; t20 -= s.c[i - 20] * s.v[i - 20] }
                if (i >= 50) s50 -= s.c[i - 50]
                if (i >= 200) s200 -= s.c[i - 200]
                if (i >= 19) { sma20[i] = s20 / 20; to20[i] = t20 / 20 }
                if (i >= 49) sma50[i] = s50 / 50
                if (i >= 199) sma200[i] = s200 / 200
                if (i >= 1) {
                    val d = c - s.c[i - 1]; val up = if (d > 0) d else 0.0; val dn = if (d < 0) -d else 0.0
                    if (i <= 2) { g += up / 2; ls += dn / 2 } else { g = (g + up) / 2; ls = (ls + dn) / 2 }
                    if (i >= 2) rsi2[i] = if (ls <= 0) (if (g <= 0) 50.0 else 100.0) else 100 - 100 / (1 + g / ls)
                }
                if (i >= 126 && s.c[i - 126] > 0) r126[i] = c / s.c[i - 126] - 1
            }
        }
        fun range(i: Int) = s.h[i] - s.l[i]
        fun nr7(i: Int): Boolean {
            if (i < 6) return false
            val r = range(i); if (!(r > 0)) return false
            for (k in i - 6 until i) if (range(k) <= r) return false
            return true
        }
        fun inside(i: Int) = i >= 1 && s.h[i] < s.h[i - 1] && s.l[i] > s.l[i - 1]
        fun cprPct(i: Int): Double {
            val p = (s.h[i] + s.l[i] + s.c[i]) / 3; val bc = (s.h[i] + s.l[i]) / 2
            return Math.abs(2 * p - 2 * bc) / s.c[i] * 100
        }
    }

    /** A next-session order: STOP = stop-entry at [trigger]; GAPFADE / GAPGO depend on the open. */
    class Sig(val rule: String, val side: String, val trigger: Double, val stop: Double, val target: Double, val cond: String, val frac: Double = 1.0)

    private fun tick(x: Double) = Math.round(x * 20) / 20.0
    private fun r2(x: Double) = Math.round(x * 100) / 100.0

    /** Intraday stop-entry signals built from bar i (for session i+1). Liquidity is checked by the caller. */
    fun stopSignals(f: Feat, i: Int): List<Sig> {
        val s = f.s
        val out = ArrayList<Sig>(3)
        val a = f.atr[i]; val c = s.c[i]; val h = s.h[i]; val l = s.l[i]
        if (!(a > 0) || f.sma50[i].isNaN() || f.sma20[i].isNaN()) return out
        val up = c > f.sma50[i]
        val buf = maxOf(0.05, c * 0.0005)
        if (f.nr7(i)) {
            val mid = (h + l) / 2
            val id = if (f.inside(i)) "nr7id" else "nr7"
            if (up) { val t = tick(h + buf); val r = t - mid; if (r > 0) out.add(Sig(id, "BUY", t, tick(mid), tick(t + 2 * r), "buy above ₹${fmt(t)}")) }
            else { val t = tick(l - buf); val r = mid - t; if (r > 0) out.add(Sig(id, "SELL", t, tick(mid), tick(t - 2 * r), "sell below ₹${fmt(t)}")) }
        }
        val cp = f.cprPct(i)
        if (cp <= NARROW_CPR_PCT) {
            val p = (h + l + c) / 3; val bc = (h + l) / 2; val tc = 2 * p - bc
            val top = maxOf(bc, tc); val bot = minOf(bc, tc)
            if (c > top && c > f.sma20[i]) { val t = tick(h + buf); val st = tick(bot - buf); val r = t - st; if (r > 0 && r <= a) out.add(Sig("cpr", "BUY", t, st, tick(t + 2 * r), "buy above ₹${fmt(t)}")) }
            else if (c < bot && c < f.sma20[i]) { val t = tick(l - buf); val st = tick(top + buf); val r = st - t; if (r > 0 && r <= a) out.add(Sig("cpr", "SELL", t, st, tick(t - 2 * r), "sell below ₹${fmt(t)}")) }
        }
        val rng = h - l
        val atrPct = a / c * 100
        if (rng > 0 && atrPct in 1.5..6.0) {
            val pos = (c - l) / rng
            if (c > f.sma20[i] && f.sma20[i] > f.sma50[i] && pos >= 0.7) { val t = tick(h + buf); out.add(Sig("pdh", "BUY", t, tick(t - 0.5 * a), tick(t + a), "buy above ₹${fmt(t)}")) }
            else if (c < f.sma20[i] && f.sma20[i] < f.sma50[i] && pos <= 0.3) { val t = tick(l - buf); out.add(Sig("pdh", "SELL", t, tick(t + 0.5 * a), tick(t - a), "sell below ₹${fmt(t)}")) }
        }
        return out
    }

    /** Gap rules are templates: they need tomorrow's open. Candidates: gap-fade on calm range-bound stocks, gap-and-go on trending ones. */
    fun gapCandidates(f: Feat, i: Int): List<String> {
        val a = f.atr[i]; val c = f.s.c[i]
        if (!(a > 0) || f.sma20[i].isNaN() || f.sma50[i].isNaN()) return emptyList()
        val out = ArrayList<String>(2)
        if (a / c * 100 < 2.5 && Math.abs(c - f.sma20[i]) < a) out.add("gapfade")
        if (c > f.sma20[i] && f.sma20[i] > f.sma50[i]) out.add("gapgo")
        return out
    }

    /**
     * What a swing call did, on adjusted daily bars: bought at the open of the first bar after [sig], stop / target in % of
     * the entry, else sold at the close of day [days]. When one bar touched both, the stop counts. Costs are taken off.
     */
    fun follow(s: Series, sig: Int, c: CallLog) {
        val e = sig + 1
        if (e >= s.n || !(s.o[e] > 0)) { c.status = "WAIT"; return }
        val en = s.o[e]; val st = en * (1 - c.stopPct / 100); val tg = en * (1 + c.tgtPct / 100)
        c.entry = en
        fun done(x: Double, k: Int, why: String) { c.status = why; c.exitDay = s.d[k]; c.pct = (x / en - 1 - COST_SWING) * 100 }
        for (k in e until minOf(s.n, e + c.days)) {
            if (k > e && s.o[k] <= st) return done(s.o[k], k, "STOP")
            if (k > e && s.o[k] >= tg) return done(s.o[k], k, "TARGET")
            if (s.l[k] <= st) return done(st, k, "STOP")
            if (s.h[k] >= tg) return done(tg, k, "TARGET")
        }
        if (e + c.days <= s.n) return done(s.c[e + c.days - 1], e + c.days - 1, "TIME")
        c.status = "OPEN"; c.exitDay = 0; c.pct = (s.c[s.n - 1] / en - 1 - COST_SWING) * 100
    }

    /** Risk-adjusted momentum of bar [i]: (6-month gain ÷ volatility, 12-month gain ÷ volatility), both skipping the last month. */
    fun ram(c: DoubleArray, i: Int): DoubleArray {
        val out = doubleArrayOf(Double.NaN, Double.NaN)
        if (i < 126) return out
        var m = 0.0; for (k in i - 59..i) { if (!(c[k] > 0) || !(c[k - 1] > 0)) return out; m += Math.log(c[k] / c[k - 1]) }; m /= 60
        var q = 0.0; for (k in i - 59..i) { val d = Math.log(c[k] / c[k - 1]) - m; q += d * d }
        val sd = Math.sqrt(q / 59); if (!(sd > 0)) return out
        if (c[i - 126] > 0) out[0] = (c[i - 21] / c[i - 126] - 1) / sd
        if (i >= 252 && c[i - 252] > 0) out[1] = (c[i - 21] / c[i - 252] - 1) / sd
        return out
    }

    /** New swing setups on bar [i]: (rule, stop distance, target distance, max days, plain trigger text). */
    fun swingSignals(f: Feat, i: Int, rs: Double): List<Sig> {
        val s = f.s; val out = ArrayList<Sig>(2)
        val a = f.atr[i]; val c = s.c[i]; val h = s.h[i]; val l = s.l[i]; val rng = h - l
        if (!(a > 0) || f.sma50[i].isNaN() || !(f.vavg[i] > 0) || i < 1) return out
        val vx = s.v[i] / f.vavg[i]; val pos = if (rng > 0) (c - l) / rng else 0.5
        // 55-day breakout on volume
        val h55 = f.hi55[i]
        if (!h55.isNaN() && c > h55 && vx >= 1.5 && c > f.sma50[i] && pos >= 0.7) out.add(Sig("brk", "BUY", c, 2 * a, 4 * a, "20", 1.0))
        // Darvas / tight base breakout
        val bh = f.box15h[i]; val bl = f.box15l[i]; val y52 = f.hi252[i]
        if (!bh.isNaN() && !bl.isNaN() && !f.sma200[i].isNaN() && f.sma50[i] > f.sma200[i] && bh - bl <= 3.5 * a && c > bh && vx >= 1.3 && !y52.isNaN() && c >= 0.75 * y52) {
            val sd = minOf(c - bl, 3 * a)
            if (sd > 0.3 * a) out.add(Sig("darvas", "BUY", c, sd, 2 * sd, "20", 1.0))
        }
        // pullback to the 20-day average
        if (!f.sma200[i].isNaN() && f.sma20[i] > f.sma50[i] && f.sma50[i] > f.sma200[i] && !rs.isNaN() && rs >= 70 &&
            l <= f.sma20[i] * 1.005 && c > f.sma20[i] && c > s.o[i]) out.add(Sig("pb20", "BUY", c, 1.5 * a, 3 * a, "10", 1.0))
        // 52-week closing high on volume
        val c251 = f.chi251[i]
        if (!c251.isNaN() && c > c251 && vx >= 1.5) out.add(Sig("hi52", "BUY", c, 2.5 * a, 5 * a, "30", 1.0))
        // volume surge
        if (vx >= 3 && s.c[i - 1] > 0 && c / s.c[i - 1] - 1 >= 0.04 && pos >= 0.75 && c > f.sma50[i]) out.add(Sig("vols", "BUY", c, 2 * a, 4 * a, "15", 1.0))
        return out
    }

    // ------------------------------------------------------------------ whole run

    /**
     * Builds the next-session calls from adjusted daily series. [fno] = F&O underlyings; [index] = Nifty / Bank Nifty
     * levels of the last session (may be empty); [hol] = trading holidays; [proof] = intraday rules replayed on real
     * intraday bars (a rule without a passing proof never makes a call); [log] = published swing calls, updated in place.
     */
    fun build(stocks: List<MarketStock>, fno: Set<String>, index: List<IndexLevels>, hol: Set<Int>, builtAt: Long,
              proof: List<IntraProof> = emptyList(), log: MutableList<CallLog> = ArrayList()): NightData {
        val byRule = proof.groupBy { it.rule }; val bySide = proof.associateBy { it.rule + "|" + it.side }
        val stats = LinkedHashMap<String, RuleStat>()
        for ((id, nm, tx) in RULES) stats[id] = RuleStat(id, if (isSwing(id)) "swing" else "intraday", nm, tx).also { r ->
            val l = LONG[id]; val pf = byRule[id]
            if (l != null) { r.trades = l.n; r.winPct = l.win; r.avgR = l.r; r.avgPct = l.pct; r.pass = id in PASSED }
            else if (pf != null) {
                r.trades = pf.sumOf { it.n }
                if (r.trades > 0) { r.winPct = pf.sumOf { it.winPct * it.n } / r.trades; r.avgR = pf.sumOf { it.worstR * it.n } / r.trades }
                r.pass = pf.any { it.pass }
            }
        }
        val have = stocks.filter { it.s.n > 60 && FactorModel.isStock(it) }   // no ETFs / liquid or gold funds
        if (have.isEmpty()) return NightData(0, 0, builtAt, 0, 0, stats.values.toList(), emptyList(), index, emptyList())
        val count = HashMap<Int, Int>()
        for (x in have) count[x.s.lastDay()] = (count[x.s.lastDay()] ?: 0) + 1
        val asof = count.entries.maxWith(compareBy<Map.Entry<Int, Int>> { it.value }.thenBy { it.key }).key
        val forDay = Holidays.nextTradingDay(asof, hol)
        val feats = have.filter { it.s.lastDay() == asof && it.exch == Bhav.NSE && (it.series == "EQ" || it.series == "BE") }.map { Pair(it, Feat(it.s)) }

        // market proxy: equal-weight daily return of liquid stocks
        val days = java.util.TreeSet<Int>(); for ((_, f) in feats) for (k in 0 until f.n) days.add(f.s.d[k])
        val dayList = days.toIntArray(); val pos = HashMap<Int, Int>(); for ((k, d) in dayList.withIndex()) pos[d] = k
        val nd = dayList.size
        val sumR = DoubleArray(nd); val cntR = IntArray(nd)
        for ((_, f) in feats) for (k in 1 until f.n) {
            if (!(f.to20[k - 1] >= SWING_MIN_TURNOVER) || !(f.s.c[k - 1] >= MIN_PRICE)) continue
            val r = f.s.c[k] / f.s.c[k - 1] - 1; val p = pos[f.s.d[k]]!!
            sumR[p] += r.coerceIn(-0.3, 0.3); cntR[p]++
        }
        val mser = Series("MKT", nd); var lvl = 1000.0
        for (p in 0 until nd) { if (cntR[p] > 0) lvl *= 1 + sumR[p] / cntR[p]; mser.add(dayList[p], lvl, lvl, lvl, lvl, 1.0) }
        val mr = if (nd > 2) Feat(mser).rsi2[nd - 1] else Double.NaN

        // today's cross-section of swing-liquid stocks: 6-month strength, risk-adjusted momentum rank, breadth
        val liq = feats.filter { (_, f) -> val i = f.n - 1; f.s.c[i] >= MIN_PRICE && f.to20[i] >= SWING_MIN_TURNOVER && f.atr[i] > 0 }
        val rsP = FactorModel.ranks(DoubleArray(liq.size) { liq[it].second.r126[liq[it].second.n - 1] })
        val rm = liq.map { (_, f) -> ram(f.s.c, f.n - 1) }
        val p6 = FactorModel.ranks(DoubleArray(liq.size) { rm[it][0] }); val p12 = FactorModel.ranks(DoubleArray(liq.size) { if (rm[it][0].isNaN()) Double.NaN else rm[it][1] })
        val lead = liq.indices.filter { !p6[it].isNaN() }.sortedWith(compareByDescending<Int> { p6[it] + (if (p12[it].isNaN()) 0.5 else p12[it]) }.thenBy { liq[it].first.sym })
        val leadRank = IntArray(liq.size); for ((k, j) in lead.withIndex()) leadRank[j] = k + 1
        val with50 = liq.filter { (_, f) -> !f.sma50[f.n - 1].isNaN() }
        val breadth = if (with50.size >= 20) with50.count { (_, f) -> f.s.c[f.n - 1] > f.sma50[f.n - 1] }.toDouble() / with50.size else Double.NaN

        val out = ArrayList<NightSetup>(); val key = java.util.IdentityHashMap<NightSetup, Double>()
        fun add(ns: NightSetup, order: Double, hc: Boolean = false, why: String = "") {
            val st = stats[ns.rule]!!
            if (st.kind == "swing") { ns.ok = st.pass; ns.conv = st.avgR; ns.convWin = st.winPct; ns.convN = st.trades }
            else {
                val sides = if (ns.side == "IF GAP") byRule[ns.rule] ?: emptyList() else listOfNotNull(bySide[ns.rule + "|" + ns.side])
                val n = sides.sumOf { it.n }
                ns.ok = sides.isNotEmpty() && sides.all { it.pass }
                ns.conv = if (n > 0) sides.sumOf { it.worstR * it.n } / n else Double.NaN
                ns.convWin = if (n > 0) sides.sumOf { it.winPct * it.n } / n else Double.NaN; ns.convN = n
            }
            ns.hc = ns.ok && hc; ns.why = why
            out.add(ns); key[ns] = order
        }
        for ((x, f) in feats) {
            val s = f.s; val i = s.n - 1
            if (!(s.c[i] >= MIN_PRICE && f.to20[i] >= MIN_TURNOVER)) continue
            for (sg in stopSignals(f, i)) add(setup(x, sg, fno), -f.to20[i])
            val pdc = s.c[i]; val a = f.atr[i]; val gc = gapCandidates(f, i)
            if ("gapfade" in gc) {
                val lo = tick(pdc * 1.003); val hi = tick(pdc * 1.01)
                add(NightSetup(x.sym, x.name, "gapfade", "intraday", "IF GAP", tick(pdc), 0.0, tick(pdc), "15:15", qty(pdc * 1.006, pdc * 1.012), 0.0, x.sym in fno,
                    "If it opens ₹${fmt(lo)}–₹${fmt(hi)} (0.3–1% up): sell at 9:30, target ₹${fmt(tick(pdc))}, stop = open + gap. If it opens 0.3–1% down: buy, target ₹${fmt(tick(pdc))}.", 0.0), -f.to20[i])
            }
            if ("gapgo" in gc && a > 0) {
                val gmin = tick(maxOf(pdc * 1.015, s.h[i] + 0.05))
                add(NightSetup(x.sym, x.name, "gapgo", "intraday", "IF GAP", gmin, 0.0, 0.0, "15:15", qty(gmin + 0.1 * a, gmin - 0.3 * a), r2(0.4 * a), x.sym in fno,
                    "If it opens at or above ₹${fmt(gmin)}: buy above open + ₹${fmt(r2(0.1 * a))} after 9:30, stop open − ₹${fmt(r2(0.3 * a))}, target 2R, exit 15:15.", 0.0), -f.to20[i])
            }
        }
        for ((k, xf) in liq.withIndex()) {
            val (x, f) = xf; val s = f.s; val i = s.n - 1; val c = s.c[i]; val a = f.atr[i]; val rs2 = f.rsi2[i]
            val rs = if (rsP[k].isNaN()) Double.NaN else rsP[k] * 100
            fun swing(rule: String, stopD: Double, tgtD: Double, d: Int, exit: String, frac: Double, hc: Boolean, order: Double, why: String) {
                val st = tick(c - stopD); val tg = if (tgtD.isNaN()) 0.0 else tick(c + tgtD)
                if (!(st > 0)) return
                val q = qty(c, st, frac)
                add(NightSetup(x.sym, x.name, rule, "swing", "BUY", tick(c), st, tg, exit, q, r2(q * (c - st)), x.sym in fno,
                    "Buy at the open (near ₹${fmt(tick(c))})" + if (frac < 1) ", half size" else "", 0.0), order, hc, why)
            }
            if (!rs2.isNaN()) {
                val above200 = !f.sma200[i].isNaN() && c > f.sma200[i]
                val wide = { rule: String, hc: Boolean, why: String -> swing(rule, SW_STOP_ATR * a, SW_TGT_ATR * a, SW_DAYS, "max $SW_DAYS days", 1.0, hc, rs2, why) }
                if (breadth < 0.25 && above200 && rs2 < 10 && rs > 50) wide("bwash", true, "strong stock in a market sell-off")
                if (mr <= 10 && rs >= 80 && above200 && rs2 <= 5) wide("washout", true, "strong stock on a sharp market dip")
                if (leadRank[k] in 1..LEADERS && !f.sma50[i].isNaN() && c > f.sma50[i] && rs2 < 20) wide("leadip", rs2 < 10, "momentum rank ${leadRank[k]} of ${lead.size}")
                if (mr <= 5 && above200 && rs2 <= 2) swing("quick", 3 * a, Double.NaN, 5, "max 5 days or RSI(2) > 70", 1.0, false, rs2, "")
                if (mr > 10 && rs >= 90 && above200 && rs2 <= 1) swing("daily", 3 * a, Double.NaN, 5, "max 5 days or RSI(2) > 70", 0.5, false, rs2, "")
            }
            for (sg in swingSignals(f, i, rs)) swing(sg.rule, sg.stop, sg.target, sg.cond.toInt(), "max ${sg.cond} days", 1.0, false, if (rs.isNaN()) 0.0 else -rs, "")
        }
        // passing rules first, best tested record first; inside a rule the order that was tested (deepest dip first)
        val order = compareByDescending<NightSetup> { it.ok }.thenByDescending { if (it.conv.isNaN()) -9.0 else it.conv }.thenBy { it.rule }.thenBy { key[it] ?: 0.0 }.thenBy { it.sym }
        fun cap(xs: List<NightSetup>, per: Int, total: Int): List<NightSetup> {
            val cnt = HashMap<String, Int>()
            return xs.sortedWith(order).filter { val k = cnt[it.rule] ?: 0; cnt[it.rule] = k + 1; k < per }.take(total)
        }
        val swing = cap(out.filter { isSwing(it.rule) }, MAX_PER_SWING_RULE, MAX_SWING)
        val intra = cap(out.filter { !isSwing(it.rule) }, MAX_PER_RULE, MAX_SETUPS)

        // live record: follow every published call on real bars, then log tonight's (one open call per stock)
        val ser = HashMap<String, Series>(); for ((x, f) in feats) ser[x.sym] = f.s
        for (c in log) { if (c.closed) continue; val s = ser[c.sym] ?: continue; var k = s.n - 1; while (k >= 0 && s.d[k] > c.asof) k--; if (k >= 0) follow(s, k, c) }
        val busy = log.filter { !it.closed }.map { it.sym }.toHashSet()
        for (x in swing) if (x.ok && x.trigger > 0 && busy.add(x.sym))
            log.add(CallLog(asof, x.sym, x.rule, r2((1 - x.stop / x.trigger) * 100), r2((x.target / x.trigger - 1) * 100), SW_DAYS))
        val done = log.filter { it.closed }
        val notes = listOf(
            "Swing rules: tested on 2012–2026 NSE daily prices including delisted stocks; buy at the next open, 0.25% costs, the stop counted first when a day touched both. The figure shown is the weaker of two halves.",
            "Intraday rules: replayed on real intraday bars" + (if (proof.isEmpty()) " (no result file yet, so none may make a call)." else ", stop counted first when the path inside a bar is unknown, 0.15% costs and slippage. Only a rule that makes money there may make a call."),
            "Market tonight: " + (if (breadth.isNaN()) "breadth not available" else "${Math.round(breadth * 100)}% of liquid stocks above their 50-day average") + (if (mr.isNaN()) "" else ", market RSI(2) ${Math.round(mr)}") + "."
        )
        return NightData(asof, forDay, builtAt, nd, feats.size, stats.values.toList(), intra + swing, index, notes,
            done.size, done.count { it.pct > 0 }, if (done.isEmpty()) 0.0 else done.map { it.pct }.average(), log.count { it.status == "OPEN" }, log.minOfOrNull { it.asof } ?: 0)
    }

    // ------------------------------------------------------------------ side files (server)

    /** data/intraday_proof.csv: RULE,SIDE,N,WIN,WORST_R,BEST_R,PASS,... */
    fun parseProof(text: String?): List<IntraProof> {
        val out = ArrayList<IntraProof>()
        for (l in (text ?: return out).split('\n')) {
            val r = l.trim().split(','); if (r.size < 7 || r[0] == "RULE" || r[0].startsWith("#")) continue
            out.add(IntraProof(r[0], r[1], r[2].toIntOrNull() ?: continue, r[3].toDoubleOrNull() ?: continue, r[4].toDoubleOrNull() ?: continue, r[5].toDoubleOrNull() ?: continue, r[6] == "1"))
        }
        return out
    }

    private const val LOG_HEAD = "ASOF,SYMBOL,RULE,STOP_PCT,TARGET_PCT,DAYS,STATUS,ENTRY,EXIT_DAY,PCT"
    fun encodeLog(log: List<CallLog>): String = LOG_HEAD + "\n" + log.joinToString("") { c ->
        listOf(iso(c.asof), c.sym, c.rule, c.stopPct, c.tgtPct, c.days, c.status, if (c.entry.isNaN()) "" else r2(c.entry), if (c.exitDay > 0) iso(c.exitDay) else "", if (c.pct.isNaN()) "" else r2(c.pct)).joinToString(",") + "\n" }
    fun parseLog(text: String?): MutableList<CallLog> {
        val out = ArrayList<CallLog>()
        for (l in (text ?: return out).split('\n').drop(1)) {
            val r = l.trim().split(','); if (r.size < 10) continue
            out.add(CallLog(Bhav.parseDay(r[0]), r[1], r[2], r[3].toDoubleOrNull() ?: continue, r[4].toDoubleOrNull() ?: continue, r[5].toIntOrNull() ?: continue, r[6],
                r[7].toDoubleOrNull() ?: Double.NaN, if (r[8].isEmpty()) 0 else Bhav.parseDay(r[8]), r[9].toDoubleOrNull() ?: Double.NaN))
        }
        return out
    }

    private fun setup(x: MarketStock, sg: Sig, fno: Set<String>): NightSetup {
        val q = qty(sg.trigger, sg.stop, sg.frac)
        return NightSetup(x.sym, x.name, sg.rule, "intraday", sg.side, sg.trigger, sg.stop, sg.target, "15:15", q, r2(q * Math.abs(sg.trigger - sg.stop)), x.sym in fno,
            "After 9:30: ${sg.cond}, stop ₹${fmt(sg.stop)}, target ₹${fmt(sg.target)}, exit 15:15", 0.0)
    }

    fun fmt(x: Double): String = if (x >= 1000) indian(Math.round(x)) else String.format(java.util.Locale.US, "%.2f", x)
    private fun indian(v: Long): String {
        val s = v.toString(); if (s.length <= 3) return s
        val last3 = s.takeLast(3); var rest = s.dropLast(3); val parts = ArrayList<String>()
        while (rest.length > 2) { parts.add(0, rest.takeLast(2)); rest = rest.dropLast(2) }
        if (rest.isNotEmpty()) parts.add(0, rest)
        return parts.joinToString(",") + "," + last3
    }

    /** F&O underlyings from data/fo_lots.csv (second column), indices excluded. */
    fun fnoSymbols(text: String?): Set<String> {
        val out = HashSet<String>()
        try { for (l in (text ?: return out).split('\n').drop(1)) { val c = l.split(','); val s = c.getOrNull(1)?.trim()?.uppercase() ?: continue; if (s.isNotEmpty() && s != "SYMBOL" && !s.contains("NIFTY") && s != "SENSEX" && s != "BANKEX") out.add(s) } } catch (t: Throwable) {}
        return out
    }

    /** Nifty 50 / Nifty Bank levels from NSE ind_close_all_DDMMYYYY.csv. */
    fun indexLevels(text: String?): List<IndexLevels> {
        val out = ArrayList<IndexLevels>()
        try {
            val lines = (text ?: return out).split('\n')
            val h = StockList.splitCsv(lines[0]).map { it.trim().uppercase() }
            val ni = h.indexOf("INDEX NAME"); val hi = h.indexOf("HIGH INDEX VALUE"); val lo = h.indexOf("LOW INDEX VALUE"); val ci = h.indexOf("CLOSING INDEX VALUE")
            if (ni < 0 || hi < 0 || lo < 0 || ci < 0) return out
            val want = linkedMapOf("NIFTY 50" to "NIFTY", "NIFTY BANK" to "BANKNIFTY")
            val got = HashMap<String, IndexLevels>()
            for (l in lines.drop(1)) {
                val r = StockList.splitCsv(l.trimEnd('\r'))
                val nm = want[r.getOrNull(ni)?.trim()?.uppercase() ?: continue] ?: continue
                val H = r.getOrNull(hi)?.trim()?.replace(",", "")?.toDoubleOrNull() ?: continue
                val L = r.getOrNull(lo)?.trim()?.replace(",", "")?.toDoubleOrNull() ?: continue
                val C = r.getOrNull(ci)?.trim()?.replace(",", "")?.toDoubleOrNull() ?: continue
                if (H > 0 && L > 0 && C > 0 && H >= L) got[nm] = IndexLevels(nm, H, L, C)
            }
            for (k in want.values) got[k]?.let { out.add(it) }
        } catch (t: Throwable) {}
        return out
    }

    // ------------------------------------------------------------------ file format

    private fun q(s: String): String = if (s.contains(',') || s.contains('"') || s.contains('\n')) "\"" + s.replace("\n", " ").replace("\"", "\"\"") + "\"" else s
    private fun iso(d: Int) = if (d > 0) java.time.LocalDate.ofEpochDay(d.toLong()).toString() else ""
    val COLS = listOf("RANK", "SYMBOL", "NAME", "RULE", "KIND", "SIDE", "TRIGGER", "STOP", "TARGET", "EXIT", "QTY", "RISK_RS", "FNO", "WHEN")
    /** optional columns (older files lack them): conviction of the setup's group */
    val COLS_X = listOf("CONV", "CONV_WIN", "CONV_N", "HC", "WHY", "OK")

    fun encode(d: NightData): String {
        val sb = StringBuilder()
        sb.append(MAGIC).append(",v=").append(VERSION).append(",asof=").append(iso(d.asof)).append(",for=").append(iso(d.forDay))
            .append(",builtAt=").append(d.builtAt).append(",sessions=").append(d.sessions).append(",stocks=").append(d.stocks)
            .append(",capital=").append(CAPITAL.toLong()).append(",riskPct=").append(RISK_PCT)
            .append(",live=").append("${d.liveClosed}:${d.liveWins}:${r2(d.liveAvg)}:${d.liveOpen}:${if (d.liveSince > 0) iso(d.liveSince) else ""}").append('\n')
        for (r in d.rules) sb.append("#RULE,").append(r.id).append(',').append(r.kind).append(',').append(r.trades).append(',').append(r2(r.winPct))
            .append(',').append(Math.round(r.avgR * 1000) / 1000.0).append(',').append(r2(r.avgR * r.trades)).append(',').append(r.status).append(',').append(q(r.name)).append(',').append(q(r.text)).append(',').append(if (r.avgPct.isNaN()) "" else r2(r.avgPct).toString()).append('\n')
        for (x in d.index) sb.append("#INDEX,").append(x.name).append(',').append(listOf(x.pdh, x.pdl, x.pdc, x.pivot, x.bc, x.tc, x.r1, x.s1, x.r2, x.s2).joinToString(",") { r2(it).toString() })
            .append(',').append(Math.round(x.cprPct * 1000) / 1000.0).append('\n')
        for (n in d.notes) sb.append("#NOTE,").append(q(n)).append('\n')
        sb.append((COLS + COLS_X).joinToString(",")).append('\n')
        for ((k, x) in d.setups.withIndex()) sb.append(listOf((k + 1).toString(), x.sym, q(x.name), x.rule, x.kind, x.side, r2(x.trigger).toString(), r2(x.stop).toString(), r2(x.target).toString(),
            q(x.exit), x.qty.toString(), r2(x.riskRs).toString(), if (x.fno) "1" else "0", q(x.cond),
            if (x.conv.isNaN()) "" else (Math.round(x.conv * 1000) / 1000.0).toString(), if (x.convWin.isNaN()) "" else r2(x.convWin).toString(), x.convN.toString(), if (x.hc) "1" else "0", q(x.why), if (x.ok) "1" else "0").joinToString(",")).append('\n')
        return sb.toString()
    }

    /** Parses intraday.csv; null when it is not one. Never throws. */
    fun parse(text: String?): NightData? {
        try {
            if (text == null || !text.startsWith(MAGIC)) return null
            val lines = text.split('\n').map { it.trimEnd('\r') }
            val meta = HashMap<String, String>()
            for (kv in lines[0].split(',').drop(1)) { val k = kv.indexOf('='); if (k > 0) meta[kv.substring(0, k)] = kv.substring(k + 1) }
            if ((meta["v"]?.toIntOrNull() ?: 0) != VERSION) return null
            val asof = Bhav.parseDay(meta["asof"]); val forDay = Bhav.parseDay(meta["for"])
            if (asof <= 0 || forDay <= asof) return null
            val rules = ArrayList<RuleStat>(); val index = ArrayList<IndexLevels>(); val notes = ArrayList<String>(); val setups = ArrayList<NightSetup>()
            var ix: Map<String, Int>? = null
            for (l in lines.drop(1)) {
                if (l.isBlank()) continue
                val r = StockList.splitCsv(l)
                when {
                    l.startsWith("#RULE,") -> {
                        val st = RuleStat(r[1], r[2], r.getOrElse(8) { r[1] }, r.getOrElse(9) { "" })
                        st.trades = r[3].toIntOrNull() ?: 0
                        st.winPct = r[4].toDoubleOrNull() ?: 0.0
                        st.avgR = r[5].toDoubleOrNull() ?: 0.0
                        st.pass = r.getOrNull(7) == "TESTED+"
                        st.avgPct = r.getOrNull(10)?.toDoubleOrNull() ?: Double.NaN
                        rules.add(st)
                    }
                    l.startsWith("#INDEX,") -> { val v = r.drop(2).map { it.toDoubleOrNull() ?: 0.0 }; if (v.size >= 3 && v[0] > 0) index.add(IndexLevels(r[1], v[0], v[1], v[2])) }
                    l.startsWith("#NOTE,") -> notes.add(r.getOrElse(1) { "" })
                    l.startsWith("#") -> {}
                    ix == null -> { val m = HashMap<String, Int>(); for ((k, h) in r.withIndex()) m[h.trim()] = k; if (!COLS.all { m.containsKey(it) }) return null; ix = m }
                    else -> {
                        val m = ix!!
                        fun s(c: String) = r.getOrNull(m[c]!!)?.trim() ?: ""
                        fun d(c: String) = s(c).toDoubleOrNull() ?: 0.0
                        val sym = s("SYMBOL").uppercase(); if (sym.isEmpty() || sym.length > 25) continue
                        setups.add(NightSetup(sym, s("NAME").ifEmpty { sym }, s("RULE"), s("KIND"), s("SIDE"), d("TRIGGER"), d("STOP"), d("TARGET"), s("EXIT"),
                            s("QTY").toIntOrNull() ?: 0, d("RISK_RS"), s("FNO") == "1", s("WHEN"), 0.0).also { ns ->
                            fun o(c: String) = m[c]?.let { r.getOrNull(it)?.trim() } ?: ""
                            ns.conv = o("CONV").toDoubleOrNull() ?: Double.NaN; ns.convWin = o("CONV_WIN").toDoubleOrNull() ?: Double.NaN
                            ns.convN = o("CONV_N").toIntOrNull() ?: 0; ns.hc = o("HC") == "1"; ns.why = o("WHY"); ns.ok = o("OK") == "1"
                        })
                    }
                }
            }
            if (ix == null) return null
            val lv = (meta["live"] ?: "").split(':')
            return NightData(asof, forDay, meta["builtAt"]?.toLongOrNull() ?: 0L, meta["sessions"]?.toIntOrNull() ?: 0, meta["stocks"]?.toIntOrNull() ?: 0, rules, setups, index, notes,
                lv.getOrNull(0)?.toIntOrNull() ?: 0, lv.getOrNull(1)?.toIntOrNull() ?: 0, lv.getOrNull(2)?.toDoubleOrNull() ?: 0.0, lv.getOrNull(3)?.toIntOrNull() ?: 0, lv.getOrNull(4)?.let { if (it.isEmpty()) 0 else Bhav.parseDay(it) } ?: 0)
        } catch (t: Throwable) { return null }
    }

    /** JSON view for the "Tomorrow" card. */
    fun view(d: NightData?, now: Long, notifiedFor: Int): Map<String, Any?> {
        if (d == null) return linkedMapOf("ok" to true, "none" to true, "nextHoliday" to nextHoliday(Clock.epochDay(now)))
        val today = Clock.epochDay(now)
        val names = HashMap<String, RuleStat>(); for (r in d.rules) names[r.id] = r
        return linkedMapOf("ok" to true, "none" to false, "asof" to iso(d.asof), "forDay" to iso(d.forDay), "forLabel" to Clock.dayLabel(d.forDay),
            "forMs" to Clock.msAt(d.forDay, Clock.OPEN_MIN), "isToday" to (d.forDay == today), "stale" to (d.forDay < today),
            "builtAt" to d.builtAt, "sessions" to d.sessions, "stocks" to d.stocks, "notified" to (notifiedFor >= d.forDay), "capital" to CAPITAL, "riskPct" to RISK_PCT,
            "rules" to d.rules.map { linkedMapOf("id" to it.id, "kind" to it.kind, "name" to it.name, "text" to it.text, "trades" to it.trades, "winPct" to r2(it.winPct), "avgR" to Math.round(it.avgR * 100) / 100.0, "avgPct" to (if (it.avgPct.isNaN()) null else it.avgPct), "status" to it.status) },
            "setups" to d.setups.map { x -> linkedMapOf("sym" to x.sym, "name" to x.name, "rule" to x.rule, "ruleName" to (names[x.rule]?.name ?: x.rule), "kind" to x.kind, "side" to x.side,
                "trigger" to x.trigger, "stop" to x.stop, "target" to x.target, "exit" to x.exit, "qty" to x.qty, "riskRs" to x.riskRs, "fno" to x.fno, "when" to x.cond,
                "winPct" to r2(if (x.convN > 0) x.convWin else names[x.rule]?.winPct ?: 0.0), "avgR" to Math.round((if (x.convN > 0) x.conv else names[x.rule]?.avgR ?: 0.0) * 100) / 100.0,
                "trades" to (if (x.convN > 0) x.convN else names[x.rule]?.trades ?: 0), "hc" to x.hc, "why" to x.why, "ok" to x.ok, "group" to (x.convN > 0)) },
            "live" to (if (d.liveSince > 0) linkedMapOf("closed" to d.liveClosed, "wins" to d.liveWins, "avgPct" to r2(d.liveAvg), "open" to d.liveOpen, "since" to Clock.dayLabel(d.liveSince)) else null),
            "index" to d.index.map { linkedMapOf("name" to it.name, "pdh" to r2(it.pdh), "pdl" to r2(it.pdl), "pdc" to r2(it.pdc), "pivot" to r2(it.pivot), "bc" to r2(minOf(it.bc, it.tc)), "tc" to r2(maxOf(it.bc, it.tc)),
                "r1" to r2(it.r1), "s1" to r2(it.s1), "cprPct" to Math.round(it.cprPct * 1000) / 1000.0) },
            "notes" to d.notes, "nextHoliday" to nextHoliday(today))
    }

    private fun nextHoliday(today: Int): Map<String, Any?>? {
        val h = Holidays.all().filter { it >= today }.minOrNull() ?: return null
        return linkedMapOf("day" to iso(h), "label" to Clock.dayLabel(h), "name" to (Holidays.names[h] ?: ""))
    }

    fun calls(d: NightData): List<NightSetup> = d.setups.filter { it.ok && it.side == "BUY" }.distinctBy { it.sym }

    /** "Buy calls for Tue 2 Dec: 3" */
    fun title(d: NightData): String = "Buy calls for " + Clock.dayLabel(d.forDay) + ": " + (calls(d).size.takeIf { it > 0 } ?: "none")

    fun body(d: NightData): String {
        val c = calls(d)
        if (c.isEmpty()) return "No stock met a rule that has passed its test. Nothing to buy."
        return c.take(4).joinToString(" · ") { it.sym + " ~₹" + fmt(it.trigger) } + (if (c.size > 4) " · +${c.size - 4} more" else "") + ". Open Calls for stop and target."
    }
}

/**
 * Phone side. Owns its small state file (night.json): when intraday.csv was last fetched and which session was last
 * announced. All methods are called under SwingApp's lock (tick) except [view] (read-only snapshot).
 */
class NightDesk(private val p: Platform) {
    @Volatile var data: NightData? = null
        private set
    @Volatile var notifiedFor = 0
        private set
    private var fetchedAt = 0L
    private var loaded = false

    @Synchronized private fun load() {
        if (loaded) return
        loaded = true
        try {
            val m = Json.parseObject(p.read(STATE)) ?: emptyMap()
            notifiedFor = m.int("notifiedFor"); fetchedAt = m.long("fetchedAt")
        } catch (t: Throwable) {}
        try { Holidays.install(p.read(Holidays.FILE)) } catch (t: Throwable) {}
        try { data = NightCalls.parse(p.read(NightCalls.FILE)) } catch (t: Throwable) {}
    }
    private fun save() { try { p.write(STATE, Json.stringify(linkedMapOf("notifiedFor" to notifiedFor, "fetchedAt" to fetchedAt))) } catch (t: Throwable) {} }

    fun nextWake(now: Long): Long { load(); return NightCalls.nextWake(now, notifiedFor) }

    /** Downloads intraday.csv + holidays.json (at most every 20 minutes). True when a newer file was installed. */
    @Synchronized fun fetch(now: Long): Boolean {
        load()
        if (now - fetchedAt in 0 until FETCH_GAP_MS) return false
        fetchedAt = now; save()
        val r = try { p.httpGetAll(listOf(NightCalls.URL, Holidays.URL)) } catch (t: Throwable) { emptyList() }
        r.getOrNull(1)?.let { if (Holidays.install(it)) try { p.write(Holidays.FILE, it) } catch (t: Throwable) {} }
        val text = r.getOrNull(0) ?: return false
        val d = NightCalls.parse(text) ?: return false
        val cur = data
        if (cur != null && (d.asof < cur.asof || (d.asof == cur.asof && d.builtAt < cur.builtAt))) return false
        try { p.write(NightCalls.FILE, text) } catch (t: Throwable) {}
        data = d
        return true
    }

    /**
     * Evening step. Returns (title, body) when the notification is due now, else null. From 20:35 on a notify evening it
     * fetches until the file for the next session is there and announces it once from 22:00 on. If the file missed the
     * evening, it is announced before the open (08:40-09:14) instead.
     */
    @Synchronized fun step(now: Long): Pair<String, String>? {
        load()
        val day = Clock.epochDay(now); val min = Clock.minuteOfDay(now)
        if (min in NightCalls.MORNING_MIN..NightCalls.MORNING_END && Holidays.isTradingDay(day) && notifiedFor < day) {
            if ((data?.forDay ?: 0) < day) fetch(now)
            val m = data
            if (m != null && m.forDay == day) { notifiedFor = day; save(); return Pair(NightCalls.title(m), NightCalls.body(m)) }
            return null
        }
        if (!NightCalls.notifyEvening(day) || min < NightCalls.FETCH_MIN) return null
        val target = NightCalls.targetOf(day)
        if (notifiedFor >= target) return null
        if ((data?.forDay ?: 0) < target) fetch(now)
        if (min < NightCalls.NOTIFY_MIN) return null
        val d = data
        if (d != null && d.forDay == target) { notifiedFor = target; save(); return Pair(NightCalls.title(d), NightCalls.body(d)) }
        return null
    }

    /** Screen read: refreshes the file first (throttled to one download per 20 minutes), so it is there whenever the app opens. */
    fun view(now: Long, refresh: Boolean = true): Map<String, Any?> {
        if (refresh) try { fetch(now) } catch (t: Throwable) {}
        synchronized(this) { load(); return NightCalls.view(data, now, notifiedFor) }
    }

    companion object {
        const val STATE = "night.json"
        const val FETCH_GAP_MS = 20L * 60 * 1000
    }
}
