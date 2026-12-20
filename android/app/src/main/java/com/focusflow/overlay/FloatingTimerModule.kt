package com.focusflow.overlay

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * FloatingTimerModule
 *
 * React Native bridge for the Android floating timer overlay.
 *
 * Responsibilities:
 * - Check / request SYSTEM_ALERT_WINDOW ("Display over other apps") permission.
 * - Start/stop/update the FloatingTimerService that renders the overlay bubble.
 * - Emit events back to JS when the user interacts with the bubble.
 *
 * JS surface (see src/native/FloatingTimer.ts):
 *   checkOverlayPermission(): Promise<boolean>
 *   requestOverlayPermission(): Promise<boolean>
 *   show(payload): Promise<boolean>
 *   hide(): Promise<boolean>
 *   update(payload): Promise<void>
 *   isShowing(): Promise<boolean>
 */
class FloatingTimerModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    companion object {
        const val NAME = "FloatingTimer"
        private const val REQ_OVERLAY_PERMISSION = 5467

        // Event names — must match src/native/FloatingTimer.ts
        const val EVENT_PLAY_PAUSE = "FloatingTimer:onPlayPause"
        const val EVENT_STOP = "FloatingTimer:onStop"
        const val EVENT_SKIP = "FloatingTimer:onSkip"
        const val EVENT_OPEN_APP = "FloatingTimer:onOpenApp"
        const val EVENT_DISMISSED = "FloatingTimer:onDismissed"
        const val EVENT_PERMISSION_RESULT = "FloatingTimer:onPermissionResult"

        @Volatile
        private var instance: FloatingTimerModule? = null

        fun emitEvent(eventName: String, params: WritableMap? = null) {
            instance?.sendEvent(eventName, params)
        }
    }

    init {
        instance = this
        FloatingTimerService.onPlayPause = { emitEvent(EVENT_PLAY_PAUSE) }
        FloatingTimerService.onStop = { emitEvent(EVENT_STOP) }
        FloatingTimerService.onSkip = { emitEvent(EVENT_SKIP) }
        FloatingTimerService.onOpenApp = { emitEvent(EVENT_OPEN_APP) }
        FloatingTimerService.onDismissed = { emitEvent(EVENT_DISMISSED) }
    }

    override fun getName(): String = NAME

    private fun sendEvent(eventName: String, params: WritableMap?) {
        if (!reactContext.hasActiveReactInstance()) return
        reactContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(eventName, params)
    }

    // Required by RN event emitter contract.
    @ReactMethod
    fun addListener(eventName: String) {
        // No-op; kept for RN NativeEventEmitter compatibility.
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        // No-op; kept for RN NativeEventEmitter compatibility.
    }

    // ---------------------------------------------------------------------
    // Permission
    // ---------------------------------------------------------------------

    @ReactMethod
    fun checkOverlayPermission(promise: Promise) {
        try {
            val granted = canDrawOverlays()
            promise.resolve(granted)
        } catch (e: Exception) {
            promise.reject("OVERLAY_PERMISSION_CHECK_FAILED", e)
        }
    }

    @ReactMethod
    fun requestOverlayPermission(promise: Promise) {
        val activity: Activity? = reactContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "No current activity to request overlay permission from.")
            return
        }

        if (canDrawOverlays()) {
            promise.resolve(true)
            return
        }

        try {
            // ACTION_MANAGE_OVERLAY_PERMISSION takes the user to the system
            // settings screen for this specific app. There is no in-app dialog
            // for this permission — this is the official Android flow.
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:${reactContext.packageName}")
            )
            activity.startActivity(intent)

            // We cannot get an synchronous result from this settings screen.
            // The JS side re-checks on AppState 'active' (see FloatingTimerPermissionCard).
            // Resolve true to indicate the settings screen was opened successfully.
            promise.resolve(true)
        } catch (e: Exception) {
            // Fallback: open the generic overlay settings list.
            try {
                val fallback = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION)
                activity.startActivity(fallback)
                promise.resolve(true)
            } catch (e2: Exception) {
                promise.reject("OVERLAY_PERMISSION_REQUEST_FAILED", e2)
            }
        }
    }

    private fun canDrawOverlays(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(reactContext)
        } else {
            true
        }
    }

    // ---------------------------------------------------------------------
    // Overlay controls
    // ---------------------------------------------------------------------

    @ReactMethod
    fun show(payload: ReadableMap, promise: Promise) {
        try {
            if (!canDrawOverlays()) {
                promise.resolve(false)
                return
            }

            val intent = Intent(reactContext, FloatingTimerService::class.java).apply {
                action = FloatingTimerService.ACTION_SHOW
                putPayloadExtras(this, payload)
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                reactContext.startForegroundService(intent)
            } else {
                reactContext.startService(intent)
            }

            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("OVERLAY_SHOW_FAILED", e)
        }
    }

    @ReactMethod
    fun hide(promise: Promise) {
        try {
            val intent = Intent(reactContext, FloatingTimerService::class.java).apply {
                action = FloatingTimerService.ACTION_HIDE
            }
            reactContext.startService(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("OVERLAY_HIDE_FAILED", e)
        }
    }

    @ReactMethod
    fun update(payload: ReadableMap, promise: Promise) {
        try {
            if (!FloatingTimerService.isShowing) {
                promise.resolve(null)
                return
            }
            val intent = Intent(reactContext, FloatingTimerService::class.java).apply {
                action = FloatingTimerService.ACTION_UPDATE
                putPayloadExtras(this, payload)
            }
            reactContext.startService(intent)
            promise.resolve(null)
        } catch (e: Exception) {
            promise.reject("OVERLAY_UPDATE_FAILED", e)
        }
    }

    @ReactMethod
    fun isShowing(promise: Promise) {
        promise.resolve(FloatingTimerService.isShowing)
    }

    private fun putPayloadExtras(intent: Intent, payload: ReadableMap) {
        if (payload.hasKey("remainingSeconds")) {
            intent.putExtra(FloatingTimerService.EXTRA_REMAINING, payload.getInt("remainingSeconds"))
        }
        if (payload.hasKey("totalSeconds")) {
            intent.putExtra(FloatingTimerService.EXTRA_TOTAL, payload.getInt("totalSeconds"))
        }
        if (payload.hasKey("mode")) {
            intent.putExtra(FloatingTimerService.EXTRA_MODE, payload.getString("mode"))
        }
        if (payload.hasKey("isRunning")) {
            intent.putExtra(FloatingTimerService.EXTRA_IS_RUNNING, payload.getBoolean("isRunning"))
        }
        if (payload.hasKey("cycle")) {
            intent.putExtra(FloatingTimerService.EXTRA_CYCLE, payload.getInt("cycle"))
        }
        if (payload.hasKey("totalCycles")) {
            intent.putExtra(FloatingTimerService.EXTRA_TOTAL_CYCLES, payload.getInt("totalCycles"))
        }
    }
}
