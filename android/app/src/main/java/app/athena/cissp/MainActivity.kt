package app.athena.cissp

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts.CreateDocument
import androidx.activity.result.contract.ActivityResultContracts.OpenDocument
import androidx.core.net.toUri
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.io.File
import java.io.IOException
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * Shows the packaged page. The page has no access to the network: what it needs from the phone, it asks for by name.
 * The key to Mistral never reaches the page.
 */
class MainActivity : ComponentActivity() {
    private lateinit var page: WebView
    private lateinit var frame: FrameLayout
    private lateinit var vault: Vault
    private lateinit var speaker: Speaker
    private val line = Line()
    private var signingIn: Deferred<Unit>? = null
    private var saving: CompletableDeferred<Uri?>? = null
    private var choosing: ValueCallback<Array<Uri>>? = null

    private val saver: ActivityResultLauncher<String> = registerForActivityResult(CreateDocument("application/json")) { saving?.complete(it) }
    private val chooser = registerForActivityResult(OpenDocument()) { file ->
        choosing?.onReceiveValue(if (file == null) emptyArray() else arrayOf(file))
        choosing = null
    }

    @SuppressLint("SetJavaScriptEnabled", "RequiresFeature")
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        // A phone that never updated its WebView: say it, rather than close at once.
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT) || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            setContentView(TextView(this).apply { setText(R.string.old_webview); gravity = Gravity.CENTER; setPadding(PAD, PAD, PAD, PAD) })
            return
        }
        vault = Vault(this)
        speaker = Speaker(this)
        page = WebView(this).apply {
            setBackgroundColor(getColor(R.color.ground))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.setSupportZoom(false)
            // The buttons of the lock screen start a recorded podcast again without a touch on the page.
            settings.mediaPlaybackRequiresUserGesture = false
            isVerticalScrollBarEnabled = false
            webChromeClient = Files()
            webViewClient = Packaged(WebViewAssetLoader.Builder().addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this@MainActivity)).build())
        }
        // Neither the interception below nor a content security policy stops WebRTC: it is removed before any script, in the page and in the closed frame.
        WebViewCompat.addDocumentStartJavaScript(page, NO_WEBRTC, setOf("*"))
        WebViewCompat.addWebMessageListener(page, "athenaNative", setOf(ORIGIN)) { _, message, _, isMainFrame, reply ->
            if (!isMainFrame) return@addWebMessageListener
            // The page decides what a button of the lock screen does: it knows the chapters.
            Playback.pressed = { button -> reply.postMessage(JSONObject().put("media", button).toString()) }
            val call = JSONObject(message.data ?: return@addWebMessageListener)
            lifecycleScope.launch {
                val answer = JSONObject().put("id", call.getInt("id"))
                try {
                    answer.put("ok", true).put("data", answer(call.getString("method"), call.optJSONObject("args") ?: JSONObject(), call.getInt("id")) { line ->
                        // By the same way as the final answer: with runOnUiThread, the end could overtake its own pieces while the screen is drawn.
                        lifecycleScope.launch { reply.postMessage(JSONObject().put("id", call.getInt("id")).put("step", line).toString()) }
                    } ?: JSONObject.NULL)
                } catch (error: CancellationException) {
                    throw error
                } catch (error: Exception) {
                    answer.put("ok", false).put("data", (error as? Refusal)?.message ?: error.javaClass.simpleName)
                }
                reply.postMessage(answer.toString())
            }
        }
        frame = FrameLayout(this).apply {
            setBackgroundColor(getColor(R.color.ground))
            addView(page)
        }
        ViewCompat.setOnApplyWindowInsetsListener(frame) { view, insets ->
            val around = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            view.setPadding(around.left, around.top, around.right, around.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(frame)
        onBackPressedDispatcher.addCallback(this) { if (page.canGoBack()) page.goBack() else moveTaskToBack(true) }
        if (savedInstanceState == null || page.restoreState(savedInstanceState) == null) page.loadUrl("$ORIGIN/index.html")
    }

    private val ledger by lazy { Ledger(File(filesDir, "progress.json")) }
    /** An older state never lands on a newer one. */
    private val oneByOne = Dispatchers.IO.limitedParallelism(1)

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        if (::page.isInitialized) page.saveState(outState)
    }

    override fun onDestroy() {
        if (!::page.isInitialized) return super.onDestroy()
        speaker.close()
        Playback.pressed = null
        Playback.end(this)
        frame.removeView(page)
        page.destroy()
        super.onDestroy()
    }

    /** The result, or null when there is nothing to say. A long call may tell its [step]s. */
    private suspend fun answer(method: String, args: JSONObject, id: Int, step: (Any) -> Unit): Any? = when (method) {
        "copy" -> getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Athena", args.getString("text"))).let { null }
        "save" -> save(args.getString("name"), args.getString("text"))
        "progress.keep" -> withContext(oneByOne) { ledger.write(args.getString("text")) }.let { null }
        "progress.kept" -> withContext(oneByOne) { ledger.read() }
        "theme" -> paint(args.getBoolean("dark")).let { null }
        "open" -> open(args.getString("url")).let { null }
        "speak" -> speaker.read(args.getJSONArray("lines"), step)
        "player" -> Playback.show(this, args.getString("title"), args.getString("series"), args.getBoolean("playing")).let { null }
        "player.end" -> Playback.end(this).let { null }
        "hush" -> speaker.stop().let { null }
        "mistral.has" -> withContext(Dispatchers.IO) { vault.has() }
        "mistral.signIn" -> signIn().let { null }
        "mistral.key" -> withContext(Dispatchers.IO) { vault.put(args.getString("key")) }.let { null }
        "mistral.call" -> line.ask(id, MISTRAL, withContext(Dispatchers.IO) { vault.get() } ?: throw Refusal("KEY"), args.getString("body"), step)
        "mistral.batch" -> batch(BATCH, withContext(Dispatchers.IO) { vault.get() } ?: throw Refusal("KEY"), args.getString("how"), args.getString("job"), args.optString("body").ifEmpty { null })
        "update.latest" -> request(Published.LATEST, null, null)
        "update.install" -> Updater(this).install { step(it) }
        "mistral.stop" -> line.stop(args.getInt("call")).let { null }
        else -> throw Refusal("UNKNOWN_CALL")
    }

    /** False when the learner changed their mind. */
    private suspend fun save(name: String, text: String): Boolean {
        val choice = CompletableDeferred<Uri?>()
        saving?.complete(null)
        saving = choice
        try {
            saver.launch(name)
        } catch (_: ActivityNotFoundException) {
            throw Refusal("NO_FILES")
        }
        val target = choice.await() ?: return false
        withContext(Dispatchers.IO) { (contentResolver.openOutputStream(target, "wt") ?: throw IOException()).use { it.write(text.toByteArray()) } }
        return true
    }

    private fun paint(dark: Boolean) {
        val ground = getColor(if (dark) R.color.ground_dark else R.color.ground_light)
        frame.setBackgroundColor(ground)
        page.setBackgroundColor(ground)
        WindowCompat.getInsetsController(window, frame).apply {
            isAppearanceLightStatusBars = !dark
            isAppearanceLightNavigationBars = !dark
        }
    }

    /** A new attempt replaces the one still waiting. */
    private suspend fun signIn() {
        signingIn?.cancel()
        val attempt = lifecycleScope.async {
            val key = MistralSignIn(open = ::open, front = { lifecycle.currentStateFlow.first { it.isAtLeast(Lifecycle.State.STARTED) } }).key()
            withContext(Dispatchers.IO) { vault.put(key) }
        }
        signingIn = attempt
        attempt.join()
        if (attempt.isCancelled && attempt !== signingIn) throw Refusal("REPLACED")
        attempt.await()
    }

    /** Only web addresses leave the app, and only to the browser. */
    private fun open(url: String) {
        val address = url.toUri()
        if (address.scheme != "https") throw Refusal("UNKNOWN_CALL")
        try {
            startActivity(Intent(Intent.ACTION_VIEW, address).addCategory(Intent.CATEGORY_BROWSABLE))
        } catch (_: ActivityNotFoundException) {
            throw Refusal("NO_BROWSER")
        }
    }

    /** Opens Android's file picker for the page's "open a progress file". */
    private inner class Files : WebChromeClient() {
        override fun onShowFileChooser(view: WebView, answer: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            choosing?.onReceiveValue(emptyArray())
            choosing = answer
            return try {
                // Some apps hand over JSON files under another type.
                chooser.launch(arrayOf("application/json", "text/plain", "application/octet-stream"))
                true
            } catch (_: ActivityNotFoundException) {
                choosing = null
                false
            }
        }
    }

    /** Serves the page from the package and nothing else. */
    private inner class Packaged(private val assets: WebViewAssetLoader) : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse =
            assets.shouldInterceptRequest(request.url) ?: WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", emptyMap(), "".byteInputStream())

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = !request.url.toString().startsWith("$ORIGIN/")

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            recreate()
            return true
        }
    }

    private companion object {
        const val PAD = 72
        const val ORIGIN = "https://${WebViewAssetLoader.DEFAULT_DOMAIN}"
        const val NO_WEBRTC = "for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection']) if (globalThis[name]) Object.defineProperty(globalThis, name, { value: undefined, writable: false, configurable: false });"
        const val BATCH = "https://api.mistral.ai/v1/batch/jobs"
        const val MISTRAL = "https://api.mistral.ai/v1/chat/completions"
    }
}
