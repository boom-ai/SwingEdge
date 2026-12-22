package com.boomai.swingedge.coretest

import com.boomai.swingedge.core.*
import java.io.File

/** nightly-calls: holidays / next trading day, evening schedule, rule triggers and fills, csv round trip, phone desk, fixture back-test. */
object NightTests {
    fun all(): List<Pair<String, () -> Unit>> = listOf(
        "night-holidays" to ::holidays, "night-schedule" to ::schedule, "night-rules" to ::rules, "night-csv" to ::csv,
        "night-desk" to ::desk, "night-build" to ::buildSynthetic, "night-swing-rules" to ::swingRules, "night-follow" to ::follow, "night-proof" to ::proof).map { (n, f) -> n to { withHolidays(f) } }

    /** Real NSE holidays on for the body (the harness switches them off for the legacy synthetic-calendar simulations). */
    private fun withHolidays(f: () -> Unit) { val was = Holidays.enabled; Holidays.enabled = true; try { f() } finally { Holidays.enabled = was } }

    private fun day(y: Int, m: Int, d: Int) = java.time.LocalDate.of(y, m, d).toEpochDay().toInt()

    fun holidays() {
        val hol = Holidays.BUNDLED
        T.check(Holidays.isHoliday(day(2026, 11, 24), hol), "Guru Nanak Jayanti 24 Nov 2026 is a holiday")
        T.check(!Holidays.isTradingDay(day(2026, 12, 25), hol) && Holidays.isTradingDay(day(2026, 12, 24), hol), "Christmas closed, 24 Dec open")
        T.eq(Holidays.nextTradingDay(day(2026, 11, 23), hol), day(2026, 11, 25), "Mon 23 Nov -> Wed 25 Nov (Tue holiday)")
        T.eq(Holidays.nextTradingDay(day(2026, 12, 24), hol), day(2026, 12, 28), "Thu 24 Dec -> Mon 28 Dec (Fri holiday + weekend)")
        T.eq(Holidays.nextTradingDay(day(2026, 11, 27), hol), day(2026, 11, 30), "Fri 27 Nov -> Mon 30 Nov")
        T.eq(Holidays.nextTradingDay(day(2026, 11, 28), hol), day(2026, 11, 30), "Sat -> Mon")
        T.eq(Holidays.prevTradingDay(day(2026, 11, 25), hol), day(2026, 11, 23), "prev of Wed 25 Nov = Mon 23 Nov")
        T.eq(Holidays.nextTradingDay(day(2026, 3, 2), hol), day(2026, 3, 4), "Holi 3 Mar skipped")
        T.check(!Holidays.isHoliday(day(2026, 11, 8), hol), "a holiday on a Sunday is not a weekday holiday")
        // NSE API answer and our own format
        val api = """{"CM":[{"tradingDate":"26-Jan-2027","weekDay":"Tuesday","description":"Republic Day","Sr_no":1},{"tradingDate":"15-Aug-2027","description":"Independence Day (Sunday)"},{"tradingDate":"09-Mar-2027","description":"Holi"}],"FO":[{"tradingDate":"01-Jan-2027","description":"x"}]}"""
        val m = Holidays.parse(api)
        T.eq(m.keys.toList(), listOf(day(2027, 1, 26), day(2027, 3, 9)), "API: CM list, weekend dates dropped, FO ignored")
        T.eq(m[day(2027, 3, 9)], "Holi", "API description")
        val enc = Holidays.encode(m, "test", "now")
        T.eq(Holidays.parse(enc), m, "our holidays.json round trip")
        T.check(Holidays.parse("<html>Access denied</html>").isEmpty() && Holidays.parse(null).isEmpty() && Holidays.parse("{\"CM\":5}").isEmpty(), "garbage -> empty")
        val committed = Holidays.parse(File("data/holidays.json").readText())
        T.check(committed.size >= 16 && committed.keys.containsAll(Holidays.BUNDLED), "committed data/holidays.json holds the bundled list (${committed.size})")
        val before = Holidays.extra
        try {
            T.check(Holidays.install(api), "install")
            T.check(Holidays.isHoliday(day(2027, 3, 9)) && Holidays.isHoliday(day(2026, 11, 24)), "installed + bundled both count")
            T.check(!Holidays.install("junk"), "junk not installed")
            T.check(Holidays.isHoliday(day(2027, 3, 9)), "junk leaves the last good list")
        } finally { Holidays.extra = before }
        // market clock honours holidays
        T.check(!Clock.isMarketOpen(Clock.msAt(day(2026, 11, 24), 11 * 60)), "market closed on 24 Nov 2026 at 11:00")
        T.check(Clock.isMarketOpen(Clock.msAt(day(2026, 11, 25), 11 * 60)), "market open on 25 Nov 2026 at 11:00")
        T.eq(Clock.epochDay(Clock.nextWake(Clock.msAt(day(2026, 11, 23), 16 * 60))), day(2026, 11, 25), "scan wakes skip the holiday")
    }

