package com.lifeos.guard

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.content.ContextCompat

internal const val ACTION_VOICE = "com.lifeos.guard.VOICE"
internal const val ACTION_GUARD = "com.lifeos.guard.GUARD"

internal object Alarms {
  fun canBeExact(context: Context): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager(context).canScheduleExactAlarms()

  /** Programme uniquement la prochaine annonce ; chaque annonce programme la suivante. */
  fun scheduleVoice(context: Context) {
    val now = System.currentTimeMillis()
    val next = Prefs.voice(context).optJSONArray("items").objects().map { it.optLong("at") }.filter { it > now }.minOrNull()
    set(context, ACTION_VOICE, 1, next)
  }

  /** Démarre la surveillance si elle est utile maintenant, sinon programme son prochain réveil. */
  fun refreshGuard(context: Context) {
    val rules = Rules(Prefs.guard(context))
    val now = System.currentTimeMillis()
    // Service déjà actif : il relit ses règles et s'arrête de lui-même. L'arrêter d'ici, juste après
    // startForegroundService, ferait planter l'app.
    val running = GuardService.instance
    if (running != null) running.reload() else if (rules.shouldRun(now)) start(context, Intent(context, GuardService::class.java))
    scheduleGuard(context)
  }

  fun scheduleGuard(context: Context) = set(context, ACTION_GUARD, 2, Rules(Prefs.guard(context)).nextWake(System.currentTimeMillis()))

  fun start(context: Context, intent: Intent) {
    try {
      ContextCompat.startForegroundService(context, intent)
    } catch (e: Exception) {
      // Android refuse un démarrage en arrière-plan sans alarme exacte : signalé dans l'app.
      Prefs.setLastError(context, "${intent.component?.shortClassName} : ${e.message}")
    }
  }

  private fun manager(context: Context) = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

  private fun set(context: Context, action: String, code: Int, at: Long?) {
    val intent = Intent(context, AlarmReceiver::class.java).setAction(action)
    val pending = PendingIntent.getBroadcast(context, code, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val alarms = manager(context)
    alarms.cancel(pending)
    if (at == null) return
    try {
      if (canBeExact(context)) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
      else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
    } catch (e: SecurityException) {
      Prefs.setLastError(context, "Alarme : ${e.message}")
    }
  }
}

class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      ACTION_VOICE -> {
        val now = System.currentTimeMillis()
        // Les annonces trop anciennes (téléphone éteint) ne sont pas lues en retard.
        val due = Prefs.voice(context).optJSONArray("items").objects().filter { it.optLong("at") in (now - 3 * 60_000)..(now + 1_000) }
          .filter { it.optLong("at") > lastSpokenAt }
        if (due.isNotEmpty()) {
          lastSpokenAt = due.maxOf { it.optLong("at") }
          Alarms.start(context, Intent(context, VoiceService::class.java).putExtra("text", due.joinToString(". ") { it.optString("text") }))
        }
        Alarms.scheduleVoice(context)
      }
      ACTION_GUARD -> Alarms.refreshGuard(context)
    }
  }

  private companion object {
    var lastSpokenAt = 0L
  }
}

/** Redémarrage, mise à jour, changement d'heure ou d'autorisation : Android a oublié nos alarmes. */
class SystemReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    Alarms.scheduleVoice(context)
    Alarms.refreshGuard(context)
  }
}
