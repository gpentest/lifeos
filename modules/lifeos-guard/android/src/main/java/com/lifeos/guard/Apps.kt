package com.lifeos.guard

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Build
import android.os.Process
import android.provider.Settings
import android.provider.Telephony
import android.telecom.TelecomManager
import java.io.File
import java.util.Calendar

internal object Apps {
  fun hasUsageAccess(context: Context): Boolean {
    val ops = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    } else {
      @Suppress("DEPRECATION")
      ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    }
    return mode == AppOpsManager.MODE_ALLOWED
  }

  /** Jamais limitées : téléphone, SMS, réglages, écran d'accueil, système et LIFEOS. */
  fun essential(context: Context): Set<String> {
    val pm = context.packageManager
    val homes = pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0).map { it.activityInfo.packageName }
    val settings = pm.resolveActivity(Intent(Settings.ACTION_SETTINGS), 0)?.activityInfo?.packageName
    val dialer = (context.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager)?.defaultDialerPackage
    val sms = try { Telephony.Sms.getDefaultSmsPackage(context) } catch (_: Exception) { null }
    return (homes + listOfNotNull(settings, dialer, sms) + listOf(
      context.packageName, "android", "com.android.systemui", "com.android.settings", "com.android.phone", "com.android.server.telecom",
      "com.android.emergency", "com.google.android.permissioncontroller", "com.android.permissioncontroller",
    )).toSet()
  }

  fun installed(context: Context): List<Map<String, String>> {
    val pm = context.packageManager
    val essential = essential(context)
    val icons = File(context.cacheDir, "app-icons").apply { mkdirs() }
    return pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
      .distinctBy { it.activityInfo.packageName }
      .filter { it.activityInfo.packageName !in essential }
      .map { info ->
        val pkg = info.activityInfo.packageName
        val file = File(icons, "$pkg.png")
        if (!file.exists()) {
          try {
            val bitmap = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888)
            info.loadIcon(pm).apply { setBounds(0, 0, 96, 96); draw(Canvas(bitmap)) }
            file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
          } catch (_: Exception) {
            file.delete()
          }
        }
        mapOf("packageName" to pkg, "label" to info.loadLabel(pm).toString(), "icon" to if (file.exists()) "file://${file.absolutePath}" else "")
      }
      .sortedBy { it.getValue("label").lowercase() }
  }

  fun startOfDay(): Long = Calendar.getInstance().apply {
    set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
  }.timeInMillis

  /** Temps passé au premier plan par application (ms), calculé à partir des événements du système. */
  fun usage(context: Context, from: Long, to: Long): Map<String, Long> {
    val manager = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val events = manager.queryEvents(from, to) ?: return emptyMap()
    val total = HashMap<String, Long>()
    var pkg: String? = null
    var activity: String? = null
    var since = 0L
    fun close(at: Long) {
      pkg?.let { total[it] = (total[it] ?: 0L) + (at - since).coerceAtLeast(0) }
      pkg = null
    }
    val event = UsageEvents.Event()
    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      when (event.eventType) {
        RESUMED -> { close(event.timeStamp); pkg = event.packageName; activity = event.className; since = event.timeStamp }
        PAUSED -> if (event.packageName == pkg && event.className == activity) close(event.timeStamp)
        SCREEN_OFF, SHUTDOWN -> close(event.timeStamp)
      }
    }
    close(to)
    return total
  }

  // Valeurs de UsageEvents.Event ; les constantes nommées n'existent que depuis Android 9 ou 10.
  const val RESUMED = 1
  const val PAUSED = 2
  const val SCREEN_OFF = 16
  const val SHUTDOWN = 26
}
