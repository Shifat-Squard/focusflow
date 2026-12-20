package com.focusflow.overlay

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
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

    /** Non-null while the user is on the overlay-permission settings screen. */
    private var pendingPermissionPromise: Promise? = null

    companion object {
        const val NAME = "FloatingTimer"
        private const val REQ_OVERLAY_PERMISSION = 5467

        /** Upper bound on how long we wait for the settings screen to come back. */
        private const val PERMISSION_TIMEOUT_MS = 120_000L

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

    /**
     * Resolves with the REAL grant state, not with "the settings screen opened".
     *
     * The previous implementation resolved `true` as soon as the intent launched.
     * The JS layer treated that as "granted", enabled the floating timer, and the
     * overlay sync path then called show() -> requestPermission() again on the next
     * store tick, bouncing the user back to Android Settings forever.
     *
     * ACTION_MANAGE_OVERLAY_PERMISSION has no dialog, so we launch it for a result
     * and re-read Settings.canDrawOverlays() when the user comes back. A timeout
     * covers OEM settings screens that never return a result.
     */
    @ReactMethod
    fun requestOverlayPermission(promise: Promise) {
        if (canDrawOverlays()) {
            promise.resolve(true)
            return
        }

        // A prompt is already on screen (or pending): never launch a second one.
        if (pendingPermissionPromise != null) {
            promise.resolve(false)
            return
        }

        val activity: Activity? = reactContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "No current activity to request overlay permission from.")
            return
        }

        pendingPermissionPromise = promise
        try {
            reactContext.addActivityEventListener(activityEventListener)
        } catch (_: Exception) {
        }

        // Safety net: resolve from the actual setting if no activity result arrives.
        mainHandler.removeCallbacks(permissionTimeoutRunnable)
        mainHandler.postDelayed(permissionTimeoutRunnable, PERMISSION_TIMEOUT_MS)

        try {
            // ACTION_MANAGE_OVERLAY_PERMISSION takes the user to the system
            // settings screen for this specific app. There is no in-app dialog
            // for this permission — this is the official Android flow.
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:${reactContext.packageName}")
            )
            activity.startActivityForResult(intent, REQ_OVERLAY_PERMISSION)
        } catch (e: Exception) {
            // Fallback: open the generic overlay settings list.
            try {
                val fallback = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION)
                activity.startActivityForResult(fallback, REQ_OVERLAY_PERMISSION)
            } catch (_: Exception) {
                // Neither intent could be launched: report "not granted" rather than
                // leaving the JS promise hanging or claiming a false success.
                // finishPermissionRequest() also emits onPermissionResult{granted:false}.
                finishPermissionRequest()
            }
        }
    }

    private val mainHandler = Handler(Looper.getMainLooper())

    private val permissionTimeoutRunnable = Runnable {
        if (pendingPermissionPromise != null) {
            finishPermissionRequest()
        }
    }

    private val activityEventListener = object : ActivityEventListener {
        override fun onActivityResult(
            activity: Activity?,
            requestCode: Int,
            resultCode: Int,
            data: Intent?
        ) {
            if (requestCode != REQ_OVERLAY_PERMISSION) return
            // The settings screen gives us no usable resultCode for this
            // permission; the truth is always re-read from Settings.canDrawOverlays.
            finishPermissionRequest()
        }

        override fun onNewIntent(intent: Intent?) {
            // Returning to a single-instance MainActivity is another signal that the
            // user left the settings screen.
            if (pendingPermissionPromise != null) finishPermissionRequest()
        }
    }

    private fun finishPermissionRequest() {
        val promise = pendingPermissionPromise ?: return
        pendingPermissionPromise = null
        try {
            reactContext.removeActivityEventListener(activityEventListener)
        } catch (_: Exception) {
        }
        mainHandler.removeCallbacks(permissionTimeoutRunnable)

        val granted = canDrawOverlays()
        promise.resolve(granted)
        // Notify JS so the permission card can react even if it unmounted/remounted.
        sendEvent(EVENT_PERMISSION_RESULT, Arguments.createMap().apply {
            putBoolean("granted", granted)
        })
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