    fun schedule() {
        val hol = Holidays.BUNDLED
        T.check(NightCalls.notifyEvening(day(2026, 11, 27), hol) && NightCalls.targetOf(day(2026, 11, 27)) == day(2026, 11, 30), "Fri 27 Nov evening announces Mon 30 Nov")
        T.check(!NightCalls.notifyEvening(day(2026, 11, 28), hol) && !NightCalls.notifyEvening(day(2026, 11, 29), hol), "no Sat/Sun notification")
        T.check(!NightCalls.notifyEvening(day(2026, 11, 23), hol), "Mon 23 Nov: tomorrow is a holiday -> skip")
        T.check(NightCalls.notifyEvening(day(2026, 11, 24), hol) && NightCalls.targetOf(day(2026, 11, 24)) == day(2026, 11, 25), "holiday evening Tue 24 Nov announces Wed 25")
        T.check(!NightCalls.notifyEvening(day(2026, 12, 24), hol) && NightCalls.notifyEvening(day(2026, 12, 25), hol), "Christmas Eve skipped; Christmas (Fri) evening announces Mon 28 Dec")
        T.check(NightCalls.notifyEvening(day(2026, 12, 1), hol), "ordinary Tue evening")
        val fri = day(2026, 11, 27)
        T.eq(NightCalls.nextWake(Clock.msAt(fri, 18 * 60), 0, hol), Clock.msAt(fri, NightCalls.FETCH_MIN), "Fri 18:00 -> 20:35 fetch")
        T.eq(NightCalls.nextWake(Clock.msAt(fri, NightCalls.FETCH_MIN), 0, hol), Clock.msAt(fri, 22 * 60), "after fetch -> 22:00")
        T.eq(NightCalls.nextWake(Clock.msAt(fri, 22 * 60), 0, hol), Clock.msAt(fri, 22 * 60 + 30), "22:00 not yet announced -> retry 22:30")
        T.eq(NightCalls.nextWake(Clock.msAt(fri, 22 * 60), day(2026, 11, 30), hol), Clock.msAt(day(2026, 11, 30), NightCalls.FETCH_MIN), "announced -> Mon 20:35")
        T.eq(NightCalls.nextWake(Clock.msAt(day(2026, 11, 28), 12 * 60), day(2026, 11, 30), hol), Clock.msAt(day(2026, 11, 30), NightCalls.FETCH_MIN), "weekend -> Mon evening")
        T.eq(NightCalls.nextWake(Clock.msAt(day(2026, 11, 23), 23 * 60 + 45), 0, hol), Clock.msAt(day(2026, 11, 24), NightCalls.FETCH_MIN), "Mon 23 Nov skipped; holiday evening wakes")
        T.eq(NightCalls.nextWake(Clock.msAt(fri, 23 * 60 + 31), 0, hol), Clock.msAt(day(2026, 11, 30), NightCalls.MORNING_MIN), "not announced on Friday -> Monday 08:40")
        T.eq(Clock.hhmm(Clock.minuteOfDay(Clock.msAt(fri, NightCalls.NOTIFY_MIN))), "22:00", "notify at 22:00 IST")
        T.eq(Clock.msAt(fri, NightCalls.NOTIFY_MIN), java.time.ZonedDateTime.of(2026, 11, 27, 22, 0, 0, 0, java.time.ZoneId.of("Asia/Kolkata")).toInstant().toEpochMilli(), "22:00 IST in epoch ms")
    }

