package com.margelo.nitro.nitrovoice

import androidx.annotation.Keep
import com.facebook.proguard.annotations.DoNotStrip
import com.margelo.nitro.core.ArrayBuffer
import com.margelo.nitro.core.Promise
import java.nio.ByteOrder

/**
 * Microphone capture on its own, for apps that want to own the recognition
 * step while still getting native capture (and, with NitroVAD, native
 * endpointing). Nothing here touches the network.
 */
@Keep
@DoNotStrip
class HybridAudio : HybridAudioSpec() {

  private var capture: AudioCaptureHelper? = null
  @Volatile private var configuredRate: Int = AudioCaptureHelper.DEFAULT_SAMPLE_RATE
  @Volatile private var isInitialized = false

  override val sampleRate: Double
    get() = if (isInitialized) configuredRate.toDouble() else 0.0

  override fun initialize(config: AudioConfig): Promise<Unit> {
    return Promise.async {
      configuredRate = config.sampleRate?.toInt() ?: AudioCaptureHelper.DEFAULT_SAMPLE_RATE
      isInitialized = true
    }
  }

  override fun start(
    onFrame: (samples: ArrayBuffer, sampleRate: Double) -> Unit
  ): Promise<Unit> {
    return Promise.async {
      if (!isInitialized) {
        throw IllegalStateException("Not initialized. Call initialize() first.")
      }
      // Replace any previous session rather than stacking taps.
      capture?.stop()

      val rate = configuredRate
      val rateDouble = rate.toDouble()
      val helper = AudioCaptureHelper(rate) { samples ->
        if (samples.isNotEmpty()) {
          val buffer = ArrayBuffer.allocate(samples.size * 4) // Float = 4 bytes
          buffer.getBuffer(false).order(ByteOrder.nativeOrder()).asFloatBuffer().put(samples)
          onFrame(buffer, rateDouble)
        }
      }
      helper.start()
      capture = helper
    }
  }

  override fun stop(): Unit {
    capture?.stop()
    capture = null
  }

  override fun destroy(): Unit {
    capture?.stop()
    capture = null
    isInitialized = false
  }
}
