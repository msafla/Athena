package app.athena.cissp

import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketException
import java.security.MessageDigest
import java.time.Instant
import java.util.Base64
import kotlin.concurrent.thread
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/** Against a stand-in for Mistral's console, which checks the proof like the real one must. */
class MistralSignInTest {
    private val server = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    private val base = "http://127.0.0.1:${server.localPort}"
    private var challenge = ""
    private val states = ArrayDeque<Pair<Int, String>>()
    private var signInUrl = "$base/codestral/cli/authenticate?process_id=p-1"
    private var exchange = 200
    private val opened = mutableListOf<String>()

    init {
        thread(isDaemon = true) {
            try { while (true) server.accept().use(::serve) } catch (_: SocketException) { }
        }
    }

    private fun serve(call: Socket) {
        val input = call.getInputStream()
        val head = StringBuilder()
        while (!head.endsWith("\r\n\r\n")) head.append(input.read().toChar())
        val length = Regex("(?i)content-length: (\\d+)").find(head)?.groupValues?.get(1)?.toInt() ?: 0
        val (status, answer) = answer(head.split(" ")[1], input.readNBytes(length).decodeToString())
        call.getOutputStream().write("HTTP/1.1 $status X\r\nContent-Length: ${answer.length}\r\nConnection: close\r\n\r\n$answer".toByteArray())
    }

    private fun answer(path: String, body: String): Pair<Int, String> = when (path) {
        "/api/vibe/sign-in" -> {
            challenge = JSONObject(body).getString("code_challenge")
            200 to """{"process_id":"p-1","sign_in_url":"$signInUrl","poll_url":"$base/api/vibe/sign-in/poll/x","expires_at":"${Instant.now().plusSeconds(20)}"}"""
        }
        "/api/vibe/sign-in/poll/x" -> states.removeFirst()
        "/api/vibe/sign-in/p-1/exchange" -> {
            val proof = MessageDigest.getInstance("SHA-256").digest(JSONObject(body).getString("code_verifier").toByteArray())
            val proven = Base64.getUrlEncoder().withoutPadding().encodeToString(proof) == challenge
            if (proven && JSONObject(body).getString("exchange_token") == "once") exchange to """{"api_key":"the-key"}""" else 400 to "{}"
        }
        else -> 404 to "{}"
    }

    @After fun stop() = server.close()

    private fun signIn() = runBlocking { MistralSignIn(base, 5, { opened += it }, {}).key() }
    private fun refused(reason: String) = assertEquals(reason, assertThrows(Refusal::class.java) { signIn() }.message)
    private val pending = 200 to """{"status":"pending"}"""
    private val completed = 200 to """{"status":"completed","exchange_token":"once"}"""

    @Test fun `opens the browser, waits, and brings back the key`() {
        states += listOf(pending, 502 to "", pending, completed)
        assertEquals("the-key", signIn())
        assertEquals(listOf(signInUrl), opened)
    }

    @Test fun `says why it did not work`() {
        states += 200 to """{"status":"denied"}"""
        refused("DENIED")
        states += 410 to ""
        refused("EXPIRED")
        states += completed
        exchange = 403
        refused("WORKSPACE")
    }

    @Test fun `never opens another site`() {
        for (url in listOf("https://evil.example/", "$base.evil.example/", "http://user@127.0.0.1:${server.localPort}/")) {
            signInUrl = url
            refused("FAILED")
        }
        assertTrue(opened.isEmpty())
    }
}