    private fun series(bars: List<DoubleArray>, start: Int = day(2026, 1, 1)): Series {
        val s = Series("X", bars.size + 1); var d = start
        for (b in bars) { while (!Clock.isWeekday(d)) d++; s.add(d, b[0], b[1], b[2], b[3], if (b.size > 4) b[4] else 1e6); d++ }
        return s
    }

    fun rules() {
        // qty: ₹1,000 risk, capped by ₹1 lakh capital
        T.eq(NightCalls.qty(500.0, 490.0), 100, "risk 10 -> 100 shares")
        T.eq(NightCalls.qty(500.0, 499.0), 200, "capital cap 1,00,000 / 500")
        T.eq(NightCalls.qty(500.0, 480.0, 0.5), 25, "half size")
        T.eq(NightCalls.qty(500.0, 510.0), 100, "short side distance")
        T.eq(NightCalls.qty(0.0, 1.0), 0, "bad price -> 0")
        // NR7 / inside day / narrow CPR detection
        val base = ArrayList<DoubleArray>()
        var px = 100.0
        for (k in 0 until 60) { px *= 1.004; val w = 1.5 + (k % 4) * 0.3; base.add(doubleArrayOf(px - 0.5, px + w, px - w, px)) }
        val bars = base + listOf(doubleArrayOf(px, px + 0.6, px - 0.4, px + 0.3))
        val f = NightCalls.Feat(series(bars))
        val i = f.n - 1
        T.check(f.nr7(i) && f.inside(i), "last bar is NR7 and inside")
        T.check(!f.nr7(i - 1), "a normal bar is not NR7")
        val sigs = NightCalls.stopSignals(f, i)
        val n = sigs.firstOrNull { it.rule == "nr7id" }
        T.check(n != null && n.side == "BUY", "uptrend NR7ID -> buy-stop: ${sigs.map { it.rule + it.side }}")
        if (n != null) {
            T.check(n.trigger > bars.last()[1] && n.trigger - bars.last()[1] < 0.2, "trigger just above the high")
            T.near(n.stop, (bars.last()[1] + bars.last()[2]) / 2, 0.05, "stop at the midpoint")
            T.near(n.target - n.trigger, 2 * (n.trigger - n.stop), 0.06, "target 2R")
        }
        T.check(f.cprPct(i) < 0.15, "tight bar -> narrow CPR ${f.cprPct(i)}")
        T.check(f.rsi2[i] in 0.0..100.0 && f.atr[i] > 0 && !f.sma50[i].isNaN() && f.sma200[i].isNaN(), "feature arrays")
        T.near(f.sma50[i], Ind.sma(f.s.c, i, 50), 1e-9, "sma50 matches Ind.sma")
        T.near(f.rsi2[i], Ind.rsi(f.s.c, i, 2, 1000), 1e-6, "rsi2 matches Ind.rsi (Wilder)")
        // risk-adjusted momentum: a steady riser beats a wild one with the same gain; too short = NaN
        val calm = DoubleArray(260) { 100 * Math.pow(1.002, it.toDouble()) * (1 + (it % 2) * 0.001) }; val wild = DoubleArray(260) { 100 * Math.pow(1.002, it.toDouble()) * (1 + (it % 2) * 0.05) }
        val rc = NightCalls.ram(calm, 259); val rw = NightCalls.ram(wild, 259)
        T.check(rc[0] > rw[0] && rc[1] > rw[1] && rw[0] > 0, "steady gain scores higher")
        T.check(NightCalls.ram(calm, 100)[0].isNaN() && NightCalls.ram(calm, 200)[1].isNaN(), "short history = no 12-month value")
    }

