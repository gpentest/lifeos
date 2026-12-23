package com.lifeos.guard

import org.json.JSONObject

internal const val WARN_BEFORE_MS = 5 * 60_000L

internal class Window(val start: Long, val end: Long, val title: String)

/** Verdict pour l'application au premier plan. `until` est nul pour une limite quotidienne (jusqu'à demain). */
internal class Block(val title: String, val until: Long?)

/** Règles de restriction, sans dépendance à Android hormis JSON. */
internal class Rules(json: JSONObject) {
  val enabled = json.optBoolean("enabled", false)
  val packages: Set<String> = json.optJSONArray("packages").strings().toSet()
  val windows = json.optJSONArray("windows").objects().map { Window(it.optLong("start"), it.optLong("end"), it.optString("title")) }
  val totalLimitMs = json.optLong("dailyTotalMin", 0) * 60_000
  val perAppLimitMs = json.optLong("dailyPerAppMin", 0) * 60_000
  val goal: String = json.optString("goal")
  val alternative: String = json.optString("alternative")
  val allowBypass = json.optBoolean("allowBypass", false)
  val hasQuota = totalLimitMs > 0 || perAppLimitMs > 0

  private val active = enabled && packages.isNotEmpty()

  /** La surveillance commence 5 min avant une période, pour prévenir. */
  fun shouldRun(now: Long) = active && (hasQuota || windows.any { now >= it.start - WARN_BEFORE_MS && now < it.end })

  fun nextWake(now: Long): Long? = if (!active) null else windows.map { it.start - WARN_BEFORE_MS }.filter { it > now }.minOrNull()

  fun windowAt(now: Long): Window? = windows.filter { now >= it.start && now < it.end }.maxByOrNull { it.end }

  fun nextWindow(now: Long): Window? = windows.filter { it.start > now }.minByOrNull { it.start }

  fun verdict(pkg: String, now: Long, usedByApp: Long, usedTotal: Long): Block? {
    if (!active || pkg !in packages) return null
    windowAt(now)?.let { return Block(it.title, it.end) }
    if (perAppLimitMs in 1..usedByApp) return Block("Limite du jour atteinte pour cette application", null)
    if (totalLimitMs in 1..usedTotal) return Block("Limite du jour atteinte pour tes distractions", null)
    return null
  }

  /** Temps restant avant une limite quotidienne, ou nul s'il n'y en a pas. */
  fun quotaLeft(usedByApp: Long, usedTotal: Long): Long? =
    listOfNotNull(
      if (perAppLimitMs > 0) perAppLimitMs - usedByApp else null,
      if (totalLimitMs > 0) totalLimitMs - usedTotal else null,
    ).minOrNull()
}
