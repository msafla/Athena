package app.athena.cissp

import java.io.ByteArrayOutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.SocketException
import java.net.URL
import java.security.MessageDigest
import kotlin.concurrent.thread
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/** Against a stand-in for GitHub that redirects to its file, as the real one does. */
class UpdaterTest {
    private val file = ByteArray(200_000) { (it % 251).toByte() }
    private val sha256 = MessageDigest.getInstance("SHA-256").digest(file).joinToString("") { "%02x".format(it) }
    private val server = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    private val base = "http://127.0.0.1:${server.localPort}"

    init {
        thread(isDaemon = true) {
            try {
                while (true) server.accept().use { call ->
                    val input = call.getInputStream()
                    val head = StringBuilder()
                    while (!head.endsWith("\r\n\r\n")) head.append(input.read().toChar())
                    val out = call.getOutputStream()
                    if (head.startsWith("GET /away")) out.write("HTTP/1.1 302 X\r\nLocation: http://elsewhere.invalid/file\r\nConnection: close\r\n\r\n".toByteArray())
                    else if (head.startsWith("GET /start")) out.write("HTTP/1.1 302 X\r\nLocation: $base/file\r\nConnection: close\r\n\r\n".toByteArray())
                    else { out.write("HTTP/1.1 200 X\r\nConnection: close\r\n\r\n".toByteArray()); out.write(file) }
                    out.flush()
                }
            } catch (_: SocketException) { }
        }
    }

    @After fun stop() = server.close()

    private fun get(what: Published): ByteArray = ByteArrayOutputStream().also { out -> runBlocking { download(what, out, { it.host == "127.0.0.1" }) {} } }.toByteArray()
    private fun reason(what: Published) = assertThrows(Refusal::class.java) { get(what) }.message

    @Test fun `the published file arrives whole, through a redirect`() {
        assertArrayEquals(file, get(Published("$base/start", sha256, file.size.toLong())))
    }

    @Test fun `another file, a longer one, a shorter one or another place is refused`() {
        assertEquals("DAMAGED", reason(Published("$base/start", "0".repeat(64), file.size.toLong())))
        assertEquals("DAMAGED", reason(Published("$base/start", sha256, file.size - 1L)))
        assertEquals("NETWORK", reason(Published("$base/start", sha256, file.size + 1L)))
        assertEquals("DAMAGED", reason(Published("$base/away", sha256, file.size.toLong())))
    }

    @Test fun `only GitHub is followed`() {
        assertTrue(fromGitHub(URL("https://release-assets.githubusercontent.com/x")))
        for (url in listOf("http://github.com/x", "https://github.com.evil.example/x", "https://evilgithubusercontent.com/x")) assertFalse(url, fromGitHub(URL(url)))
    }

    @Test fun `the release names its app, its place and its fingerprint`() {
        fun answer(url: String, digest: String) = """{"assets":[{"name":"athena.html","browser_download_url":"x","size":1},{"name":"athena.apk","browser_download_url":"$url","digest":"$digest","size":5}]}"""
        val place = "https://github.com/msafla/Athena/releases/download/v2.14.0/athena.apk"
        assertEquals(Published(place, sha256, 5), Published.read(answer(place, "sha256:$sha256")))
        assertThrows(Refusal::class.java) { Published.read(answer("https://example.com/athena.apk", "sha256:$sha256")) }
        assertThrows(Refusal::class.java) { Published.read(answer(place, "")) }
        assertThrows(Refusal::class.java) { Published.read("""{"assets":[]}""") }
    }
}