    private fun sample(): NightData {
        val rs = NightCalls.RULES.map { (id, nm, tx) -> RuleStat(id, if (NightCalls.isSwing(id)) "swing" else "intraday", nm, tx) }
        rs[0].trades = 120; rs[0].winPct = 45.0; rs[0].avgR = 0.08; rs[0].avgPct = 1.7; rs[0].pass = true
        val ups = listOf(
            NightSetup("M&M", "Mahindra & Mahindra, Ltd", "nr7", "intraday", "BUY", 3125.5, 3101.0, 3174.5, "15:15", 40, 980.0, true, "After 9:30: buy above ₹3,126, stop ₹3,101", 0.0, ok = true),
            NightSetup("ITC", "ITC \"Ltd\"", "gapfade", "intraday", "IF GAP", 410.0, 0.0, 410.0, "15:15", 100, 0.0, false, "If it opens ₹411.25–₹414.10 (0.3–1% up): sell", 0.0))
        return NightData(day(2026, 11, 27), day(2026, 11, 30), 1795760813696L, 259, 3400, rs, ups, listOf(IndexLevels("NIFTY", 26310.0, 26100.0, 26250.0)), listOf("note, with comma"))
    }

    fun csv() {
        val d = sample()
        val text = NightCalls.encode(d)
        T.check(text.startsWith("#SWINGEDGE_INTRADAY,v=1,asof=2026-11-27,for=2026-11-30"), "header line")
        val p = NightCalls.parse(text)!!
        T.eq(p.asof, d.asof, "asof"); T.eq(p.forDay, d.forDay, "for"); T.eq(p.sessions, 259, "sessions"); T.eq(p.builtAt, d.builtAt, "builtAt")
        T.eq(p.setups.map { it.sym }, listOf("M&M", "ITC"), "symbols")
        T.eq(p.setups[0].name, "Mahindra & Mahindra, Ltd", "quoted name"); T.eq(p.setups[1].name, "ITC \"Ltd\"", "escaped quotes")
        T.eq(p.setups[0].trigger, 3125.5, "trigger"); T.eq(p.setups[0].qty, 40, "qty"); T.check(p.setups[0].fno && !p.setups[1].fno, "F&O flag")
        T.eq(p.rules.size, NightCalls.RULES.size, "all rules carried"); T.eq(p.rules[0].trades, 120, "rule trades"); T.near(p.rules[0].winPct, 45.0, 1e-9, "win%"); T.near(p.rules[0].avgR, 0.08, 1e-9, "avgR"); T.near(p.rules[0].avgPct, 1.7, 1e-9, "avg %"); T.check(p.rules[1].avgPct.isNaN(), "no average % published")
        T.eq(p.rules[0].status, "TESTED+", "status"); T.eq(p.rules[1].status, "FEW", "no trades -> FEW")
        T.eq(p.index.size, 1, "index row"); T.near(p.index[0].pivot, (26310.0 + 26100.0 + 26250.0) / 3, 1e-6, "pivot")
        T.eq(p.notes, listOf("note, with comma"), "notes")
        T.check(NightCalls.parse(null) == null && NightCalls.parse("404: Not Found") == null && NightCalls.parse(text.replace("v=1", "v=9")) == null, "garbage / other version rejected")
        T.check(NightCalls.parse(text.lines().take(12).joinToString("\n")) == null, "no column header -> rejected")
        T.check(NightCalls.parse(text.replace("for=2026-11-30", "for=2026-11-26")) == null, "for-date not after asof -> rejected")
        T.eq(NightCalls.title(p), "Buy calls for Mon 30 Nov: 1", "notification title")
        val v = NightCalls.view(p, Clock.msAt(day(2026, 11, 27), 22 * 60), 0)
        T.eq(v["forLabel"], "Mon 30 Nov", "view label"); T.eq((v["setups"] as List<*>).size, 2, "view setups"); T.eq(v["isToday"], false, "not today")
        T.check(Json.parseObject(Json.stringify(v)) != null, "view serialises")
        T.eq(NightCalls.view(null, 0L, 0)["none"], true, "no data view")
        T.eq(NightCalls.fnoSymbols("UNDERLYING ,SYMBOL ,DEC-26\nNIFTY 50 ,NIFTY ,65\nMAHINDRA ,M&M ,200\nRELIANCE INDUSTRIES ,RELIANCE ,500\n"), setOf("M&M", "RELIANCE"), "F&O list without indices")
        val il = NightCalls.indexLevels("Index Name,Index Date,Open Index Value,High Index Value,Low Index Value,Closing Index Value,Points Change\nNifty 50,27-11-2026,26200.1,26310.5,26100.25,26250.0,10\nNifty Bank,27-11-2026,59000,59400,58800,59210,5\nNifty IT,27-11-2026,1,2,1,2,0\n")
        T.eq(il.map { it.name }, listOf("NIFTY", "BANKNIFTY"), "index levels"); T.near(il[0].bc, (26310.5 + 26100.25) / 2, 1e-9, "BC")
        T.check(NightCalls.indexLevels("<html/>").isEmpty(), "bad index file")
        T.eq(NightCalls.fmt(3125.5), "3,126", "indian grouping"); T.eq(NightCalls.fmt(312550.0), "3,12,550", "lakh grouping"); T.eq(NightCalls.fmt(99.5), "99.50", "small price")
    }

