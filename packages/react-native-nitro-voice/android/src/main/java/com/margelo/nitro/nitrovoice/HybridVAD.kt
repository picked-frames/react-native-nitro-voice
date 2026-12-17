package com.margelo.nitro.nitrovoice

import androidx.annotation.Keep
import com.facebook.proguard.annotations.DoNotStrip
import com.margelo.nitro.core.ArrayBuffer
import com.margelo.nitro.core.Promise
import com.k2fsa.sherpa.onnx.Vad
import com.k2fsa.sherpa.onnx.VadModelConfig
import com.k2fsa.sherpa.onnx.SileroVadModelConfig
import com.k2fsa.sherpa.onnx.TenVadModelConfig
import java.nio.ByteOrder

@Keep
@DoNotStrip
class HybridVAD : HybridVADSpec() {

  // State
  private var vad: Vad? = null
  private var onSpeechStartCallback: (() -> Unit)? = null
  private var onSpeechEndCallback: ((ArrayBuffer) -> Unit)? = null
  private var wasSpeaking = false

  private val processingThread = java.util.concurrent.Executors.newSingleThreadExecutor()

  // sherpa-onnx makes ONE speech/non-speech decision per acceptWaveform call and
  // can emit at most one segment per call, so audio must be fed one window at a
  // time. Anything left over after the last full window is carried into the next
  // call. Only ever touched on processingThread.
  private var pending = FloatArray(0)
  @Volatile private var configuredWindowSize = 0

  override val windowSize: Double
    get() = configuredWindowSize.toDouble()

  // MARK: - Initialize

  override fun initialize(config: VADConfig): Promise<Unit> {
    return Promise.async {
      val model = config.model ?: VADModel.SILERO
      // Silero requires exactly 512; TEN wants 160 or 256.
      val window = if (model == VADModel.TEN) 256 else 512

      val threshold = config.threshold?.toFloat() ?: 0.5f
      val minSilence = config.minSilenceDuration?.toFloat() ?: 0.5f
      val minSpeech = config.minSpeechDuration?.toFloat() ?: 0.25f
      val maxSpeech = config.maxSpeechDuration?.toFloat() ?: 20.0f

      val vadConfig = VadModelConfig(
        sileroVadModelConfig = if (model == VADModel.SILERO) {
          SileroVadModelConfig(
            model = config.modelPath,
            threshold = threshold,
            minSilenceDuration = minSilence,
            minSpeechDuration = minSpeech,
            windowSize = window,
            maxSpeechDuration = maxSpeech
          )
        } else SileroVadModelConfig(model = ""),
        tenVadModelConfig = if (model == VADModel.TEN) {
          TenVadModelConfig(
            model = config.modelPath,
            threshold = threshold,
            minSilenceDuration = minSilence,
            minSpeechDuration = minSpeech,
            windowSize = window,
            maxSpeechDuration = maxSpeech
          )
        } else TenVadModelConfig(model = ""),
        sampleRate = 16000,
        numThreads = config.numThreads.toThreadCount(1),
        provider = config.provider.toSherpaProvider(),
        debug = false
      )

      val type = if (model == VADModel.TEN) "ten" else "silero"
      vad = createOrExplain(
        "Failed to create VAD. Check the model file at: ${config.modelPath} — and that it matches model type '$type'."
      ) { Vad(null, vadConfig) }
      configuredWindowSize = window
    }
  }

  // MARK: - Start

  override fun start(
    onSpeechStart: () -> Unit,
    onSpeechEnd: (audio: ArrayBuffer) -> Unit
  ): () -> Unit {
    onSpeechStartCallback = onSpeechStart
    onSpeechEndCallback = onSpeechEnd
    wasSpeaking = false

    return {
      onSpeechStartCallback = null
      onSpeechEndCallback = null
    }
  }

  // MARK: - Process Chunk

  override fun processChunk(samples: ArrayBuffer): Unit {
    // An ArrayBuffer arriving from JS is non-owning: it is only safe to read
    // inside this synchronous call. Copy out of it before handing the data to
    // the processing thread.
    val floatBuffer = samples.getBuffer(false).order(ByteOrder.nativeOrder()).asFloatBuffer()
    val floats = FloatArray(floatBuffer.remaining())
    floatBuffer.get(floats)
    if (floats.isEmpty()) return

    processingThread.execute {
      val vadInstance = vad ?: return@execute
      val window = configuredWindowSize
      if (window <= 0) return@execute

      pending = if (pending.isEmpty()) floats else pending + floats

      var offset = 0
      while (pending.size - offset >= window) {
        vadInstance.acceptWaveform(pending.copyOfRange(offset, offset + window))
        offset += window

        val isSpeaking = vadInstance.isSpeechDetected()

        // Detect speech start
        if (isSpeaking && !wasSpeaking) {
          wasSpeaking = true
          onSpeechStartCallback?.invoke()
        }

        // Check for completed speech segments
        while (!vadInstance.empty()) {
          val segment = vadInstance.front()
          val segmentSamples = segment.samples

          if (segmentSamples.isNotEmpty()) {
            val buffer = ArrayBuffer.allocate(segmentSamples.size * 4) // Float = 4 bytes
            buffer.getBuffer(false).order(ByteOrder.nativeOrder()).asFloatBuffer().put(segmentSamples)
            onSpeechEndCallback?.invoke(buffer)
          }

          vadInstance.pop()
          wasSpeaking = false
        }
      }

      pending = if (offset > 0) pending.copyOfRange(offset, pending.size) else pending
    }
  }

  // MARK: - Reset / Destroy

  override fun reset(): Unit {
    // `pending` and the native VAD are only safe to touch on processingThread —
    // mutating them here would race an in-flight processChunk.
    runOnProcessingThread {
      vad?.reset()
      pending = FloatArray(0)
      wasSpeaking = false
    }
  }

  override fun destroy(): Unit {
    onSpeechStartCallback = null
    onSpeechEndCallback = null
    runOnProcessingThread {
      pending = FloatArray(0)
      vad?.release()
      vad = null
    }
    processingThread.shutdown()
  }

  /** Runs [block] on processingThread and waits for it, so native handles are
   *  never mutated concurrently with processChunk. Safe to call after shutdown. */
  private fun runOnProcessingThread(block: () -> Unit) {
    try {
      processingThread.submit(block).get()
    } catch (e: java.util.concurrent.RejectedExecutionException) {
      // Executor already shut down — nothing is running, so run inline.
      block()
    }
  }
}
