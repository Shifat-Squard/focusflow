import Foundation
import AVKit
import AVFoundation
import UIKit
import React

/**
 * FloatingTimerPiP
 *
 * iOS "floating timer" implementation using Picture-in-Picture.
 *
 * Why PiP (and not a true overlay)?
 * - iOS does not allow apps to draw over other apps (no SYSTEM_ALERT_WINDOW
 *   equivalent). The only sanctioned way to keep visible UI on top of other
 *   apps is Picture-in-Picture (AVPictureInPictureController).
 *
 * How this works:
 * 1. We create an AVSampleBufferDisplayLayer and render the timer (time,
 *    mode, progress ring) into a CVPixelBuffer using CoreGraphics.
 * 2. We wrap the layer in an AVPictureInPictureController.ContentSource.
 * 3. We start PiP when JS calls `show(payload)`. The system renders the PiP
 *    window; the user can drag it and snap it to corners (system-managed).
 * 4. We push a new frame every time JS calls `update(payload)`.
 * 5. Play/pause is surfaced via PiP remote commands / callbacks to JS.
 *
 * Limitations (be honest):
 * - PiP requires the "Audio, AirPlay, and Picture in Picture" background mode.
 * - The PiP window is system-controlled (size/position/snap) — unlike Android,
 *   we cannot make it a custom-shaped 72dp bubble.
 * - Apple requires a meaningful video layer; a timer rendered as frames is a
 *   common workaround, but App Review may scrutinize it. For a production
 *   release, pair this with a real content use case or prefer Live Activities.
 *
 * Fallback (recommended for iOS 16.1+):
 * - Live Activities (ActivityKit) + Dynamic Island show the timer on the Lock
 *   Screen and Dynamic Island without PiP. This is the most "iOS-native" UX.
 *   See README.md for the Live Activity integration plan.
 */
@objc(FloatingTimer)
class FloatingTimer: RCTEventEmitter {

  // MARK: - RCTEventEmitter

  override static func requiresMainQueueSetup() -> Bool { return true }

  override func supportedEvents() -> [String]! {
    return [
      "FloatingTimer:onPlayPause",
      "FloatingTimer:onStop",
      "FloatingTimer:onSkip",
      "FloatingTimer:onOpenApp",
      "FloatingTimer:onDismissed",
      "FloatingTimer:onPipClosed",
      "FloatingTimer:onPermissionResult"
    ]
  }

  private var hasListeners = false
  override func startObserving() { hasListeners = true }
  override func stopObserving() { hasListeners = false }

  // MARK: - State

  private var pipController: AVPictureInPictureController?
  private var displayLayer: AVSampleBufferDisplayLayer?
  private var pipContainerView: UIView?
  private var statusObservation: NSKeyValueObservation?

  private var isRunning: Bool = false
  private var remainingSeconds: Int = 0
  private var totalSeconds: Int = 1
  private var mode: String = "focus"
  private var cycle: Int = 1
  private var totalCycles: Int = 4

  private let frameSize = CGSize(width: 320, height: 320) // PiP renders this scaled
  private let ciContext = CIContext()

  // MARK: - Event emitter

  private func emit(_ name: String, body: [String: Any]? = nil) {
    guard hasListeners else { return }
    sendEvent(withName: name, body: body ?? [:])
  }

  // MARK: - Permission / capability