    fun desk() {
        val p = FakePlatform()
        val fri = day(2026, 11, 27)
        val good = NightCalls.encode(sample())
        p.served[NightCalls.URL] = good
        p.served[Holidays.URL] = File("data/holidays.json").readText()
        val dk = NightDesk(p)
        p.setTime(fri, 19 * 60); T.check(dk.step(p.nowMs) == null && p.httpCalls == 0, "nothing before 20:35")
        T.eq(dk.nextWake(p.nowMs), Clock.msAt(fri, NightCalls.FETCH_MIN), "wake at 20:35")
        p.setTime(fri, NightCalls.FETCH_MIN); T.check(dk.step(p.nowMs) == null, "20:35: fetch only, no notification")
        T.check(dk.data?.forDay == day(2026, 11, 30) && p.files[NightCalls.FILE] == good, "file downloaded and saved")
        T.check(p.files[Holidays.FILE] != null, "holidays saved")
        p.setTime(fri, 22 * 60); val n = dk.step(p.nowMs)
        T.eq(n?.first, "Buy calls for Mon 30 Nov: 1", "22:00 notification")
        T.check(dk.step(p.nowMs + 60_000) == null, "posted once")
        T.eq(dk.nextWake(p.nowMs), Clock.msAt(day(2026, 11, 30), NightCalls.FETCH_MIN), "next wake: Monday evening")
        // reload from disk keeps the announced state (reboot)
        val dk2 = NightDesk(p)
        T.check(dk2.step(Clock.msAt(fri, 22 * 60 + 30)) == null, "after a restart the same evening: not posted again")
        T.eq(dk2.view(p.nowMs)["notified"], true, "view knows it was announced")
        // stale file at 22:00: retry until 23:30, then a quiet give-up
        val q = FakePlatform(); q.served[NightCalls.URL] = good.replace("for=2026-11-30", "for=2026-11-28").replace("asof=2026-11-27", "asof=2026-11-26")
        val dq = NightDesk(q); val mon = day(2026, 11, 30)
        q.setTime(mon, 22 * 60); T.check(dq.step(q.nowMs) == null, "old file: no announcement at 22:00")
        q.setTime(mon, 22 * 60 + 30); T.check(dq.step(q.nowMs) == null, "still old at 22:30")
        q.served[NightCalls.URL] = good.replace("for=2026-11-30", "for=2026-12-01").replace("asof=2026-11-27", "asof=2026-11-30")
        q.setTime(mon, 23 * 60); T.eq(dq.step(q.nowMs)?.first, "Buy calls for Tue 1 Dec: 1", "fresh file at 23:00 -> announced")
        val z = FakePlatform(); z.offline = true; val dz = NightDesk(z)
        z.setTime(mon, NightCalls.LAST_TRY_MIN); T.check(dz.step(z.nowMs) == null, "23:30 with nothing: quiet")
        val tue = day(2026, 12, 1)
        T.eq(dz.nextWake(z.nowMs), Clock.msAt(tue, NightCalls.MORNING_MIN), "missed evening -> wake before the open")
        z.offline = false; z.served[NightCalls.URL] = good.replace("for=2026-11-30", "for=2026-12-01").replace("asof=2026-11-27", "asof=2026-11-30")
        z.setTime(tue, NightCalls.MORNING_MIN); T.eq(dz.step(z.nowMs)?.first, "Buy calls for Tue 1 Dec: 1", "announced in the morning instead")
        T.check(dz.step(z.nowMs + 60_000) == null, "morning note posted once")
        z.setTime(day(2026, 11, 23), 22 * 60); T.check(NightDesk(FakePlatform()).step(z.nowMs) == null, "no notification on the evening before a holiday")
        // the app: tick at 22:00 posts through the brief channel, alarms include the evening wakes
        val ap = FakePlatform.standard(); ap.served[NightCalls.URL] = good
        val app = SwingApp(ap)
        ap.setTime(fri, 21 * 60); T.eq(app.nextWakeAt(), Clock.msAt(fri, 22 * 60), "app alarm at 22:00 on a notify evening")
        ap.setTime(fri, 22 * 60); app.tick("alarm")
        T.check(ap.notes.any { it.channel == "brief" && it.title.startsWith("Buy calls for Mon 30 Nov") }, "app posted the notification")
        val res = Json.parseObject(app.action("intraday", "{}"))
        T.check(res != null && (res["setups"] as? List<*>)?.size == 2, "intraday read action")
    }

