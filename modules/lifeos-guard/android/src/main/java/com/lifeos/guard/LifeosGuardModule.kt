package com.lifeos.guard

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class LifeosGuardModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("LifeosGuard")

    AsyncFunction("getStatus") {
      mapOf(
        "usageAccess" to Apps.hasUsageAccess(context),
        "overlay" to Settings.canDrawOverlays(context),
        "exactAlarms" to Alarms.canBeExact(context),
        "lastError" to Prefs.lastError(context),
      )
    }

    AsyncFunction("clearLastError") { Prefs.setLastError(context, null) }

    AsyncFunction("openSettings") { which: String ->
      val self = Uri.parse("package:${context.packageName}")
      val intent = when (which) {
        "usageAccess" -> Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
        "overlay" -> Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, self)
        "exactAlarms" ->
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, self)
          else Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, self)
        else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, self)
      }
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    AsyncFunction("getInstalledApps") { Apps.installed(context) }

    AsyncFunction("getUsageToday") {
      if (!Apps.hasUsageAccess(context)) emptyMap<String, Double>()
      else Apps.usage(context, Apps.startOfDay(), System.currentTimeMillis()).mapValues { it.value.toDouble() }
    }

    AsyncFunction("setVoice") { json: String ->
      Prefs.setVoice(context, json)
      Alarms.scheduleVoice(context)
    }

    AsyncFunction("setGuard") { json: String ->
      Prefs.setGuard(context, json)
      Alarms.refreshGuard(context)
    }
  }
}
