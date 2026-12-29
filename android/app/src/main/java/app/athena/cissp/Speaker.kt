package app.athena.cissp

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import java.util.Locale
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray

/** Reads lines aloud with the voices installed on the phone. Voices that work through the network are never used. */
class Speaker(private val context: Context) {
    private var engine: TextToSpeech? = null
    private var ready: CompletableDeferred<Boolean>? = null
    // The voice engine reports from its own thread.
    @Volatile private var reading: Reading? = null
    private val sound = context.getSystemService(AudioManager::class.java)
    private val speech = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
    private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(speech)
        .setOnAudioFocusChangeListener { change -> if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) stop() }.build()

    private class Reading(val number: Int, val last: Int, val step: (Int) -> Unit) {
        val end = CompletableDeferred<Boolean>()
    }

    /** Everything is queued at once, so that the reading goes on when the screen is off. True at the end, false when stopped. */
    suspend fun read(lines: JSONArray, step: (Int) -> Unit): Boolean = withContext(Dispatchers.Main.immediate) {
        stop()
        val tts = engine()
        val voices = tts.voices.orEmpty().filter { it.locale.language == Locale.ENGLISH.language && !it.isNetworkConnectionRequired && TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in it.features }
            .sortedWith(compareByDescending<Voice> { it.locale.country == "US" }.thenByDescending { it.quality }.thenBy { it.name })
        val first = voices.firstOrNull() ?: throw Refusal("NO_VOICE")
        val second = voices.firstOrNull { it.locale == first.locale && it.name != first.name && it.name != "${first.locale.toLanguageTag()}-language" }
        val mine = Reading((reading?.number ?: 0) + 1, lines.length() - 1, step)
        reading = mine
        sound.requestAudioFocus(focus)
        for (i in 0 until lines.length()) {
            val line = lines.getJSONObject(i)
            val other = line.optBoolean("second")
            tts.voice = if (other && second != null) second else first
            tts.setPitch(if (other && second == null) LOWER else 1f)
            tts.speak(line.getString("text").take(TextToSpeech.getMaxSpeechInputLength()), TextToSpeech.QUEUE_ADD, null, "${mine.number}/$i")
            // The silence carries the end of the line.
            tts.playSilentUtterance((line.optDouble("pause", 0.0) * 1000).toLong().coerceAtLeast(1), TextToSpeech.QUEUE_ADD, "${mine.number}/$i/end")
        }
        try {
            mine.end.await()
        } finally {
            if (reading === mine) sound.abandonAudioFocusRequest(focus)
        }
    }

    fun stop() {
        engine?.stop()
        reading?.end?.complete(false)
    }

    fun close() {
        stop()
        engine?.shutdown()
        engine = null
        ready = null
    }

    private suspend fun engine(): TextToSpeech {
        val started = ready ?: CompletableDeferred<Boolean>().also { wait ->
            ready = wait
            engine = TextToSpeech(context) { wait.complete(it == TextToSpeech.SUCCESS) }.apply {
                setAudioAttributes(speech)
                setOnUtteranceProgressListener(Progress())
            }
        }
        if (!started.await()) {
            close()
            throw Refusal("NO_VOICE")
        }
        return engine ?: throw Refusal("NO_VOICE")
    }

    private inner class Progress : UtteranceProgressListener() {
        private fun part(id: String, at: Int) = id.split("/").getOrNull(at)
        private fun of(id: String) = reading?.takeIf { it.number.toString() == part(id, 0) }

        override fun onStart(id: String) {
            if (part(id, 2) == null) of(id)?.let { r -> part(id, 1)?.toIntOrNull()?.let(r.step) }
        }

        override fun onDone(id: String) {
            of(id)?.let { if (part(id, 2) != null && part(id, 1) == it.last.toString()) it.end.complete(true) }
        }

        @Deprecated("Replaced by the version with a code, still required by the class")
        override fun onError(id: String) {
            of(id)?.end?.completeExceptionally(Refusal("NO_VOICE"))
        }
    }

    private companion object {
        const val LOWER = 0.8f
    }
}