  @objc
  func checkPiPSupported(_ resolve: @escaping RCTPromiseResolveBlock,
                         reject: @escaping RCTPromiseRejectBlock) {
    if #available(iOS 15.0, *) {
      resolve(AVPictureInPictureController.isPictureInPictureSupported())
    } else {
      resolve(false)
    }
  }

  // Android parity — on iOS this maps to PiP support.
  @objc
  func checkOverlayPermission(_ resolve: @escaping RCTPromiseResolveBlock,
                              reject: @escaping RCTPromiseRejectBlock) {
    checkPiPSupported(resolve, reject: reject)
  }

  @objc
  func requestOverlayPermission(_ resolve: @escaping RCTPromiseResolveBlock,
                                reject: @escaping RCTPromiseRejectBlock) {
    // No runtime permission prompt for PiP. Return whether it's supported.
    checkPiPSupported(resolve, reject: reject)
  }

  // MARK: - Show / Hide / Update

  @objc
  func show(_ payload: NSDictionary,
            resolve: @escaping RCTPromiseResolveBlock,
            reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      do {
        try self.startPiP(with: payload)
        resolve(true)
      } catch {
        reject("PIP_SHOW_FAILED", "Failed to start Picture-in-Picture: \(error.localizedDescription)", error)
      }
    }
  }

  @objc
  func hide(_ resolve: @escaping RCTPromiseResolveBlock,
            reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      self.stopPiP()
      resolve(true)
    }
  }

  @objc
  func update(_ payload: NSDictionary,
              resolve: @escaping RCTPromiseResolveBlock,
              reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      self.applyPayload(payload)
      self.pushFrame()
      resolve(nil)
    }
  }

  // MARK: - PiP lifecycle

  private func startPiP(with payload: NSDictionary) throws {
    guard #available(iOS 15.0, *) else {
      throw NSError(domain: "FocusFlow", code: 1, userInfo: [
        NSLocalizedDescriptionKey: "Picture-in-Picture requires iOS 15+"
      ])
    }
    guard AVPictureInPictureController.isPictureInPictureSupported() else {
      throw NSError(domain: "FocusFlow", code: 2, userInfo: [
        NSLocalizedDescriptionKey: "Picture-in-Picture is not supported on this device"
      ])
    }

    applyPayload(payload)

    // Configure audio session for PiP.
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playback, mode: .moviePlayback, options: [.mixWithOthers])
    try session.setActive(true)

    // Build the sample-buffer display layer that PiP will render.
    let layer = AVSampleBufferDisplayLayer()
    layer.videoGravity = .resizeAspect
    layer.frame = CGRect(origin: .zero, size: frameSize)

    // The layer must be hosted in a view that is in the window hierarchy.
    let container = UIView(frame: CGRect(origin: .zero, size: frameSize))
    container.backgroundColor = UIColor(red: 14/255, green: 15/255, blue: 18/255, alpha: 1)
    container.layer.addSublayer(layer)

    // Attach to the key window (off-screen is fine; PiP captures the layer).
    if let window = UIApplication.shared.connectedScenes
      .compactMap({ $0 as? UIWindowScene })
      .flatMap({ $0.windows })
      .first(where: { $0.isKeyWindow }) {
      container.frame = CGRect(x: -frameSize.width - 10, y: -frameSize.height - 10,
                               width: frameSize.width, height: frameSize.height)
      window.addSubview(container)
    }

    self.displayLayer = layer
    self.pipContainerView = container

    // Create the PiP controller.
    let source = AVPictureInPictureController.ContentSource(sampleBufferDisplayLayer: layer, playbackDelegate: self)
    let controller = AVPictureInPictureController(contentSource: source)
    controller.delegate = self
    // Note: do not use private KVC like setValue(_:forKey:"controlsStyle") in
    // production/App Store builds. The system chooses appropriate PiP controls
    // based on the playback delegate we provide.
    self.pipController = controller

    // Push the first frame before starting.
    pushFrame()

    // Start PiP. Note: on iOS, startPictureInPicture must be called from a
    // user-initiated context in production; calling it from a button tap in
    // JS is usually acceptable.
    if controller.isPictureInPicturePossible {
      controller.startPictureInPicture()
    } else {
      // Observe until possible, then start.
      statusObservation = controller.observe(\.isPictureInPicturePossible, options: [.new]) { [weak self] ctrl, change in
        guard let self = self, change.newValue == true else { return }
        DispatchQueue.main.async {
          if !ctrl.isPictureInPictureActive {
            ctrl.startPictureInPicture()
          }
          self.statusObservation = nil
        }
      }
    }
  }

  private func stopPiP() {
    statusObservation = nil
    if let controller = pipController, controller.isPictureInPictureActive {
      controller.stopPictureInPicture()
    }
    pipController?.delegate = nil
    pipController = nil
    displayLayer = nil
    pipContainerView?.removeFromSuperview()
    pipContainerView = nil
  }

  // MARK: - Payload / rendering

  private func applyPayload(_ payload: NSDictionary) {
    if let v = payload["remainingSeconds"] as? Int { remainingSeconds = v }
    if let v = payload["totalSeconds"] as? Int { totalSeconds = max(1, v) }
    if let v = payload["mode"] as? String { mode = v }
    if let v = payload["isRunning"] as? Bool { isRunning = v }
    if let v = payload["cycle"] as? Int { cycle = v }
    if let v = payload["totalCycles"] as? Int { totalCycles = v }
  }

  private func pushFrame() {
    guard let layer = displayLayer else { return }
    guard let sampleBuffer = renderTimerFrame() else { return }

    // Flush if needed, then enqueue.
    if layer.status == .failed {
      layer.flush()
    }
    if layer.isReadyForMoreMediaData {
      layer.enqueue(sampleBuffer)
    }
  }

  /**
   * Render the current timer state into a CMSampleBuffer.
   * This is what the PiP window displays.
   */
  private func renderTimerFrame() -> CMSampleBuffer? {
    let width = Int(frameSize.width)
    let height = Int(frameSize.height)

    var pixelBuffer: CVPixelBuffer?
    let attrs: [String: Any] = [
      kCVPixelBufferCGImageCompatibilityKey as String: true,
      kCVPixelBufferCGBitmapContextCompatibilityKey as String: true,
      kCVPixelBufferIOSurfacePropertiesKey as String: [:]
    ]
    let status = CVPixelBufferCreate(
      kCFAllocatorDefault, width, height,
      kCVPixelFormatType_32BGRA, attrs as CFDictionary, &pixelBuffer
    )
    guard status == kCVReturnSuccess, let buffer = pixelBuffer else { return nil }

    CVPixelBufferLockBaseAddress(buffer, [])
    defer { CVPixelBufferUnlockBaseAddress(buffer, []) }

    guard let baseAddress = CVPixelBufferGetBaseAddress(buffer) else { return nil }
    let bytesPerRow = CVPixelBufferGetBytesPerRow(buffer)
    let colorSpace = CGColorSpaceCreateDeviceRGB()
    guard let ctx = CGContext(
      data: baseAddress,
      width: width,
      height: height,
      bitsPerComponent: 8,
      bytesPerRow: bytesPerRow,
      space: colorSpace,
      bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
    ) else { return nil }

    // Flip to UIKit coordinates.
    ctx.translateBy(x: 0, y: CGFloat(height))
    ctx.scaleBy(x: 1, y: -1)

    drawTimer(in: ctx, size: CGSize(width: width, height: height))

    // Wrap pixel buffer in CMSampleBuffer.
    var formatDesc: CMVideoFormatDescription?
    CMVideoFormatDescriptionCreateForImageBuffer(allocator: kCFAllocatorDefault, imageBuffer: buffer, formatDescriptionOut: &formatDesc)
    guard let format = formatDesc else { return nil }

    var timing = CMSampleTimingInfo(
      duration: CMTime(value: 1, timescale: 30),
      presentationTimeStamp: CMClockGetTime(CMClockGetHostTimeClock()),
      decodeTimeStamp: .invalid
    )
    var sampleBuffer: CMSampleBuffer?
    CMSampleBufferCreateReadyWithImageBuffer(
      allocator: kCFAllocatorDefault,
      imageBuffer: buffer,
      formatDescription: format,
      sampleTiming: &timing,
      sampleBufferOut: &sampleBuffer
    )
    return sampleBuffer
  }

  private func drawTimer(in ctx: CGContext, size: CGSize) {
    let w = size.width
    let h = size.height
    let center = CGPoint(x: w / 2, y: h / 2)
    let radius = min(w, h) * 0.38

    // Background
    ctx.setFillColor(UIColor(red: 14/255, green: 15/255, blue: 18/255, alpha: 1).cgColor)
    ctx.fill(CGRect(origin: .zero, size: size))

    let accent = modeUIColor(mode)

    // Track ring
    ctx.setStrokeColor(UIColor(white: 1, alpha: 0.12).cgColor)
    ctx.setLineWidth(14)
    ctx.addArc(center: center, radius: radius, startAngle: 0, endAngle: CGFloat.pi * 2, clockwise: false)
    ctx.strokePath()

    // Progress ring
    let progress = CGFloat(max(0, min(1, Double(totalSeconds - remainingSeconds) / Double(max(1, totalSeconds)))))
    let startAngle = -CGFloat.pi / 2
    let endAngle = startAngle + (CGFloat.pi * 2 * progress)
    ctx.setStrokeColor(accent.cgColor)
    ctx.setLineWidth(14)
    ctx.setLineCap(.round)
    ctx.addArc(center: center, radius: radius, startAngle: startAngle, endAngle: endAngle, clockwise: false)
    ctx.strokePath()

    // Time text
    let timeStr = formatTime(remainingSeconds) as NSString
    let timeFont = UIFont.monospacedDigitSystemFont(ofSize: 54, weight: .bold)
    let timeAttrs: [NSAttributedString.Key: Any] = [
      .font: timeFont,
      .foregroundColor: UIColor(white: 0.96, alpha: 1)
    ]
    let timeSize = timeStr.size(withAttributes: timeAttrs)
    let timeRect = CGRect(x: center.x - timeSize.width / 2, y: center.y - timeSize.height / 2 - 10,
                          width: timeSize.width, height: timeSize.height)
    timeStr.draw(in: timeRect, withAttributes: timeAttrs)

    // Mode label
    let modeStr = shortModeLabel(mode) as NSString
    let modeFont = UIFont.systemFont(ofSize: 18, weight: .heavy)
    let modeAttrs: [NSAttributedString.Key: Any] = [
      .font: modeFont,
      .foregroundColor: accent,
      .kern: 2.0
    ]
    let modeSize = modeStr.size(withAttributes: modeAttrs)
    let modeRect = CGRect(x: center.x - modeSize.width / 2, y: center.y + 28,
                          width: modeSize.width, height: modeSize.height)
    modeStr.draw(in: modeRect, withAttributes: modeAttrs)

    // Running indicator
    let dotColor = isRunning ? accent : UIColor(white: 0.45, alpha: 1)
    ctx.setFillColor(dotColor.cgColor)
    let dotRect = CGRect(x: center.x - 5, y: center.y + 56, width: 10, height: 10)
    ctx.fillEllipse(in: dotRect)
  }

  // MARK: - Helpers

  private func formatTime(_ total: Int) -> String {
    let clamped = max(0, total)
    let h = clamped / 3600
    let m = (clamped % 3600) / 60
    let s = clamped % 60
    if h > 0 { return String(format: "%d:%02d:%02d", h, m, s) }
    return String(format: "%02d:%02d", m, s)
  }

  private func shortModeLabel(_ m: String) -> String {
    switch m {
    case "focus": return "FOCUS"
    case "shortBreak": return "BREAK"
    case "longBreak": return "REST"
    case "memorize": return "RECALL"
    default: return "FOCUS"
    }
  }

  private func modeUIColor(_ m: String) -> UIColor {
    switch m {
    case "focus":      return UIColor(red: 184/255, green: 1, blue: 92/255, alpha: 1)
    case "shortBreak": return UIColor(red: 125/255, green: 211/255, blue: 252/255, alpha: 1)
    case "longBreak":  return UIColor(red: 196/255, green: 181/255, blue: 253/255, alpha: 1)
    case "memorize":   return UIColor(red: 251/255, green: 191/255, blue: 36/255, alpha: 1)
    default:           return UIColor(red: 184/255, green: 1, blue: 92/255, alpha: 1)
    }
  }
}

