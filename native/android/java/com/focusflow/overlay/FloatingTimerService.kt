package com.focusflow.overlay

import android.animation.ValueAnimator
import android.app.*
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.PixelFormat
import android.graphics.Point
import android.graphics.drawable.LayerDrawable
import android.os.Build
import android.os.IBinder
import android.view.*
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.core.app.NotificationCompat
import com.focusflow.app.MainActivity
import com.focusflow.app.R
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * FloatingTimerService
 *
 * A foreground service that renders a draggable floating timer bubble over other
 * apps using WindowManager.TYPE_APPLICATION_OVERLAY.
 *
 * Why a foreground service?
 * - Android requires a foreground service to keep work alive while the app is
 *   backgrounded. The persistent notification also gives the user a clear way
 *   to see that FocusFlow is running and to return to it.
 *
 * UX:
 * - Bubble shows remaining time, a circular progress ring, and the current mode.
 * - Semi-transparent until touched.
 * - Drag to reposition; snaps to the nearest horizontal edge on release.
 * - Tap toggles pause/play.
 * - Long-press expands a small control panel (Pause/Resume, Skip, Stop, Open app).
 * - "Close" (X) on the expanded panel hides the overlay and notifies JS.
 *
 * JS <-> Native contract:
 * - JS calls show/update/hide via FloatingTimerModule (which starts this service).
 * - This service calls back into JS via FloatingTimerModule.emitEvent() through
 *   the static callbacks below.
 */
class FloatingTimerService : Service() {

    companion object {
        const val ACTION_SHOW = "com.focusflow.overlay.SHOW"
        const val ACTION_HIDE = "com.focusflow.overlay.HIDE"
        const val ACTION_UPDATE = "com.focusflow.overlay.UPDATE"

        const val EXTRA_REMAINING = "remainingSeconds"
        const val EXTRA_TOTAL = "totalSeconds"
        const val EXTRA_MODE = "mode"
        const val EXTRA_IS_RUNNING = "isRunning"
        const val EXTRA_CYCLE = "cycle"
        const val EXTRA_TOTAL_CYCLES = "totalCycles"

        private const val CHANNEL_ID = "focusflow_overlay"
        private const val NOTIF_ID = 4401

        @Volatile
        var isShowing: Boolean = false
            private set

        // Callbacks wired by FloatingTimerModule.
        var onPlayPause: (() -> Unit)? = null
        var onStop: (() -> Unit)? = null
        var onSkip: (() -> Unit)? = null
        var onOpenApp: (() -> Unit)? = null
        var onDismissed: (() -> Unit)? = null
    }

    private var windowManager: WindowManager? = null
    private var bubbleView: View? = null
    private var expandedView: View? = null
    private var bubbleParams: WindowManager.LayoutParams? = null
    private var expandedParams: WindowManager.LayoutParams? = null

