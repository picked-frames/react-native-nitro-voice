package com.margelo.nitro.nitrovoice

import androidx.annotation.Keep
import com.facebook.proguard.annotations.DoNotStrip
import com.margelo.nitro.core.ArrayBuffer
import com.margelo.nitro.core.Promise
import com.k2fsa.sherpa.onnx.OnlineRecognizer
import com.k2fsa.sherpa.onnx.OnlineStream
import com.k2fsa.sherpa.onnx.OnlineRecognizerConfig
import com.k2fsa.sherpa.onnx.OnlineModelConfig
import com.k2fsa.sherpa.onnx.OnlineTransducerModelConfig
import com.k2fsa.sherpa.onnx.OnlineParaformerModelConfig
import com.k2fsa.sherpa.onnx.OnlineNeMoCtcModelConfig
import com.k2fsa.sherpa.onnx.OnlineZipformer2CtcModelConfig
import com.k2fsa.sherpa.onnx.OnlineToneCtcModelConfig
import com.k2fsa.sherpa.onnx.EndpointConfig
import com.k2fsa.sherpa.onnx.EndpointRule
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig
import com.k2fsa.sherpa.onnx.OfflineModelConfig
import com.k2fsa.sherpa.onnx.OfflineTransducerModelConfig
import com.k2fsa.sherpa.onnx.OfflineParaformerModelConfig
import com.k2fsa.sherpa.onnx.OfflineNemoEncDecCtcModelConfig
import com.k2fsa.sherpa.onnx.OfflineWhisperModelConfig
import com.k2fsa.sherpa.onnx.OfflineSenseVoiceModelConfig
import com.k2fsa.sherpa.onnx.OfflineZipformerCtcModelConfig
import com.k2fsa.sherpa.onnx.OfflineWenetCtcModelConfig
import com.k2fsa.sherpa.onnx.OfflineDolphinModelConfig
import com.k2fsa.sherpa.onnx.OfflineOmnilingualAsrCtcModelConfig
import com.k2fsa.sherpa.onnx.OfflineMedAsrCtcModelConfig
import com.k2fsa.sherpa.onnx.OfflineFireRedAsrCtcModelConfig
import com.k2fsa.sherpa.onnx.Vad
import com.k2fsa.sherpa.onnx.VadModelConfig
import com.k2fsa.sherpa.onnx.SileroVadModelConfig
import com.k2fsa.sherpa.onnx.TenVadModelConfig
import com.k2fsa.sherpa.onnx.FeatureConfig
import java.nio.ByteOrder

@Keep
@DoNotStrip
class HybridSTT : HybridSTTSpec() {

  // State. Every native handle here is created, used and released on
  // processingThread — sherpa's JNI casts these pointers without validating
  // them, so freeing one mid-decode is a crash, not an exception.
  private var onlineRecognizer: OnlineRecognizer? = null
  private var onlineStream: OnlineStream? = null
  private var offlineRecognizer: OfflineRecognizer? = null
  private var vad: Vad? = null
  private var audioCapture: AudioCaptureHelper? = null
  @Volatile private var isRunning = false
  private var modelConfig: STTConfig? = null

  // Callbacks
  private var onPartialCallback: ((String) -> Unit)? = null
  private var onFinalCallback: ((String) -> Unit)? = null
  private var onTranscriptCallback: ((String) -> Unit)? = null

  // Processing thread
  private val processingThread = java.util.concurrent.Executors.newSingleThreadExecutor()

  // Which pipeline processAudioChunk should feed. Without this, leftover handles
  // from a previous session can misroute audio.
  private enum class Mode { NONE, STREAMING, VAD_GATED }
  private var mode = Mode.NONE

  // Carries the sub-window remainder for the VAD-gated path. sherpa makes one
  // decision per acceptWaveform call, so audio has to be fed one window at a
  // time. Only ever touched on processingThread.
  private var vadPending = FloatArray(0)
  private var vadWindowSize = 512