// MARK: - AVPictureInPictureControllerDelegate

@available(iOS 15.0, *)
extension FloatingTimer: AVPictureInPictureControllerDelegate {
  func pictureInPictureControllerDidStartPictureInPicture(_ pictureInPictureController: AVPictureInPictureController) {
    // PiP is now visible.
  }

  func pictureInPictureControllerDidStopPictureInPicture(_ pictureInPictureController: AVPictureInPictureController) {
    emit("FloatingTimer:onPipClosed")
  }

  func pictureInPictureController(_ pictureInPictureController: AVPictureInPictureController,
                                  failedToStartPictureInPictureWithError error: Error) {
    emit("FloatingTimer:onPipClosed", body: ["error": error.localizedDescription])
  }
}

// MARK: - AVPictureInPictureSampleBufferPlaybackDelegate

@available(iOS 15.0, *)
extension FloatingTimer: AVPictureInPictureSampleBufferPlaybackDelegate {
  func pictureInPictureController(_ pictureInPictureController: AVPictureInPictureController,
                                  setPlaying playing: Bool) {
    // The user tapped the PiP play/pause control.
    isRunning = playing
    emit("FloatingTimer:onPlayPause", body: ["isRunning": playing])
    pushFrame()
  }

  func pictureInPictureControllerTimeRangeForPlayback(_ pictureInPictureController: AVPictureInPictureController) -> CMTimeRange {
    // Return a synthetic time range so the PiP scrubber reflects progress.
    let duration = CMTime(seconds: Double(max(1, totalSeconds)), preferredTimescale: 1)
    return CMTimeRange(start: .zero, duration: duration)
  }

  func pictureInPictureControllerIsPlaybackPaused(_ pictureInPictureController: AVPictureInPictureController) -> Bool {
    return !isRunning
  }

  func pictureInPictureController(_ pictureInPictureController: AVPictureInPictureController,
                                  didTransitionToRenderSize newRenderSize: CMVideoDimensions) {
    // PiP window resized; we could re-render at a matching resolution.
    pushFrame()
  }

  func pictureInPictureController(_ pictureInPictureController: AVPictureInPictureController,
                                  skipByInterval skipInterval: CMTime,
                                  completion completionHandler: @escaping () -> Void) {
    // Forward skip as a "skip phase" action.
    emit("FloatingTimer:onSkip")
    completionHandler()
  }
}
