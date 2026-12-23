package com.lifeos.guard

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Observe l'application au premier plan et affiche un écran de rappel devant celles que l'utilisateur a limitées. */
class GuardService : Service() {
  private val main = Handler(Looper.getMainLooper())
  private var rules = Rules(org.json.JSONObject())
  private var essential: Set<String> = emptySet()
  private var foreground = false
  private var current: String? = null
  private var lastQuery = 0L
  private var usage: Map<String, Long> = emptyMap()
  private var usageAt = 0L
  private var bypassPkg: String? = null
  private var bypassUntil = 0L
  private var hiddenUntil = 0L
  private var warned = ""
  private var overlay: View? = null
  private var overlayText: TextView? = null
  private var overlayFor: String? = null

  private val tick = object : Runnable {
    override fun run() {
      try {
        if (!step()) return
      } catch (e: Exception) {
        Prefs.setLastError(this@GuardService, "Distractions : ${e.message}")
      }
      main.postDelayed(this, 1_000)
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, "Contrôle des distractions", NotificationManager.IMPORTANCE_LOW))
      manager.createNotificationChannel(NotificationChannel(CHANNEL_WARN, "Fin du temps libre", NotificationManager.IMPORTANCE_HIGH))
    }
    try {
      val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0
      ServiceCompat.startForeground(this, 4102, notification(CHANNEL, "Contrôle des distractions actif", "Touche pour voir tes règles dans LIFEOS."), type)
    } catch (e: Exception) {
      Prefs.setLastError(this, "Distractions : ${e.message}")
      stopSelf()
      return START_NOT_STICKY
    }
    foreground = true
    reload()
    return START_STICKY
  }

  override fun onCreate() {
    super.onCreate()
    instance = this
  }

  /** Relit les règles. Sans effet avant le passage au premier plan, qui les relira de toute façon. */
  fun reload() {
    main.post {
      if (!foreground) return@post
      rules = Rules(Prefs.guard(this))
      essential = Apps.essential(this)
      usageAt = 0
      hide()
      main.removeCallbacks(tick)
      main.post(tick)
    }
  }

  /** Renvoie faux quand la surveillance n'est plus utile. */
  private fun step(): Boolean {
    val now = System.currentTimeMillis()
    if (!rules.shouldRun(now)) {
      hide()
      Alarms.scheduleGuard(this) // réveil pour la période suivante
      foreground = false
      instance = null
      ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
      stopSelf()
      return false
    }
    if (!(getSystemService(Context.POWER_SERVICE) as PowerManager).isInteractive) return true
    if (!Apps.hasUsageAccess(this) || !Settings.canDrawOverlays(this)) {
      hide()
      return true
    }
    readForeground(now)
    val pkg = current
    if (pkg == null || pkg in essential || pkg !in rules.packages) {
      hide()
      return true
    }
    if (rules.hasQuota && now - usageAt > 10_000) {
      usage = Apps.usage(this, Apps.startOfDay(), now)
      usageAt = now
    }
    val usedByApp = usage[pkg] ?: 0L
    val usedTotal = rules.packages.sumOf { usage[it] ?: 0L }
    val block = rules.verdict(pkg, now, usedByApp, usedTotal)
    if (block == null) {
      hide()
      warnBeforeEnd(now, usedByApp, usedTotal)
    } else if (!(pkg == bypassPkg && now < bypassUntil) && now >= hiddenUntil) {
      show(pkg, block, now)
    } else {
      hide()
    }
    return true
  }

  private fun readForeground(now: Long) {
    val from = if (lastQuery == 0L) now - 6 * 3_600_000L else lastQuery - 2_000
    val events = (getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager).queryEvents(from, now) ?: return
    val event = UsageEvents.Event()
    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      if (event.eventType == Apps.RESUMED) current = event.packageName
    }
    lastQuery = now
  }

  private fun warnBeforeEnd(now: Long, usedByApp: Long, usedTotal: Long) {
    val next = rules.nextWindow(now)
    val untilWindow = next?.let { it.start - now }
    val quota = rules.quotaLeft(usedByApp, usedTotal)
    val left = listOfNotNull(untilWindow, quota).minOrNull() ?: return
    if (left > WARN_BEFORE_MS) return
    val byWindow = untilWindow != null && left == untilWindow
    val key = if (byWindow) "w${next!!.start}" else "q${Apps.startOfDay()}$current"
    if (warned == key) return
    warned = key
    val minutes = ((left + 59_999) / 60_000).coerceAtLeast(1)
    val body = if (byWindow) "Ensuite : ${next!!.title}." else "Ta limite du jour approche."
    (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
      .notify(4103, notification(CHANNEL_WARN, "Il te reste $minutes min de temps libre", body, ongoing = false))
  }

  private fun notification(channel: String, title: String, body: String, ongoing: Boolean = true) =
    NotificationCompat.Builder(this, channel)
      .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
      .setContentTitle(title)
      .setContentText(body)
      .setOngoing(ongoing)
      .setAutoCancel(!ongoing)
      .setContentIntent(PendingIntent.getActivity(this, 3, lifeos(), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
      .build()

  private fun lifeos(): Intent =
    (packageManager.getLaunchIntentForPackage(packageName) ?: Intent()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

  // ---------- Écran de rappel ----------

  private fun show(pkg: String, block: Block, now: Long) {
    if (overlay != null && overlayFor != pkg) hide()
    if (overlay == null) build(pkg)
    val until = block.until
    overlayText?.text = buildString {
      append(block.title)
      if (until != null) {
        append("\n\nJusqu’à ").append(SimpleDateFormat("HH:mm", Locale.FRANCE).format(Date(until)))
        append(" · encore ").append(duration(until - now))
      } else {
        append("\n\nElle sera de nouveau accessible demain.")
      }
      if (rules.goal.isNotEmpty()) append("\n\nTon objectif : ").append(rules.goal)
      if (rules.alternative.isNotEmpty()) append("\n\nÀ la place : ").append(rules.alternative)
    }
  }

  private fun build(pkg: String) {
    val density = resources.displayMetrics.density
    fun dp(v: Int) = (v * density).toInt()
    val label = try {
      packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
    } catch (_: Exception) {
      "Cette application"
    }
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setPadding(dp(28), dp(48), dp(28), dp(48))
      setBackgroundColor(Color.parseColor("#0A0F1C"))
      isClickable = true
    }
    fun text(value: String, size: Float, color: Int, bold: Boolean) = TextView(this).apply {
      text = value
      textSize = size
      setTextColor(color)
      gravity = Gravity.CENTER
      if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
    }
    fun button(value: String, color: String, action: () -> Unit) = Button(this).apply {
      text = value
      isAllCaps = false
      textSize = 16f
      setTextColor(Color.WHITE)
      background = GradientDrawable().apply { cornerRadius = dp(14).toFloat(); setColor(Color.parseColor(color)) }
      setOnClickListener { action() }
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(52)).apply { topMargin = dp(12) }
    }
    root.addView(text("$label est limitée pour le moment", 24f, Color.WHITE, true))
    val details = text("", 17f, Color.parseColor("#98A4BD"), false).apply { setPadding(0, dp(20), 0, dp(20)) }
    root.addView(details)
    root.addView(button("Quitter l’application", "#2F63E0") {
      leave(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    })
    root.addView(button("Ouvrir LIFEOS", "#1E273A") { leave(lifeos()) })
    if (rules.allowBypass) {
      root.addView(button("Continuer 5 minutes", "#131A2A") {
        bypassPkg = pkg
        bypassUntil = System.currentTimeMillis() + 5 * 60_000
        hide()
      })
    }
    val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
    } else {
      @Suppress("DEPRECATION")
      WindowManager.LayoutParams.TYPE_PHONE
    }
    val params = WindowManager.LayoutParams(
      WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT, type,
      WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN, PixelFormat.OPAQUE,
    )
    (getSystemService(Context.WINDOW_SERVICE) as WindowManager).addView(root, params)
    overlay = root
    overlayText = details
    overlayFor = pkg
  }

  private fun leave(intent: Intent) {
    startActivity(intent)
    hiddenUntil = System.currentTimeMillis() + 2_000 // le temps que l'autre écran s'ouvre
    hide()
  }

  private fun hide() {
    overlay?.let {
      try {
        (getSystemService(Context.WINDOW_SERVICE) as WindowManager).removeView(it)
      } catch (_: IllegalArgumentException) {
        // déjà retiré par le système
      }
    }
    overlay = null
    overlayText = null
    overlayFor = null
  }

  private fun duration(ms: Long): String {
    val min = ((ms + 59_999) / 60_000).coerceAtLeast(1)
    return if (min < 60) "$min min" else "${min / 60} h ${(min % 60).toString().padStart(2, '0')}"
  }

  override fun onDestroy() {
    if (instance === this) instance = null
    main.removeCallbacksAndMessages(null)
    hide()
    super.onDestroy()
  }

  companion object {
    @Volatile
    internal var instance: GuardService? = null
    private const val CHANNEL = "lifeos_distractions"
    private const val CHANNEL_WARN = "lifeos_fin_temps_libre"
  }
}