    /** A synthetic market with enough liquid stocks and history for every code path of [NightCalls.build]. */
    fun buildSynthetic() {
        val rnd = java.util.Random(7)
        val stocks = ArrayList<MarketStock>()
        for (k in 0 until 60) {
            val s = Series("S$k", 300); var px = 200.0 + k; var d = day(2025, 9, 1)
            val drift = if (k % 3 == 0) -0.0008 else 0.0012
            for (b in 0 until 270) {
                while (!Holidays.isTradingDay(d)) d++
                val o = px * (1 + rnd.nextGaussian() * 0.006); val c = o * (1 + drift + rnd.nextGaussian() * 0.012)
                val h = maxOf(o, c) * (1 + Math.abs(rnd.nextGaussian()) * 0.006); val l = minOf(o, c) * (1 - Math.abs(rnd.nextGaussian()) * 0.006)
                s.add(d, o, h, l, c, 2e6); px = c; d++
            }
            stocks.add(MarketStock("S$k", Bhav.NSE, "", "", "EQ", "Stock $k", s, 0))
        }
        val log = ArrayList<CallLog>()
        val d = NightCalls.build(stocks, setOf("S1", "S2"), emptyList(), Holidays.BUNDLED, 1L, emptyList(), log)
        T.eq(d.forDay, Holidays.nextTradingDay(d.asof, Holidays.BUNDLED), "for = next trading day after asof")
        val intra = d.setups.filter { it.kind == "intraday" }; val sw = d.setups.filter { it.kind == "swing" }
        T.check(intra.isNotEmpty() && intra.none { it.ok || it.hc }, "no proof file: intraday setups are listed but never a call (${intra.size})")
        T.check(sw.all { it.ok == (it.rule in NightCalls.PASSED) && (!it.hc || it.ok) }, "only the passed swing rules make calls")
        val lead = sw.filter { it.rule == "leadip" }
        T.check(lead.isNotEmpty(), "leader dips found: ${sw.map { it.rule }.distinct()}")
        for (x in lead) { val f = NightCalls.Feat(stocks.first { it.sym == x.sym }.s); val i = f.n - 1; val c = f.s.c[i]
            T.check(f.rsi2[i] < 20 && c > f.sma50[i], "${x.sym}: a dip in an uptrend"); T.near(x.stop, c - 5 * f.atr[i], 0.06, "stop 5 ATR"); T.near(x.target, c + 8 * f.atr[i], 0.06, "target 8 ATR") }
        T.check(intra.size <= NightCalls.MAX_SETUPS && intra.groupBy { it.rule }.all { it.value.size <= NightCalls.MAX_PER_RULE } && sw.groupBy { it.rule }.all { it.value.size <= NightCalls.MAX_PER_SWING_RULE }, "caps")
        T.check(d.setups.filter { it.side == "BUY" || it.side == "SELL" }.all { it.riskRs <= 1000.0 + 1e-6 }, "size within ₹1,000 risk")
        T.eq(log.map { it.sym }.sorted(), NightCalls.calls(d).map { it.sym }.sorted(), "every call is logged once")
        val n0 = log.size; NightCalls.build(stocks, emptySet(), emptyList(), Holidays.BUNDLED, 2L, emptyList(), log); T.eq(log.size, n0, "a second run the same evening adds nothing")
        val back = NightCalls.parse(NightCalls.encode(d))!!
        T.check(back.setups.size == d.setups.size && back.setups.zip(d.setups).all { (a, b) -> a.ok == b.ok && a.hc == b.hc && a.convN == b.convN }, "calls survive the file round trip")
        // a passing proof switches exactly that rule and side on
        val pf = listOf(IntraProof("nr7", "BUY", 900, 48.0, 0.05, 0.2, true), IntraProof("nr7", "SELL", 900, 40.0, -0.2, 0.1, false), IntraProof("pdh", "BUY", 900, 40.0, -0.2, 0.1, false))
        val e = NightCalls.build(stocks, emptySet(), emptyList(), Holidays.BUNDLED, 1L, pf)
        T.check(e.setups.filter { it.kind == "intraday" }.all { it.ok == (it.rule == "nr7" && it.side == "BUY") }, "proof is per rule and side")
        T.check(e.rules.first { it.id == "pdh" }.status == "TESTED-" && e.rules.first { it.id == "leadip" }.status == "TESTED+", "status from the evidence")
    }

