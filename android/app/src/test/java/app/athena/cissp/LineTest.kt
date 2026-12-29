package app.athena.cissp

import java.net.InetAddress
import java.net.ServerSocket
import java.net.SocketException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/** Against a stand-in for Mistral that streams its answer. */
class LineTest {
    private val server = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    private val base = "http://127.0.0.1:${server.localPort}"
    private val release = CountDownLatch(1)
    private var asked = ""

    init {
        thread(isDaemon = true) {
            try {
                while (true) server.accept().use { call ->
                    val input = call.getInputStream()
                    val head = StringBuilder()
                    while (!head.endsWith("\r\n\r\n")) head.append(input.read().toChar())
                    Regex("(?i)content-length: (\\d+)").find(head)?.let { input.readNBytes(it.groupValues[1].toInt()) }
                    asked = head.toString()
                    val out = call.getOutputStream()
                    if (asked.startsWith("POST /refused")) {
                        out.write("HTTP/1.1 403 X\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n{\"message\":\"no\"}".toByteArray())
                    } else {
                        out.write("HTTP/1.1 200 X\r\nContent-Type: text/event-stream; charset=utf-8\r\nConnection: close\r\n\r\ndata: é1\n\n".toByteArray())
                        out.flush()
                        if (asked.startsWith("POST /slow")) release.await(10, TimeUnit.SECONDS)
                        out.write("data: 2\n\n".toByteArray())
                    }
                    out.flush()
                }
            } catch (_: SocketException) { }
        }
    }

    @After fun stop() { release.countDown(); server.close() }

    @Test fun `a batch is named by its job, and nothing else can be reached`() {
        runBlocking { batch("$base/jobs", "secret", "GET", "a-1", null) }
        assertTrue(asked.startsWith("GET /jobs/a-1?inline=true "))
        runBlocking { batch("$base/jobs", "secret", "DELETE", "a-1", null) }
        assertTrue(asked.startsWith("DELETE /jobs/a-1 "))
        runBlocking { batch("$base/jobs", "secret", "POST", "a-1/cancel", null) }
        assertTrue(asked.startsWith("POST /jobs/a-1/cancel "))
        for (job in listOf("../files", "a/b", "a?x", "a@b")) assertThrows(Refusal::class.java) { runBlocking { batch("$base/jobs", "secret", "GET", job, null) } }
    }

    @Test fun `a stream arrives in pieces, with the key in its header`() {
        val heard = StringBuilder()
        val answer = runBlocking { Line().ask(1, "$base/stream", "the-key", "{}") { heard.append(it) } }
        assertEquals("data: é1\n\ndata: 2\n\n", heard.toString())
        assertEquals("", answer.getString("body"))
        assertTrue(asked.contains("Authorization: Bearer the-key"))
    }

    @Test fun `a refusal comes back whole`() {
        val answer = runBlocking { Line().ask(1, "$base/refused", "k", "{}") { throw AssertionError("not a stream") } }
        assertEquals(403, answer.getInt("status"))
        assertEquals("{\"message\":\"no\"}", answer.getString("body"))
    }

    @Test fun `a request can be stopped before its end`() {
        val line = Line()
        val first = CountDownLatch(1)
        val from = System.nanoTime()
        val refusal = assertThrows(Refusal::class.java) {
            runBlocking {
                val answer = async { line.ask(7, "$base/slow", "k", "{}") { first.countDown() } }
                async(kotlinx.coroutines.Dispatchers.IO) { first.await(5, TimeUnit.SECONDS); line.stop(7) }
                answer.await()
            }
        }
        assertEquals("NETWORK", refusal.message)
        assertTrue(TimeUnit.NANOSECONDS.toSeconds(System.nanoTime() - from) < 8)
    }
}
