package app.athena.cissp

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.content.pm.PackageInstaller.SessionParams
import android.provider.Settings
import androidx.core.content.ContextCompat
import androidx.core.content.IntentCompat
import androidx.core.net.toUri
import java.io.File
import java.io.IOException
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

/** The app of the latest release, as GitHub describes it. */
data class Published(val url: String, val sha256: String, val size: Long) {
    companion object {
        const val LATEST = "https://api.github.com/repos/msafla/Athena/releases/latest"
        private const val FILES = "https://github.com/msafla/Athena/releases/download/"

        fun read(answer: String): Published {
            val assets = JSONObject(answer).getJSONArray("assets")
            val app = (0 until assets.length()).map(assets::getJSONObject).firstOrNull { it.getString("name") == "athena.apk" } ?: throw Refusal("NETWORK")
            val sha256 = app.optString("digest").removePrefix("sha256:")
            val url = app.getString("browser_download_url")
            if (!url.startsWith(FILES) || !Regex("[0-9a-f]{64}").matches(sha256)) throw Refusal("DAMAGED")
            return Published(url, sha256, app.getLong("size"))
        }
    }
}

/** GitHub sends its files from another host of its own. No other place is followed. */
fun fromGitHub(url: URL) = url.protocol == "https" && (url.host == "github.com" || url.host.endsWith(".githubusercontent.com"))

/** Downloads [what] into [out], and fails unless it is exactly the file that was published. */
suspend fun download(what: Published, out: OutputStream, allowed: (URL) -> Boolean = ::fromGitHub, percent: (Int) -> Unit) = withContext(Dispatchers.IO) {
    var url = URL(what.url)
    val sum = MessageDigest.getInstance("SHA-256")
    var got = 0L
    try {
        for (hop in 0..MOST_HOPS) {
            if (!allowed(url)) throw Refusal("DAMAGED")
            val connection = url.openConnection() as HttpURLConnection
            try {
                connection.instanceFollowRedirects = false
                connection.connectTimeout = 15_000
                connection.readTimeout = 60_000
                val status = connection.responseCode
                if (status in 300..399) { url = URL(url, connection.getHeaderField("Location") ?: throw IOException()); continue }
                if (status != 200) throw IOException()
                var told = -1
                connection.inputStream.use { input ->
                    val piece = ByteArray(64 * 1024)
                    while (true) {
                        val size = input.read(piece)
                        if (size < 0) break
                        got += size
                        if (got > what.size) throw Refusal("DAMAGED")
                        sum.update(piece, 0, size)
                        out.write(piece, 0, size)
                        val now = (got * 99 / what.size).toInt()
                        if (now != told) { told = now; percent(now) }
                    }
                }
                break
            } finally {
                connection.disconnect()
            }
        }
    } catch (_: IOException) {
        throw Refusal("NETWORK")
    }
    if (got < what.size) throw Refusal("NETWORK")
    if (sum.digest().joinToString("") { "%02x".format(it) } != what.sha256) throw Refusal("DAMAGED")
}
private const val MOST_HOPS = 4

/**
 * Installs the latest release over this app. Android itself refuses a file signed with another key or an older version,
 * and may ask the learner to confirm.
 */
class Updater(private val context: Context) {
    /** False when the learner said no. After a success, Android ends the app before the answer. */
    suspend fun install(percent: (Int) -> Unit): Boolean {
        if (!context.packageManager.canRequestPackageInstalls()) {
            context.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, "package:${context.packageName}".toUri()))
            throw Refusal("ALLOW")
        }
        val latest = request(Published.LATEST, null, null)
        if (latest.getInt("status") != 200) throw Refusal("NETWORK")
        val what = Published.read(latest.getString("body"))
        val file = File(context.cacheDir, "update.apk")
        try {
            file.outputStream().use { download(what, it, percent = percent) }
            percent(100)
            return commit(file)
        } finally {
            file.delete()
        }
    }

    private suspend fun commit(file: File): Boolean {
        val installer = context.packageManager.packageInstaller
        val params = SessionParams(SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(context.packageName)
            setSize(file.length())
            setRequireUserAction(SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        val id = withContext(Dispatchers.IO) {
            installer.createSession(params).also { id ->
                installer.openSession(id).use { session ->
                    session.openWrite("athena.apk", 0, file.length()).use { out -> file.inputStream().use { it.copyTo(out) }; session.fsync(out) }
                }
            }
        }
        val end = CompletableDeferred<Int>()
        val action = "${context.packageName}.INSTALLED"
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(from: Context, intent: Intent) {
                val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
                if (status != PackageInstaller.STATUS_PENDING_USER_ACTION) { end.complete(status); return }
                IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java)?.let(context::startActivity)
            }
        }
        ContextCompat.registerReceiver(context, receiver, IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED)
        try {
            // Android writes the outcome into this intent: it must be mutable, and it names this app only.
            val told = PendingIntent.getBroadcast(context, id, Intent(action).setPackage(context.packageName), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE)
            installer.openSession(id).use { it.commit(told.intentSender) }
            return when (end.await()) {
                PackageInstaller.STATUS_SUCCESS -> true
                PackageInstaller.STATUS_FAILURE_ABORTED -> false
                else -> throw Refusal("INSTALL")
            }
        } finally {
            context.unregisterReceiver(receiver)
        }
    }
}
