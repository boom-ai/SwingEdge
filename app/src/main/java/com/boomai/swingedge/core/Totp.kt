package com.boomai.swingedge.core

import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * RFC 6238 TOTP (HMAC-SHA1, 30 s, 6 digits): the same codes Google Authenticator shows for an m.Stock TOTP setup key.
 * Accepts the bare setup key ("JBSW Y3DP ...") or the full otpauth:// URI from the QR code. Same as SwingEdge Pro.
 */
object Totp {
    private const val B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
    const val STEP_S = 30L

    fun parseSecret(s: String?): String {
        var t = (s ?: "").trim()
        Regex("[?&]secret=([^&]+)", RegexOption.IGNORE_CASE).find(t)?.let { t = java.net.URLDecoder.decode(it.groupValues[1], "UTF-8") }
        return t.uppercase().replace(Regex("[\\s=-]"), "")
    }

    /** null when the secret has a character outside base32 */
    fun decode(secret: String): ByteArray? {
        val s = parseSecret(secret)
        var bits = 0; var v = 0
        val out = java.io.ByteArrayOutputStream()
        for (ch in s) {
            val i = B32.indexOf(ch); if (i < 0) return null
            v = ((v shl 5) or i) and 0xffff; bits += 5
            if (bits >= 8) { out.write((v ushr (bits - 8)) and 255); bits -= 8 }
        }
        return out.toByteArray()
    }

    /** Plain-language problem with a secret, or null when it can make codes. */
    fun problem(secret: String?): String? {
        val k = decode(secret ?: "") ?: return "The TOTP setup key has a character that is not allowed. Copy it again."
        if (k.size < 10) return "The TOTP setup key is too short. Copy the full key (or the otpauth:// link)."
        return null
    }

    fun code(secret: String, tMs: Long, digits: Int = 6): String? {
        val key = decode(secret) ?: return null
        if (key.size < 10) return null
        var c = Math.floorDiv(tMs / 1000, STEP_S)
        val msg = ByteArray(8); for (i in 7 downTo 0) { msg[i] = (c and 255).toByte(); c = c shr 8 }
        val mac = Mac.getInstance("HmacSHA1"); mac.init(SecretKeySpec(key, "HmacSHA1"))
        val h = mac.doFinal(msg); val o = h[h.size - 1].toInt() and 15
        val bin = ((h[o].toInt() and 127) shl 24) or ((h[o + 1].toInt() and 255) shl 16) or ((h[o + 2].toInt() and 255) shl 8) or (h[o + 3].toInt() and 255)
        var mod = 1; repeat(digits) { mod *= 10 }
        return (bin % mod).toString().padStart(digits, '0')
    }

    fun secondsLeft(tMs: Long): Long = STEP_S - Math.floorMod(tMs / 1000, STEP_S)
}

/**
 * Daily m.Stock auto-login (as in SwingEdge Pro): client ID, password, API key and TOTP setup key are kept in the
 * platform's encrypted store (Android Keystore), never in plain files, logs or URLs, and are sent only to m.Stock.
 * When there is no valid session (first open, after midnight, or after m.Stock rejected the token), [ensure] logs in:
 * connect/login with client ID + password, then session/verifytotp with a code generated on the phone.
 * A failed attempt waits [RETRY_MS] before the next try, so a wrong password never hammers m.Stock.
 */
class MStockAuto(private val p: Platform, private val broker: MStock) {
    class Creds(val clientId: String, val password: String, val apiKey: String, val secret: String)

    @Volatile private var lastFailAt = 0L
    @Volatile var lastOkAt = 0L; private set
    @Volatile var lastError = ""; private set
    private val lock = Any()

    fun creds(): Creds? = try {
        val t = p.secureRead(KEY) ?: return null
        val m = Json.parseObject(t) ?: return null
        val c = Creds(m.str("clientId"), m.str("password"), m.str("apiKey"), m.str("secret"))
        if (c.clientId.isEmpty() || c.password.isEmpty() || c.apiKey.isEmpty() || c.secret.isEmpty()) null else c
    } catch (t: Throwable) { null }

    fun on(): Boolean = creds() != null

    /** Validates, saves encrypted and logs in right away. Returns an error text, or "" when logged in. */
    fun save(clientId: String, password: String, apiKey: String, secret: String, now: Long): String {
        val c = Creds(clientId.trim(), password, apiKey.trim(), Totp.parseSecret(secret))
        if (c.clientId.isEmpty()) return "Enter your m.Stock client ID."
        if (c.password.isEmpty()) return "Enter your m.Stock password."
        if (c.apiKey.isEmpty() || c.apiKey.any { it.isWhitespace() } || c.apiKey.length > 200) return "Enter your m.Stock API key (trade.mstock.com → Trading APIs)."
        Totp.problem(c.secret)?.let { return it }
        val err = login(c, now)
        if (err.isNotEmpty()) return err          // nothing is stored until a login has worked once
        if (!p.secureWrite(KEY, Json.stringify(linkedMapOf("clientId" to c.clientId, "password" to c.password, "apiKey" to c.apiKey, "secret" to c.secret))))
            return "Logged in, but this phone could not store the details securely, so auto-login stays off."
        return ""
    }

    fun clear() { p.secureWrite(KEY, null); lastError = ""; lastOkAt = 0L }

    /** Called every minute by the background loop and before broker reads. Logs in only when there is no valid session. */
    fun ensure(now: Long, force: Boolean = false): Boolean {
        if (broker.connected()) return true
        val c = creds() ?: return false
        synchronized(lock) {
            if (broker.connected()) return true
            if (!force && lastFailAt > 0 && now - lastFailAt in 0 until RETRY_MS) return false   // wait after a failed try
            val ok = login(c, now).isEmpty()
            lastFailAt = if (ok) 0L else now
            return ok
        }
    }

    private fun login(c: Creds, now0: Long): String {
        var now = now0
        // never send a code that rolls over in transit
        if (Totp.secondsLeft(now) < 5) { p.sleepMs(Totp.secondsLeft(now) * 1000 + 300); now = p.now() }
        var r = broker.connect(c.apiKey, c.clientId, c.password, "", Totp.code(c.secret, now) ?: return fail("Bad TOTP setup key."))
        if (!r.ok && Regex("totp|otp|code", RegexOption.IGNORE_CASE).containsMatchIn(r.error)) {
            // one retry with the next code (covers a phone clock a few seconds off)
            p.sleepMs(Totp.secondsLeft(now) * 1000 + 300); now = p.now()
            r = broker.connect(c.apiKey, c.clientId, c.password, "", Totp.code(c.secret, now) ?: "")
        }
        if (!r.ok) return fail(r.error)
        if (r.data != true) return fail("m.Stock asked for an SMS OTP instead of TOTP. Turn on TOTP for your m.Stock login first.")
        lastOkAt = now; lastError = ""
        return ""
    }

    private fun fail(msg: String): String { lastError = msg; return msg }

    fun status(): Map<String, Any?> {
        val c = creds()
        return linkedMapOf("on" to (c != null), "clientId" to (c?.clientId?.let { if (it.length > 4) it.take(2) + "•••" + it.takeLast(2) else "•••" } ?: ""),
            "lastOkAt" to lastOkAt, "lastError" to lastError, "secure" to p.secureAvailable())
    }

    companion object {
        const val KEY = "mstock_auto"
        const val RETRY_MS = 10 * 60 * 1000L
    }
}