    /** a published call followed on real bars, and the log file round trip */
    fun follow() {
        fun call() = CallLog(0, "X", "leadip", 10.0, 16.0, 3)
        val flat = doubleArrayOf(100.0, 101.0, 99.0, 100.0)
        fun run(vararg b: DoubleArray): CallLog { val s = series(listOf(flat) + b); val c = call(); NightCalls.follow(s, 0, c); return c }
        T.eq(run().status, "WAIT", "no bar after the signal yet")
        T.eq(run(flat).status, "OPEN", "bought, still open")
        run(flat, doubleArrayOf(100.0, 117.0, 99.0, 110.0)).let { T.eq(it.status, "TARGET", "target"); T.near(it.pct, 15.75, 1e-9, "+16% less costs") }
        run(doubleArrayOf(100.0, 117.0, 89.0, 110.0)).let { T.eq(it.status, "STOP", "both touched: the stop counts"); T.near(it.pct, -10.25, 1e-9, "-10% less costs") }
        run(flat, doubleArrayOf(80.0, 82.0, 79.0, 81.0)).let { T.eq(it.status, "STOP", "gap below the stop"); T.near(it.pct, -20.25, 1e-9, "filled at the open, not at the stop") }
        run(flat, flat, doubleArrayOf(100.0, 105.0, 99.0, 104.0)).let { T.eq(it.status, "TIME", "last day: sold at the close"); T.near(it.pct, 3.75, 1e-9, "+4% less costs") }
        val a = run(flat, doubleArrayOf(100.0, 117.0, 99.0, 110.0)); val b = NightCalls.parseLog(NightCalls.encodeLog(listOf(a, call().also { it.status = "WAIT" })))
        T.check(b.size == 2 && b[0].status == "TARGET" && b[0].closed && Math.abs(b[0].pct - 15.75) < 1e-6 && b[0].exitDay == a.exitDay && b[1].pct.isNaN(), "log round trip")
        T.check(NightCalls.parseLog(null).isEmpty() && NightCalls.parseLog("404").isEmpty(), "no log file")
    }

