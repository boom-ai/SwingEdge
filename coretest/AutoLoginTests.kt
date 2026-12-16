package com.boomai.swingedge.coretest

import com.boomai.swingedge.core.*

/** m.Stock daily auto-login with an on-phone TOTP (Totp.kt). */
object AutoLoginTests {
    fun all(): List<Pair<String, () -> Unit>> = listOf("totp-rfc6238" to ::rfc, "totp-secret" to ::secret, "auto-save" to ::save, "auto-ensure" to ::ensure, "auto-drift" to ::drift)

    const val SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"   // base32("12345678901234567890"), the RFC 6238 SHA-1 test key

    fun rfc() {
        val v = listOf(59L to "94287082", 1111111109L to "07081804", 1111111111L to "14050471", 1234567890L to "89005924", 2000000000L to "69279037", 20000000000L to "65353130")
        for ((t, c) in v) T.eq(Totp.code(SECRET, t * 1000, 8), c, "RFC 6238 vector at T=$t")
        T.eq(Totp.code(SECRET, 59_000), "287082", "6-digit code = last 6 digits")
        T.eq(Totp.secondsLeft(59_000), 1L, "1 s left in the window at T=59"); T.eq(Totp.secondsLeft(60_000), 30L, "fresh window")
    }

    fun secret() {
        T.eq(Totp.parseSecret("gezd gnbv-gy3t qojq gezd gnbv gy3t qojq"), SECRET, "spaces, dashes and lower case cleaned")
        T.eq(Totp.parseSecret("otpauth://totp/mStock:AB123?secret=$SECRET&issuer=mStock"), SECRET, "full otpauth:// link from the QR")
        T.check(Totp.problem("ABC1") != null && Totp.problem("AAAA") != null && Totp.problem(SECRET) == null, "bad / short keys rejected")
    }

    private fun setup(): Triple<FakePlatform, MStock, V19Tests.Srv> {
        val p = FakePlatform(); p.nowMs = 1_700_000_010_000L
        val b = MStock(p); val srv = V19Tests.Srv(p)
        val inner = p.reqHandler!!
        p.reqHandler = { r -> srv.totpOk = Totp.code(SECRET, p.nowMs)!!; inner(r) }
        return Triple(p, b, srv)
    }

    fun save() {
        val (p, b, _) = setup(); val auto = MStockAuto(p, b)
        T.eq(auto.save("AB1234", "wrong", V19Tests.KEY, SECRET, p.nowMs).isNotEmpty(), true, "wrong password: error")
        T.check(!auto.on() && p.secrets.isEmpty(), "nothing stored until a login has worked")
        T.check(auto.save("AB1234", V19Tests.PW, V19Tests.KEY, "bad!", p.nowMs).contains("setup key"), "bad TOTP key: plain error")
        p.reqs.clear()
        val e = auto.save("AB1234", V19Tests.PW, V19Tests.KEY, "otpauth://totp/x?secret=$SECRET", p.nowMs)
        T.eq(e, "", "saved and logged in")
        T.eq(p.reqs.map { it.url.removePrefix(V19Tests.BASE) }, listOf("connect/login", "session/verifytotp"), "client ID + password, then a code made on the phone")
        T.check(b.connected() && auto.on(), "connected; auto-login on")
        T.check(p.files.values.none { it.contains(V19Tests.PW) || it.contains(SECRET) }, "password and TOTP key never in plain files")
        T.check(p.secrets["mstock_auto"]!!.contains(SECRET), "kept in the encrypted store")
        val st = auto.status(); T.check(st["on"] == true && st["clientId"] == "AB•••34" && (st["lastOkAt"] as Long) > 0, "status masks the client ID")
        auto.clear(); T.check(!auto.on() && p.secrets.isEmpty(), "turning it off deletes the details")
    }

    fun ensure() {
        val (p, b, srv) = setup(); val auto = MStockAuto(p, b)
        T.eq(auto.save("AB1234", V19Tests.PW, V19Tests.KEY, SECRET, p.nowMs), "", "on")
        p.reqs.clear(); T.check(auto.ensure(p.nowMs) && p.reqs.isEmpty(), "valid session: no network")
        b.disconnect(); p.reqs.clear()
        T.check(auto.ensure(p.nowMs) && b.connected() && p.reqs.size == 2, "session gone (midnight / token rejected): logs in again by itself")
        // wrong password stored on the server side now: one try, then waits 10 minutes
        b.disconnect(); srv.loginStatus = """{"status":"error","message":"Invalid username or password","error_type":"MiraeException","data":null}"""
        p.reqs.clear(); T.check(!auto.ensure(p.nowMs) && auto.status()["lastError"].toString().isNotEmpty(), "failure recorded")
        val n = p.reqs.size; auto.ensure(p.nowMs + 60_000); T.eq(p.reqs.size, n, "no retry within 10 minutes")
        srv.loginStatus = V19Tests.LOGIN_OK
        T.check(auto.ensure(p.nowMs + MStockAuto.RETRY_MS + 1), "retries after the pause and recovers")
    }

    fun drift() {
        // phone clock 8 s behind m.Stock, 6 s left in the window: the first code is already stale there, the retry with the next code works
        val p = FakePlatform(); p.nowMs = 1_700_000_034_000L
        val b = MStock(p); val srv = V19Tests.Srv(p); val inner = p.reqHandler!!
        p.reqHandler = { r -> srv.totpOk = Totp.code(SECRET, p.nowMs + 8_000)!!; inner(r) }
        val t0 = p.nowMs
        val auto = MStockAuto(p, b)
        T.eq(auto.save("AB1234", V19Tests.PW, V19Tests.KEY, SECRET, p.nowMs), "", "one retry with the next code covers clock drift")
        T.check(p.nowMs > t0, "waited for the next window")
        // near the end of a window it waits for a fresh code first
        val p2 = FakePlatform(); p2.nowMs = 1_700_000_038_000L   // 2 s left
        val b2 = MStock(p2); val s2 = V19Tests.Srv(p2); val in2 = p2.reqHandler!!
        val sentAt = ArrayList<Long>(); p2.reqHandler = { r -> if (r.url.endsWith("verifytotp")) sentAt.add(p2.nowMs); s2.totpOk = Totp.code(SECRET, p2.nowMs)!!; in2(r) }
        T.eq(MStockAuto(p2, b2).save("AB1234", V19Tests.PW, V19Tests.KEY, SECRET, p2.nowMs), "", "logged in")
        T.check(sentAt.isNotEmpty() && Totp.secondsLeft(sentAt[0]) >= 5, "never sends a code about to expire")
    }
}