  private companion object {
    /** Model families sherpa-onnx can run in streaming (online) mode. */
    val STREAMING_MODEL_TYPES = setOf(
      STTModelType.TRANSDUCER,
      STTModelType.NEMO_TRANSDUCER,
      STTModelType.PARAFORMER,
      STTModelType.NEMO_CTC,
      STTModelType.ZIPFORMER2_CTC,
      STTModelType.TONE_CTC,
    )

    /** Model families that only work in streaming mode. */
    val STREAMING_ONLY_MODEL_TYPES = setOf(
      STTModelType.ZIPFORMER2_CTC,
      STTModelType.TONE_CTC,
    )
  }

  // MARK: - Initialize

  override fun initialize(config: STTConfig): Promise<Unit> {
    return Promise.async {
      modelConfig = config
    }
  }

  // MARK: - Streaming Mode

  override fun startStreaming(
    onPartial: (text: String) -> Unit,
    onFinal: (text: String) -> Unit
  ): Promise<Unit> {
    return Promise.async {
      val config = modelConfig
        ?: throw IllegalStateException("Not initialized. Call initialize() first.")

      if (config.type !in STREAMING_MODEL_TYPES) {
        throw IllegalArgumentException(
          "Model type '${config.type}' is offline-only — use startVADGated() " +
          "instead of startStreaming()."
        )
      }

      // Stop feeding, then tear down any previous session.
      isRunning = false
      releaseAllHandles()

      onPartialCallback = onPartial
      onFinalCallback = onFinal

      val modelDir = config.modelDir
      val files = config.files
      fun path(override: String?, fallback: String) = "$modelDir/${override ?: fallback}"
      val singleFile = path(files?.model, "model.onnx")

      val onlineModelConfig = OnlineModelConfig(
        transducer = if (config.type == STTModelType.TRANSDUCER ||
                         config.type == STTModelType.NEMO_TRANSDUCER) {
          OnlineTransducerModelConfig(
            encoder = path(files?.encoder, "encoder.onnx"),
            decoder = path(files?.decoder, "decoder.onnx"),
            joiner = path(files?.joiner, "joiner.onnx")
          )
        } else OnlineTransducerModelConfig(),
        paraformer = if (config.type == STTModelType.PARAFORMER) {
          OnlineParaformerModelConfig(
            encoder = path(files?.encoder, "encoder.onnx"),
            decoder = path(files?.decoder, "decoder.onnx")
          )
        } else OnlineParaformerModelConfig(),
        neMoCtc = if (config.type == STTModelType.NEMO_CTC) {
          OnlineNeMoCtcModelConfig(model = singleFile)
        } else OnlineNeMoCtcModelConfig(),
        zipformer2Ctc = if (config.type == STTModelType.ZIPFORMER2_CTC) {
          OnlineZipformer2CtcModelConfig(model = singleFile)
        } else OnlineZipformer2CtcModelConfig(),
        toneCtc = if (config.type == STTModelType.TONE_CTC) {
          OnlineToneCtcModelConfig(model = singleFile)
        } else OnlineToneCtcModelConfig(),
        tokens = path(files?.tokens, "tokens.txt"),
        numThreads = config.numThreads.toThreadCount(2),
        provider = config.provider.toSherpaProvider(),
        debug = false,
        // NeMo transducers (Parakeet TDT, Nemotron) share the transducer file
        // layout; only modelType selects NeMo's decoding path.
        modelType = if (config.type == STTModelType.NEMO_TRANSDUCER) "nemo_transducer" else ""
      )

      val recognizerConfig = OnlineRecognizerConfig(
        featConfig = FeatureConfig(sampleRate = 16000, featureDim = 80),
        modelConfig = onlineModelConfig,
        decodingMethod = "greedy_search",
        enableEndpoint = true,
        endpointConfig = EndpointConfig(
          rule1 = EndpointRule(mustContainNonSilence = false, minTrailingSilence = 2.4f, minUtteranceLength = 0f),
          rule2 = EndpointRule(mustContainNonSilence = true, minTrailingSilence = 1.2f, minUtteranceLength = 0f),
          rule3 = EndpointRule(mustContainNonSilence = false, minTrailingSilence = 0f, minUtteranceLength = 20.0f)
        )
      )

      val recognizer =
        createOrExplain("Failed to create the streaming recognizer from the model files in $modelDir.") {
          OnlineRecognizer(null, recognizerConfig)
        }

      runOnProcessingThread {
        onlineRecognizer = recognizer
        // One long-lived stream for the whole session. Creating a stream per
        // audio chunk would discard all decoding context between chunks.
        onlineStream = recognizer.createStream()
        mode = Mode.STREAMING
      }

      // Publish last: processAudioChunk gates on isRunning.
      isRunning = true
    }
  }

