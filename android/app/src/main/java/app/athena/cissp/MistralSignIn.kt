package app.athena.cissp

import java.net.URI
import java.net.URISyntaxException
import java.security.MessageDigest
import java.security.SecureRandom
import java.time.Instant
import java.time.format.DateTimeParseException
import java.util.Base64
import kotlinx.coroutines.delay
import org.json.JSONException
import org.json.JSONObject

/**
 * Signs in at Mistral in the browser and brings back a key of the user's own account.
 * Same exchange as the open source Vibe command line (Apache-2.0, vibe/setup/auth/browser_sign_in.py).
 * The password never passes through Athena, and only the holder of [verifier] can collect the key.
 *
 * [open] shows a page in the browser. [front] returns once Athena is on screen again: Android may cut the network of a hidden app.
 */
class MistralSignIn(
    private val console: String = "https://console.mistral.ai",
    private val every: Long = 2_000,
    private val open: (String) -> Unit,
    private val front: suspend () -> Unit,
) {
    private val verifier = encode(ByteArray(64).also(SecureRandom()::nextBytes))

    suspend fun key(): String {
        val challenge = encode(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()))
        val attempt = read(request("$console/api/vibe/sign-in", null, JSONObject().put("code_challenge", challenge).put("code_challenge_method", "S256").toString()))
        val process = attempt.text("process_id")
        if (!Regex("[A-Za-z0-9-]+").matches(process)) throw Refusal("FAILED")
        val poll = own(attempt.text("poll_url"), "/api/")
        val end = try { Instant.parse(attempt.text("expires_at")) } catch (_: DateTimeParseException) { throw Refusal("FAILED") }
        open(own(attempt.text("sign_in_url"), "/"))
        val token = wait(poll, end)
        val answer = request("$console/api/vibe/sign-in/$process/exchange", null, JSONObject().put("exchange_token", token).put("code_verifier", verifier).toString())
        // Some organisations do not let their members create keys.
        if (answer.getInt("status") == 403) throw Refusal("WORKSPACE")
        return read(answer).text("api_key")
    }

    private suspend fun wait(poll: String, end: Instant): String {
        var lost = 0
        while (Instant.now().isBefore(end)) {
            delay(every)
            front()
            val answer = try { request(poll, null, null) } catch (refusal: Refusal) { if (++lost >= 5) throw refusal else continue }
            if (answer.getInt("status") == 410) break
            if (answer.getInt("status") >= 500 && ++lost < 5) continue
            val state = read(answer)
            lost = 0
            when (state.optString("status")) {
                "pending" -> continue
                "completed" -> return state.text("exchange_token")
                "denied" -> throw Refusal("DENIED")
                "expired" -> break
                else -> throw Refusal("FAILED")
            }
        }
        throw Refusal("EXPIRED")
    }

    private fun read(answer: JSONObject): JSONObject {
        if (answer.getInt("status") !in 200..299) throw Refusal("FAILED")
        return try { JSONObject(answer.getString("body")) } catch (_: JSONException) { throw Refusal("FAILED") }
    }

    private fun JSONObject.text(name: String) = optString(name).ifEmpty { throw Refusal("FAILED") }

    /** Only addresses on Mistral's own console are followed. */
    private fun own(url: String, path: String): String {
        val (given, expected) = try { URI(url).normalize() to URI(console) } catch (_: URISyntaxException) { throw Refusal("FAILED") }
        if (given.scheme != expected.scheme || given.rawAuthority != expected.rawAuthority || !given.path.orEmpty().startsWith(path)) throw Refusal("FAILED")
        return given.toString()
    }

    private companion object {
        fun encode(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
    }
}
