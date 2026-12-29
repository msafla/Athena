package app.athena.cissp

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.IBinder

/** Keeps a podcast going when the screen is off, and shows its buttons on the lock screen. The page holds the podcast itself. */
class Playback : Service() {
    private lateinit var session: MediaSession

    /**
     * Android gives the buttons of headphones to the app that makes the sound, and the voice belongs to another app.
     * So this one plays silence next to it, which also keeps the phone awake from one chapter to the next.
     */
    private val silence by lazy {
        val rate = 8000
        AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(rate).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(rate * 2).build()
            .apply {
                write(ShortArray(rate), 0, rate)
                setLoopPoints(0, rate, -1)
            }
    }

    /** Headphones were unplugged: the room should not hear the rest. */
    private val unplugged = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            pressed?.invoke("pause")
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(CHANNEL, "Podcast", NotificationManager.IMPORTANCE_LOW))
        session = MediaSession(this, "Athena").apply {
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() { pressed?.invoke("play") }
                override fun onPause() { pressed?.invoke("pause") }
                override fun onStop() { pressed?.invoke("close") }
                override fun onSkipToNext() { pressed?.invoke("next") }
                override fun onSkipToPrevious() { pressed?.invoke("previous") }
            })
            isActive = true
        }
        registerReceiver(unplugged, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY))
        running = this
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(NUMBER, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
        // It may have been closed while Android was starting it.
        if (now == null) stopSelf()
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        running = null
        unregisterReceiver(unplugged)
        session.release()
        silence.release()
        super.onDestroy()
    }

    /** The app was swiped away: the page that reads is gone. */
    override fun onTaskRemoved(rootIntent: Intent?) = stopSelf()

    // Android shows the notification of a media session without asking for the permission.
    @SuppressLint("NotificationPermission")
    private fun refresh() = getSystemService(NotificationManager::class.java).notify(NUMBER, notification())

    private fun notification(): Notification {
        val shown = now
        val playing = shown?.playing == true
        if (playing) silence.play() else silence.pause()
        session.setMetadata(
            MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, shown?.title).putString(MediaMetadata.METADATA_KEY_ARTIST, shown?.series).build(),
        )
        session.setPlaybackState(
            PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_STOP or PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS)
                .setState(if (playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, if (playing) 1f else 0f)
                .build(),
        )
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(Icon.createWithResource(this, R.drawable.icon_mono))
            .setContentTitle(shown?.title)
            .setContentText(shown?.series)
            .setContentIntent(open)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(playing)
            // From Android 13 on, the system draws the buttons from the session. Android 12 shows these.
            .setStyle(Notification.MediaStyle().setMediaSession(session.sessionToken))
            .build()
    }

    data class Shown(val title: String, val series: String, val playing: Boolean)

    companion object {
        private const val CHANNEL = "podcast"
        private const val NUMBER = 1
        private var running: Playback? = null
        private var now: Shown? = null

        /** What to do when a button is pressed outside the app. */
        var pressed: ((String) -> Unit)? = null

        fun show(context: Context, title: String, series: String, playing: Boolean) {
            now = Shown(title, series, playing)
            // Once it runs, Android would refuse to start it again from the background.
            running?.refresh() ?: context.startForegroundService(Intent(context, Playback::class.java))
        }

        fun end(context: Context) {
            now = null
            if (running != null) context.stopService(Intent(context, Playback::class.java))
        }
    }
}