  // MARK: - VAD-Gated Batch Mode

  override fun startVADGated(
    vad: VADConfig,
    onTranscript: (text: String) -> Unit
  ): Promise<Unit> {
    return Promise.async {
      val config = modelConfig
        ?: throw IllegalStateException("Not initialized. Call initialize() first.")

      if (config.type in STREAMING_ONLY_MODEL_TYPES) {
        throw IllegalArgumentException(
          "Model type '${config.type}' is streaming-only — use startStreaming() " +
          "instead of startVADGated()."
        )
      }

      isRunning = false
      releaseAllHandles()

      onTranscriptCallback = onTranscript

      // ── VAD ──
      val vadModel = vad.model ?: VADModel.SILERO
      val window = if (vadModel == VADModel.TEN) 256 else 512
      val threshold = vad.threshold?.toFloat() ?: 0.5f
      val minSilence = vad.minSilenceDuration?.toFloat() ?: 0.5f
      val minSpeech = vad.minSpeechDuration?.toFloat() ?: 0.25f
      val maxSpeech = vad.maxSpeechDuration?.toFloat() ?: 20.0f

      val vadConfig = VadModelConfig(
        sileroVadModelConfig = if (vadModel == VADModel.SILERO) {
          SileroVadModelConfig(
            model = vad.modelPath,
            threshold = threshold,
            minSilenceDuration = minSilence,
            minSpeechDuration = minSpeech,
            windowSize = window,
            maxSpeechDuration = maxSpeech
          )
        } else SileroVadModelConfig(model = ""),
        tenVadModelConfig = if (vadModel == VADModel.TEN) {
          TenVadModelConfig(
            model = vad.modelPath,
            threshold = threshold,
            minSilenceDuration = minSilence,
            minSpeechDuration = minSpeech,
            windowSize = window,
            maxSpeechDuration = maxSpeech
          )
        } else TenVadModelConfig(model = ""),
        sampleRate = 16000,
        numThreads = vad.numThreads.toThreadCount(1),
        provider = vad.provider.toSherpaProvider(),
        debug = false
      )
      val vadInstance = createOrExplain("Failed to create the VAD from ${vad.modelPath}.") {
        Vad(null, vadConfig)
      }

      // ── Offline recognizer ──
      val modelDir = config.modelDir
      val files = config.files
      fun path(override: String?, fallback: String) = "$modelDir/${override ?: fallback}"
      val singleFile = path(files?.model, "model.onnx")

      val offlineModelConfig = OfflineModelConfig(
        transducer = if (config.type == STTModelType.TRANSDUCER ||
                         config.type == STTModelType.NEMO_TRANSDUCER) {
          OfflineTransducerModelConfig(
            encoder = path(files?.encoder, "encoder.onnx"),
            decoder = path(files?.decoder, "decoder.onnx"),
            joiner = path(files?.joiner, "joiner.onnx")
          )
        } else OfflineTransducerModelConfig(),
        whisper = if (config.type == STTModelType.WHISPER) {
          OfflineWhisperModelConfig(
            encoder = path(files?.encoder, "encoder.onnx"),
            decoder = path(files?.decoder, "decoder.onnx"),
            language = config.language ?: "en",
            task = "transcribe"
          )
        } else OfflineWhisperModelConfig(),
        paraformer = if (config.type == STTModelType.PARAFORMER) {
          OfflineParaformerModelConfig(model = singleFile)
        } else OfflineParaformerModelConfig(),
        nemo = if (config.type == STTModelType.NEMO_CTC) {
          OfflineNemoEncDecCtcModelConfig(model = singleFile)
        } else OfflineNemoEncDecCtcModelConfig(),
        senseVoice = if (config.type == STTModelType.SENSE_VOICE) {
          OfflineSenseVoiceModelConfig(
            model = singleFile,
            language = config.language ?: ""
          )
        } else OfflineSenseVoiceModelConfig(),
        zipformerCtc = if (config.type == STTModelType.ZIPFORMER_CTC) {
          OfflineZipformerCtcModelConfig(model = singleFile)
        } else OfflineZipformerCtcModelConfig(),
        wenetCtc = if (config.type == STTModelType.WENET_CTC) {
          OfflineWenetCtcModelConfig(model = singleFile)
        } else OfflineWenetCtcModelConfig(),
        dolphin = if (config.type == STTModelType.DOLPHIN) {
          OfflineDolphinModelConfig(model = singleFile)
        } else OfflineDolphinModelConfig(),
        omnilingual = if (config.type == STTModelType.OMNILINGUAL) {
          OfflineOmnilingualAsrCtcModelConfig(model = singleFile)
        } else OfflineOmnilingualAsrCtcModelConfig(),
        medasr = if (config.type == STTModelType.MEDASR) {
          OfflineMedAsrCtcModelConfig(model = singleFile)
        } else OfflineMedAsrCtcModelConfig(),
        fireRedAsrCtc = if (config.type == STTModelType.FIRE_RED_ASR_CTC) {
          OfflineFireRedAsrCtcModelConfig(model = singleFile)
        } else OfflineFireRedAsrCtcModelConfig(),
        teleSpeech = if (config.type == STTModelType.TELESPEECH_CTC) singleFile else "",
        tokens = path(files?.tokens, "tokens.txt"),
        numThreads = config.numThreads.toThreadCount(2),
        provider = config.provider.toSherpaProvider(),
        debug = false,
        modelType = if (config.type == STTModelType.NEMO_TRANSDUCER) "nemo_transducer" else ""
      )

      val offlineConfig = OfflineRecognizerConfig(
        featConfig = FeatureConfig(sampleRate = 16000, featureDim = 80),
        modelConfig = offlineModelConfig,
        decodingMethod = "greedy_search"
      )

      val offline =
        createOrExplain("Failed to create the offline recognizer from the model files in $modelDir.") {
          OfflineRecognizer(null, offlineConfig)
        }

      runOnProcessingThread {
        this.vad = vadInstance
        offlineRecognizer = offline
        vadWindowSize = window
        vadPending = FloatArray(0)
        mode = Mode.VAD_GATED
      }

      isRunning = true
    }
  }