    // Current state
    private var remainingSeconds: Int = 0
    private var totalSeconds: Int = 1
    private var mode: String = "focus"
    private var isRunning: Boolean = false
    private var cycle: Int = 1
    private var totalCycles: Int = 4

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_SHOW -> {
                readPayload(intent)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    startForeground(
                        NOTIF_ID,
                        buildNotification(),
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                    )
                } else {
                    startForeground(NOTIF_ID, buildNotification())
                }
                showBubble()
                updateBubbleUi()
            }
            ACTION_UPDATE -> {
                readPayload(intent)
                updateBubbleUi()
                updateExpandedUi()
                // Refresh notification silently (low importance ongoing).
                updateNotification()
            }
            ACTION_HIDE -> {
                hideBubble()
                hideExpanded()
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
            }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        hideBubble()
        hideExpanded()
        isShowing = false
        super.onDestroy()
    }

    // ---------------------------------------------------------------------
    // Payload
    // ---------------------------------------------------------------------

    private fun readPayload(intent: Intent) {
        remainingSeconds = intent.getIntExtra(EXTRA_REMAINING, remainingSeconds)
        totalSeconds = max(1, intent.getIntExtra(EXTRA_TOTAL, totalSeconds))
        mode = intent.getStringExtra(EXTRA_MODE) ?: mode
        isRunning = intent.getBooleanExtra(EXTRA_IS_RUNNING, isRunning)
        cycle = intent.getIntExtra(EXTRA_CYCLE, cycle)
        totalCycles = intent.getIntExtra(EXTRA_TOTAL_CYCLES, totalCycles)
    }

    // ---------------------------------------------------------------------
    // Bubble (collapsed)
    // ---------------------------------------------------------------------

    private fun showBubble() {
        if (bubbleView != null) return

        val inflater = getSystemService(Context.LAYOUT_INFLATER_SERVICE) as LayoutInflater
        val view = inflater.inflate(R.layout.floating_timer, null)
        bubbleView = view

        val layoutType =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            else
                @Suppress("DEPRECATION")
                WindowManager.LayoutParams.TYPE_PHONE

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            layoutType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = 24
            y = 300
        }

        bubbleParams = params
        attachDragBehavior(view, params)
        windowManager?.addView(view, params)
        isShowing = true
    }

    private fun hideBubble() {
        bubbleView?.let {
            try { windowManager?.removeView(it) } catch (_: Exception) {}
        }
        bubbleView = null
        bubbleParams = null
        isShowing = false
    }

    private fun updateBubbleUi() {
        val view = bubbleView ?: return
        val timeText = view.findViewById<TextView>(R.id.timerText)
        val modeText = view.findViewById<TextView>(R.id.modeText)
        val progress = view.findViewById<ProgressBar>(R.id.progressRing)
        val container = view.findViewById<LinearLayout>(R.id.bubbleContainer)
        val dot = view.findViewById<View>(R.id.runningDot)

        timeText.text = formatTime(remainingSeconds)
        modeText.text = shortModeLabel(mode)

        val pct = ((totalSeconds - remainingSeconds).toFloat() / totalSeconds.toFloat() * 100f)
            .toInt().coerceIn(0, 100)
        progress.max = 100
        progress.progress = pct

        // Tint by mode.
        val accent = modeColor(mode)
        modeText.setTextColor(accent)
        dot.background?.mutate()?.setTint(if (isRunning) accent else 0xFF6B7280.toInt())

        // Progress ring tint.
        //
        // `progressDrawable` for this ProgressBar is a LayerDrawable from
        // drawable/progress_ring.xml with two items: the translucent track
        // (@android:id/background) and the arc (@android:id/progress). Calling
        // setTint() on the whole LayerDrawable tints BOTH layers, so the track is
        // repainted in the accent color and the bubble looks like a full ring at
        // any progress value. Tint only the progress layer, and mutate() so the
        // shared constant-state drawable from resources is not altered globally.
        val drawable = progress.progressDrawable
        if (drawable is LayerDrawable) {
            drawable.findDrawableByLayerId(android.R.id.progress)
                ?.mutate()
                ?.setTint(accent)
        } else {
            drawable?.mutate()?.setTint(accent)
        }

        // Subtle alpha change when paused.
        container.alpha = if (isRunning) 0.92f else 0.78f

        // Update accessibility.
        view.contentDescription =
            "FocusFlow timer. ${modeLabel(mode)}. ${formatTime(remainingSeconds)} remaining. " +
            if (isRunning) "Running. Tap to pause." else "Paused. Tap to resume."
    }

    // ---------------------------------------------------------------------
    // Expanded panel (long-press)
    // ---------------------------------------------------------------------

    private fun showExpanded() {
        if (expandedView != null) return
        val inflater = getSystemService(Context.LAYOUT_INFLATER_SERVICE) as LayoutInflater
        val view = inflater.inflate(R.layout.floating_timer_expanded, null)
        expandedView = view

        val layoutType =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            else
                @Suppress("DEPRECATION")
                WindowManager.LayoutParams.TYPE_PHONE

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            layoutType,
            // Focusable so taps register cleanly on the expanded panel.
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            // Position near the bubble.
            val bp = bubbleParams
            x = (bp?.x ?: 24)
            y = ((bp?.y ?: 300) + 180)
        }
        expandedParams = params

        // Wire actions.
        view.findViewById<TextView>(R.id.btnPlayPause).setOnClickListener {
            onPlayPause?.invoke()
        }
        view.findViewById<TextView>(R.id.btnSkip).setOnClickListener {
            onSkip?.invoke()
            hideExpanded()
        }
        view.findViewById<TextView>(R.id.btnStop).setOnClickListener {
            onStop?.invoke()
            hideExpanded()
        }
        view.findViewById<TextView>(R.id.btnOpen).setOnClickListener {
            openApp()
            hideExpanded()
        }
        view.findViewById<TextView>(R.id.btnCloseOverlay).setOnClickListener {
            hideExpanded()
            hideBubble()
            onDismissed?.invoke()
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
        }
        view.findViewById<TextView>(R.id.btnDismiss).setOnClickListener {
            hideExpanded()
        }

        windowManager?.addView(view, params)
        updateExpandedUi()
    }

    private fun hideExpanded() {
        expandedView?.let {
            try { windowManager?.removeView(it) } catch (_: Exception) {}
        }
        expandedView = null
        expandedParams = null
    }

    private fun updateExpandedUi() {
        val view = expandedView ?: return
        view.findViewById<TextView>(R.id.expandedTitle).text = modeLabel(mode)
        view.findViewById<TextView>(R.id.expandedTime).text = formatTime(remainingSeconds)
        view.findViewById<TextView>(R.id.btnPlayPause).text = if (isRunning) "Pause" else "Resume"
        view.findViewById<TextView>(R.id.expandedCycle).text = "Cycle $cycle of $totalCycles"
    }

    // ---------------------------------------------------------------------
    // Drag + tap behavior
    // ---------------------------------------------------------------------

    private fun attachDragBehavior(view: View, params: WindowManager.LayoutParams) {
        var initialX = 0
        var initialY = 0
        var initialTouchX = 0f
        var initialTouchY = 0f
        var isDragging = false
        var downTime = 0L

        val touchSlop = dp(6).toFloat()
        val longPressMs = 350L

        val longPressRunnable = Runnable {
            if (!isDragging) {
                // Long press: expand.
                view.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
                view.alpha = 1f
                showExpanded()
            }
        }

        view.setOnTouchListener { v, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = params.x
                    initialY = params.y
                    initialTouchX = event.rawX
                    initialTouchY = event.rawY
                    isDragging = false
                    downTime = System.currentTimeMillis()
                    v.alpha = 1f
                    v.animate().scaleX(1.04f).scaleY(1.04f).setDuration(100).start()
                    v.postDelayed(longPressRunnable, longPressMs)
                    true
                }

                MotionEvent.ACTION_MOVE -> {
                    val dx = event.rawX - initialTouchX
                    val dy = event.rawY - initialTouchY
                    if (!isDragging && (abs(dx) > touchSlop || abs(dy) > touchSlop)) {
                        isDragging = true
                        v.removeCallbacks(longPressRunnable)
                    }
                    if (isDragging) {
                        params.x = initialX + dx.toInt()
                        params.y = initialY + dy.toInt()
                        windowManager?.updateViewLayout(v, params)
                    }
                    true
                }

                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    v.removeCallbacks(longPressRunnable)
                    v.animate().scaleX(1f).scaleY(1f).setDuration(120).start()
                    v.alpha = if (isRunning) 0.92f else 0.78f

                    val elapsed = System.currentTimeMillis() - downTime
                    val moved = isDragging

                    if (!moved && elapsed < longPressMs) {
                        // Tap: toggle play/pause.
                        v.performClick()
                        onPlayPause?.invoke()
                    } else if (moved) {
                        // Snap to nearest horizontal edge.
                        snapToEdge(v, params)
                    }
                    true
                }

                else -> false
            }
        }
    }

    private fun snapToEdge(view: View, params: WindowManager.LayoutParams) {
        val screenWidth = getScreenWidth()
        val viewWidth = view.width.takeIf { it > 0 } ?: dp(72)
        val mid = screenWidth / 2
        val targetX = if (params.x + viewWidth / 2 < mid) dp(12) else screenWidth - viewWidth - dp(12)

        val startX = params.x
        val animator = ValueAnimator.ofInt(startX, targetX).apply {
            duration = 180
            addUpdateListener {
                params.x = it.animatedValue as Int
                try { windowManager?.updateViewLayout(view, params) } catch (_: Exception) {}
            }
        }
        animator.start()

        // Also clamp Y so the bubble stays on screen.
        val screenHeight = getScreenHeight()
        val viewHeight = view.height.takeIf { it > 0 } ?: dp(72)
        val minY = dp(48)
        val maxY = screenHeight - viewHeight - dp(48)
        params.y = min(maxY, max(minY, params.y))
    }

    // ---------------------------------------------------------------------
    // Notification
    // ---------------------------------------------------------------------

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Focus timer overlay",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Keeps the FocusFlow floating timer active while you use other apps."
                setShowBadge(false)
            }
            val nm = getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(): Notification {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingFlags =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
            else PendingIntent.FLAG_UPDATE_CURRENT
        val pendingOpen = PendingIntent.getActivity(this, 1, openIntent, pendingFlags)

        val title = "${modeLabel(mode)} — ${formatTime(remainingSeconds)}"
        val text = if (isRunning) "Timer running. Tap to return to FocusFlow." else "Timer paused."

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(pendingOpen)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .build()
    }

    private fun updateNotification() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIF_ID, buildNotification())
    }

    // ---------------------------------------------------------------------
    // Helpers
    // ---------------------------------------------------------------------

    private fun openApp() {
        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        startActivity(intent)
        onOpenApp?.invoke()
    }

    private fun dp(value: Int): Int {
        val density = resources.displayMetrics.density
        return (value * density).toInt()
    }

    private fun getScreenWidth(): Int {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val windowMetrics = windowManager?.currentWindowMetrics
            val insets = windowMetrics?.windowInsets?.getInsetsIgnoringVisibility(
                android.view.WindowInsets.Type.systemBars()
            )
            (windowMetrics?.bounds?.width() ?: 1080) - (insets?.left ?: 0) - (insets?.right ?: 0)
        } else {
            val point = Point()
            @Suppress("DEPRECATION")
            windowManager?.defaultDisplay?.getSize(point)
            point.x
        }
    }

    private fun getScreenHeight(): Int {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val windowMetrics = windowManager?.currentWindowMetrics
            windowMetrics?.bounds?.height() ?: 1920
        } else {
            val point = Point()
            @Suppress("DEPRECATION")
            windowManager?.defaultDisplay?.getSize(point)
            point.y
        }
    }

    private fun formatTime(totalSeconds: Int): String {
        val clamped = max(0, totalSeconds)
        val h = clamped / 3600
        val m = (clamped % 3600) / 60
        val s = clamped % 60
        return if (h > 0) String.format("%d:%02d:%02d", h, m, s)
        else String.format("%02d:%02d", m, s)
    }

    private fun modeLabel(m: String): String = when (m) {
        "focus" -> "Focus"
        "shortBreak" -> "Short Break"
        "longBreak" -> "Long Break"
        "memorize" -> "Memorize"
        else -> "Focus"
    }

    private fun shortModeLabel(m: String): String = when (m) {
        "focus" -> "FOCUS"
        "shortBreak" -> "BREAK"
        "longBreak" -> "REST"
        "memorize" -> "RECALL"
        else -> "FOCUS"
    }

    private fun modeColor(m: String): Int = when (m) {
        "focus" -> 0xFFB8FF5C.toInt()      // lime
        "shortBreak" -> 0xFF7DD3FC.toInt()  // sky
        "longBreak" -> 0xFFC4B5FD.toInt()   // lavender
        "memorize" -> 0xFFFBBF24.toInt()    // amber
        else -> 0xFFB8FF5C.toInt()
    }
}
