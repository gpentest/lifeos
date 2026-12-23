package com.lifeos.guard

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import java.util.Locale

/** Prononce une annonce puis s'arrête. Fonctionne app fermée et écran éteint. */
class VoiceService : Service() {
  private val main = Handler(Looper.getMainLooper())
  private var tts: TextToSpeech? = null
  private var ready = false
  private var pending = 0
  private val queue = ArrayDeque<String>()
  private var focus: AudioFocusRequest? = null
  private val giveUp = Runnable { finish() }

  private val attributes: AudioAttributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_ALARM)
    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
    .build()

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val text = intent?.getStringExtra("text").orEmpty()
    if (!enterForeground(text)) return START_NOT_STICKY
    val audio = getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val silent = audio.ringerMode != AudioManager.RINGER_MODE_NORMAL && !Prefs.voice(this).optBoolean("speakWhenSilent", false)
    if (text.isBlank() || silent) {
      if (pending == 0 && queue.isEmpty()) finish()
      return START_NOT_STICKY
    }
    main.removeCallbacks(giveUp)
    main.postDelayed(giveUp, 90_000)
    queue.add(text)
    // Laisse d'abord sonner la notification qui part à la même seconde.
    if (tts == null) main.postDelayed({ if (tts == null) open() }, 1_800) else if (ready) speakAll()
    return START_NOT_STICKY
  }

  private fun enterForeground(text: String): Boolean {
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, "Annonce vocale en cours", NotificationManager.IMPORTANCE_LOW))
    }
    val notification = NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(android.R.drawable.ic_lock_silent_mode_off)
      .setContentTitle("LIFEOS te parle")
      .setContentText(text)
      .setSilent(true)
      .build()
    return try {
      val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK else 0
      ServiceCompat.startForeground(this, 4101, notification, type)
      true
    } catch (e: Exception) {
      Prefs.setLastError(this, "Voix : ${e.message}")
      stopSelf()
      false
    }
  }

  private fun open() {
    tts = TextToSpeech(applicationContext) { status ->
      main.post {
        if (status != TextToSpeech.SUCCESS) {
          Prefs.setLastError(this, "Voix : aucun moteur de synthèse vocale disponible")
          finish()
        } else {
          configure()
          ready = true
          speakAll()
        }
      }
    }
  }

  private fun configure() {
    val engine = tts ?: return
    val settings = Prefs.voice(this)
    engine.setAudioAttributes(attributes)
    engine.language = Locale.FRENCH
    val wanted = settings.optString("voice")
    if (wanted.isNotEmpty()) {
      try {
        engine.voices?.firstOrNull { it.name == wanted }?.let { engine.voice = it }
      } catch (_: Exception) {
        // certains moteurs échouent à lister leurs voix : la voix française par défaut reste active
      }
    }
    engine.setSpeechRate(settings.optDouble("rate", 1.0).toFloat())
    engine.setPitch(settings.optDouble("pitch", 1.0).toFloat())
    engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
      override fun onStart(utteranceId: String?) = Unit
      override fun onDone(utteranceId: String?) = ended()
      @Deprecated("Requis par la classe de base")
      override fun onError(utteranceId: String?) = ended()
    })
  }

  private fun ended() {
    main.post {
      pending--
      if (pending <= 0 && queue.isEmpty()) finish()
    }
  }

  private fun speakAll() {
    val engine = tts ?: return
    requestFocus()
    val params = Bundle().apply { putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, Prefs.voice(this@VoiceService).optDouble("volume", 1.0).toFloat()) }
    while (queue.isNotEmpty()) {
      pending++
      if (engine.speak(queue.removeFirst(), TextToSpeech.QUEUE_ADD, params, "lifeos-${System.nanoTime()}") != TextToSpeech.SUCCESS) ended()
    }
  }

  private fun requestFocus() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || focus != null) return
    val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(attributes).build()
    focus = request
    (getSystemService(Context.AUDIO_SERVICE) as AudioManager).requestAudioFocus(request)
  }

  private fun finish() {
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  override fun onDestroy() {
    main.removeCallbacksAndMessages(null)
    tts?.shutdown()
    tts = null
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      focus?.let { (getSystemService(Context.AUDIO_SERVICE) as AudioManager).abandonAudioFocusRequest(it) }
    }
    super.onDestroy()
  }

  private companion object {
    const val CHANNEL = "lifeos_voix"
  }
}