  // MARK: - Audio Input

  override fun feedAudio(samples: ArrayBuffer, sampleRate: Double): Unit {
    if (!isRunning) return

    // An ArrayBuffer arriving from JS is non-owning: it is only safe to read
    // inside this synchronous call. Copy out of it before handing the data to
    // the processing thread.
    val floatBuffer = samples.getBuffer(false).order(ByteOrder.nativeOrder()).asFloatBuffer()
    val floats = FloatArray(floatBuffer.remaining())
    floatBuffer.get(floats)
    if (floats.isEmpty()) return

    processingThread.execute {
      val targetRate = 16000.0
      val audioData = if (kotlin.math.abs(sampleRate - targetRate) < 1.0) {
        floats
      } else {
        resample(floats, sampleRate, targetRate)
      }
      processAudioChunk(audioData)
    }
  }

  override fun startMic(): Promise<Unit> {
    return Promise.async {
      val capture = AudioCaptureHelper { samples ->
        if (isRunning) {
          processingThread.execute {
            processAudioChunk(samples)
          }
        }
      }
      capture.start()
      audioCapture = capture
    }
  }

  override fun stopMic(): Unit {
    audioCapture?.stop()
    audioCapture = null
  }

  // MARK: - Stop / Destroy

  override fun stop(): Promise<Unit> {
    return Promise.async {
      isRunning = false
      onPartialCallback = null
      onFinalCallback = null
      onTranscriptCallback = null

      runOnProcessingThread {
        mode = Mode.NONE
        onlineStream?.release()
        onlineStream = null
        vadPending = FloatArray(0)
      }
    }
  }