    fun proof() {
        val p = NightCalls.parseProof(File("data/intraday_proof.csv").readText())
        T.check(p.size >= 10 && p.all { NightCalls.isSwing(it.rule).not() && it.n > 1000 && it.worstR <= it.bestR + 1e-9 }, "committed proof file parses (${p.size} rows)")
        T.check(NightCalls.RULES.map { it.first }.filter { !NightCalls.isSwing(it) }.all { r -> p.any { it.rule == r } }, "every intraday rule was replayed")
        T.check(NightCalls.parseProof(null).isEmpty() && NightCalls.parseProof("404: Not Found").isEmpty(), "no file = no proof")
        T.check(NightCalls.RULES.map { it.first }.filter { NightCalls.isSwing(it) }.all { it in NightCalls.LONG }, "every swing rule has a long-test record")
    }

    /** 260 days of a slow uptrend, a 15-day tight box, then a high-volume close above the box and the 55-day high. */
    fun swingRules() {
        val s = Series("TST", 300); var d = day(2026, 1, 1); var p = 100.0
        for (k in 0 until 240) { while (!Clock.isWeekday(d)) d++; p *= 1.002; s.add(d, p, p * 1.01, p * 0.99, p, 1e5); d++ }
        val top = p * 1.012
        for (k in 0 until 15) { while (!Clock.isWeekday(d)) d++; s.add(d, p, top, p * 0.99, p * (1 + (k % 3 - 1) * 0.002), 1e5); d++ }
        while (!Clock.isWeekday(d)) d++
        val c = top * 1.03; s.add(d, top, c * 1.002, top * 0.998, c, 4e5)
        val f = NightCalls.Feat(s); val i = s.n - 1
        val ids = NightCalls.swingSignals(f, i, 85.0).map { it.rule }
        T.check("brk" in ids, "55-day breakout on volume fires: $ids")
        T.check("darvas" in ids, "tight-box (Darvas) breakout fires: $ids")
        T.check("hi52" !in ids || f.chi251[i] < c, "52-week high only when the close beats the prior 251 closes")
        T.check("vols" in ids, "4x volume, +3% close in the top of the range = volume surge: $ids")
        val dv = NightCalls.swingSignals(f, i, 85.0).first { it.rule == "darvas" }
        T.check(dv.stop > 0 && dv.target == 2 * dv.stop && dv.stop <= 3 * f.atr[i] + 1e-9, "Darvas stop at the box bottom capped at 3 ATR, target 2R")
        T.check(NightCalls.swingSignals(f, i - 3, 85.0).none { it.rule == "brk" || it.rule == "darvas" }, "no breakout inside the box")
        T.check(NightCalls.priorMax(doubleArrayOf(1.0, 5.0, 2.0, 3.0, 1.0), 5, 2).drop(2).toList() == listOf(5.0, 5.0, 3.0), "priorMax excludes the current bar")
    }
}
