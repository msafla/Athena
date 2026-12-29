package app.athena.cissp

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

/** One HTTPS request. Redirects are refused, so a secret header only ever reaches the host it was meant for. */
suspend fun request(url: String, token: String?, body: String?, type: String = "application/json", method: String? = null): JSONObject = withContext(Dispatchers.IO) {
    val connection = URL(url).openConnection() as HttpURLConnection
    try {
        connection.instanceFollowRedirects = false
        connection.connectTimeout = 15_000
        connection.readTimeout = 120_000
        connection.setRequestProperty("Accept", "application/json")
        if (token != null) connection.setRequestProperty("Authorization", "Bearer $token")
        if (body != null) {
            connection.requestMethod = "POST"
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", type)
            connection.outputStream.use { it.write(body.toByteArray()) }
        } else if (method != null) {
            connection.requestMethod = method
        }
        val status = connection.responseCode
        val stream = if (status < 400) connection.inputStream else connection.errorStream
        JSONObject().put("status", status).put("body", stream?.bufferedReader()?.use { it.readText() } ?: "")
    } catch (_: IOException) {
        throw Refusal("NETWORK")
    } finally {
        connection.disconnect()
    }
}

/** One call to the batches of Mistral. The page names the job, never the address. */
suspend fun batch(base: String, token: String, how: String, job: String, body: String?): JSONObject {
    if (how !in setOf("POST", "GET", "DELETE") || !Regex("([A-Za-z0-9-]{1,64}(/cancel)?)?").matches(job)) throw Refusal("UNKNOWN_CALL")
    val address = base + (if (job.isEmpty()) "" else "/$job") + (if (how == "GET") "?inline=true" else "")
    return request(address, token, body, method = how)
}

/** Requests whose answer arrives in pieces, and that can be stopped by the number of their call. */
class Line {
    private val open = ConcurrentHashMap<Int, HttpURLConnection>()

    /** Gives the pieces of a stream to [heard]. The body is returned only for a refusal or an answer that is not a stream. */
    suspend fun ask(call: Int, url: String, token: String, body: String, heard: (Any) -> Unit): JSONObject = withContext(Dispatchers.IO) {
        val connection = URL(url).openConnection() as HttpURLConnection
        open[call] = connection
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 15_000
            connection.readTimeout = 180_000
            connection.setRequestProperty("Accept", "text/event-stream, application/json")
            connection.setRequestProperty("Authorization", "Bearer $token")
            connection.setRequestProperty("Content-Type", "application/json")
            connection.requestMethod = "POST"
            connection.doOutput = true
            connection.outputStream.use { it.write(body.toByteArray()) }
            val status = connection.responseCode
            val stream = if (status < 400) connection.inputStream else connection.errorStream
            val streamed = status == 200 && connection.contentType.orEmpty().contains("event-stream")
            val rest = stream?.reader()?.use { reader ->
                if (!streamed) return@use reader.readText()
                val piece = CharArray(PIECE)
                while (true) {
                    val size = reader.read(piece)
                    if (size < 0) break
                    heard(String(piece, 0, size))
                }
                ""
            }
            JSONObject().put("status", status).put("body", rest ?: "")
        } catch (_: IOException) {
            throw Refusal("NETWORK")
        } finally {
            open.remove(call)
            connection.disconnect()
        }
    }

    /** Closing the connection ends the wait of [ask]. */
    suspend fun stop(call: Int) = withContext(Dispatchers.IO) { open.remove(call)?.disconnect() }

    private companion object {
        const val PIECE = 8_192
    }
}

/** A failure the page can explain. The reason is a short code, never a detail that could hold personal data. */
class Refusal(reason: String) : Exception(reason)
