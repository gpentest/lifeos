package com.lifeos.guard

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Configuration calculée par l'app et relue par les services, même quand l'app est fermée. */
internal object Prefs {
  private fun prefs(context: Context) = context.getSharedPreferences("lifeos_guard", Context.MODE_PRIVATE)

  fun voice(context: Context): JSONObject = read(context, "voice")
  fun guard(context: Context): JSONObject = read(context, "guard")
  fun setVoice(context: Context, json: String) = prefs(context).edit().putString("voice", json).apply()
  fun setGuard(context: Context, json: String) = prefs(context).edit().putString("guard", json).apply()

  fun lastError(context: Context): String? = prefs(context).getString("lastError", null)
  fun setLastError(context: Context, message: String?) = prefs(context).edit().putString("lastError", message).apply()

  private fun read(context: Context, key: String): JSONObject =
    try {
      JSONObject(prefs(context).getString(key, "{}") ?: "{}")
    } catch (_: Exception) {
      JSONObject()
    }
}

internal fun JSONArray?.objects(): List<JSONObject> = if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }
internal fun JSONArray?.strings(): List<String> = if (this == null) emptyList() else (0 until length()).map { optString(it) }