  override fun destroy(): Promise<Unit> {
    return Promise.async {
      isRunning = false
      stopMic()
      releaseAllHandles()
      processingThread.shutdown()
    }
  }

  /** Releases every native handle on processingThread. */
  private fun releaseAllHandles() {
    runOnProcessingThread {
      mode = Mode.NONE
      onlineStream?.release()
      onlineStream = null
      onlineRecognizer?.release()
      onlineRecognizer = null
      offlineRecognizer?.release()
      offlineRecognizer = null
      vad?.release()
      vad = null
      vadPending = FloatArray(0)
    }
  }

  /** Runs [block] on processingThread and waits for it, so native handles are
   *  never mutated concurrently with processAudioChunk. Safe after shutdown. */
  private fun runOnProcessingThread(block: () -> Unit) {
    try {
      processingThread.submit(block).get()
    } catch (e: java.util.concurrent.RejectedExecutionException) {
      // Executor already shut down — nothing is running, so run inline.
      block()
    }
  }

  // MARK: - Internal Processing

  private fun processAudioChunk(samples: FloatArray) {
    if (!isRunning) return

    when (mode) {
      Mode.STREAMING -> {
        val recognizer = onlineRecognizer ?: return
        val stream = onlineStream ?: return
        processStreamingChunk(samples, recognizer, stream)
      }
      Mode.VAD_GATED -> processVADChunk(samples)
      Mode.NONE -> {}
    }
  }

  private fun processStreamingChunk(
    samples: FloatArray,
    recognizer: OnlineRecognizer,
    stream: OnlineStream
  ) {
    stream.acceptWaveform(samples, 16000)

    while (recognizer.isReady(stream)) {
      recognizer.decode(stream)
    }

    val text = recognizer.getResult(stream).text
    if (text.isNotEmpty()) {
      onPartialCallback?.invoke(text)
    }

    if (recognizer.isEndpoint(stream)) {
      if (text.isNotEmpty()) {
        onFinalCallback?.invoke(text)
      }
      recognizer.reset(stream)
    }
  }

  private fun processVADChunk(samples: FloatArray) {
    val vadInstance = vad ?: return
    val window = vadWindowSize
    if (window <= 0) return

    vadPending = if (vadPending.isEmpty()) samples else vadPending + samples

    var offset = 0
    while (vadPending.size - offset >= window) {
      vadInstance.acceptWaveform(vadPending.copyOfRange(offset, offset + window))
      offset += window

      while (!vadInstance.empty()) {
        val segment = vadInstance.front()
        decodeOfflineSegment(segment.samples)
        vadInstance.pop()
      }
    }

    vadPending = if (offset > 0) vadPending.copyOfRange(offset, vadPending.size) else vadPending
  }

  private fun decodeOfflineSegment(samples: FloatArray) {
    val recognizer = offlineRecognizer ?: return
    if (samples.isEmpty()) return

    val stream = recognizer.createStream()
    stream.acceptWaveform(samples, 16000)
    recognizer.decode(stream)
    val text = recognizer.getResult(stream).text.trim()
    stream.release()

    if (text.isNotEmpty()) {
      onTranscriptCallback?.invoke(text)
    }
  }

  // MARK: - Helpers

  private fun resample(input: FloatArray, fromRate: Double, toRate: Double): FloatArray {
    val ratio = toRate / fromRate
    val outputCount = (input.size * ratio).toInt()
    if (outputCount <= 0) return FloatArray(0)
    return FloatArray(outputCount) { i ->
      val srcIndex = (i.toDouble() / ratio).toInt().coerceAtMost(input.size - 1)
      input[srcIndex]
    }
  }
}
