package com.margelo.nitro.nitrovoice

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import androidx.annotation.Keep
import com.facebook.proguard.annotations.DoNotStrip
import com.margelo.nitro.core.ArrayBuffer
import com.margelo.nitro.core.Promise
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsKokoroModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsKittenModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsMatchaModelConfig
import com.k2fsa.sherpa.onnx.GenerationConfig
import java.io.File
import java.nio.ByteOrder
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong

@Keep
@DoNotStrip
class HybridTTS : HybridTTSSpec() {

  // State
  private var tts: OfflineTts? = null
  @Volatile private var isSpeaking = false
  private var modelConfig: TTSConfig? = null
  @Volatile private var audioTrack: AudioTrack? = null
  @Volatile private var playbackEnabled = true

  // Monotonic token identifying the current utterance. A boolean can't express
  // "cancel generation N" — with one, a stop() followed by a new speak() would
  // un-cancel the older generation and leave two interleaving on the same engine.
  private val generation = AtomicLong(0)

  // Writes to AudioTrack are serialized here rather than done inline in the
  // generation callback, so a blocking write can't throttle synthesis.
  // Recreated on initialize() because shutdown() is irreversible.
  @Volatile private var playbackExecutor: ExecutorService = Executors.newSingleThreadExecutor()

  // MARK: - Properties

  override val sampleRate: Double
    get() = tts?.sampleRate()?.toDouble() ?: 0.0

  override val numSpeakers: Double
    get() = tts?.numSpeakers()?.toDouble() ?: 0.0

  // MARK: - Initialize

  override fun initialize(config: TTSConfig): Promise<Unit> {
    return Promise.async {
      // Re-initializing would otherwise leak the previous engine and leave a
      // shut-down executor in place.
      generation.incrementAndGet()
      tts?.release()
      tts = null
      if (playbackExecutor.isShutdown) {
        playbackExecutor = Executors.newSingleThreadExecutor()
      }

      modelConfig = config
      playbackEnabled = config.playback ?: true

      val modelDir = config.modelDir
      val files = config.files
      // Absolute paths pass through so shared files (a lexicon, a vocoder) can
      // live outside the model directory.
      fun resolve(name: String) = if (name.startsWith("/")) name else "$modelDir/$name"
      fun path(override: String?, fallback: String) = resolve(override ?: fallback)

      val tokens = path(files?.tokens, "tokens.txt")
      val lengthScale = 1.0f / (config.speed?.toFloat() ?: 1.0f)

      // sherpa-onnx 2.x has no built-in phonemizer, so the lexicon is the text
      // frontend for every model family. An explicit one is passed through even
      // if missing, so sherpa's config validation rejects it at init instead of
      // every speak() producing silence.
      val lexicon = files?.lexicon
        ?.split(",")
        ?.map { it.trim() }
        ?.filter { it.isNotEmpty() }
        ?.joinToString(",") { resolve(it) }
        ?: "$modelDir/lexicon.txt".takeIf { File(it).exists() }
        ?: ""

      val ttsModelConfig = OfflineTtsModelConfig(
        vits = if (config.type == TTSModelType.VITS) {
          OfflineTtsVitsModelConfig(
            model = path(files?.model, "model.onnx"),
            tokens = tokens,
            lexicon = lexicon,
            lengthScale = lengthScale
          )
        } else OfflineTtsVitsModelConfig(),
        kokoro = if (config.type == TTSModelType.KOKORO) {
          OfflineTtsKokoroModelConfig(
            model = path(files?.model, "model.onnx"),
            voices = path(files?.voices, "voices.bin"),
            tokens = tokens,
            lexicon = lexicon,
            lengthScale = lengthScale
          )
        } else OfflineTtsKokoroModelConfig(),
        kitten = if (config.type == TTSModelType.KITTEN) {
          OfflineTtsKittenModelConfig(
            model = path(files?.model, "model.onnx"),
            voices = path(files?.voices, "voices.bin"),
            tokens = tokens,
            lexicon = lexicon,
            lengthScale = lengthScale
          )
        } else OfflineTtsKittenModelConfig(),
        matcha = if (config.type == TTSModelType.MATCHA) {
          OfflineTtsMatchaModelConfig(
            acousticModel = path(files?.acousticModel, "acoustic_model.onnx"),
            vocoder = path(files?.vocoder, "vocoder.onnx"),
            tokens = tokens,
            lexicon = lexicon,
            lengthScale = lengthScale
          )
        } else OfflineTtsMatchaModelConfig(),
        numThreads = config.numThreads.toThreadCount(2),
        provider = config.provider.toSherpaProvider(),
        debug = false
      )

      val ruleFstsPath = "$modelDir/rule.fst"
      val ttsConfig = OfflineTtsConfig(
        model = ttsModelConfig,
        ruleFsts = if (File(ruleFstsPath).exists()) ruleFstsPath else "",
        maxNumSentences = 1
      )

      // Since 2.0 the constructor throws (require) when sherpa rejects the config.
      val engine = try {
        OfflineTts(null, ttsConfig)
      } catch (e: IllegalArgumentException) {
        throw IllegalStateException(
          "Failed to create the TTS engine from the model files in $modelDir.", e
        )
      }
      if (engine.sampleRate() <= 0) {
        throw IllegalStateException(
          "Failed to create the TTS engine from the model files in $modelDir."
        )
      }
      tts = engine

      if (playbackEnabled) {
        setupAudioTrack(engine.sampleRate())
      }
    }
  }

  private fun setupAudioTrack(sampleRate: Int) {
    audioTrack?.release()
    val bufferSize = AudioTrack.getMinBufferSize(
      sampleRate,
      AudioFormat.CHANNEL_OUT_MONO,
      AudioFormat.ENCODING_PCM_FLOAT
    ).coerceAtLeast(sampleRate * 4) // at least 1 second buffer
    audioTrack = AudioTrack.Builder()
      .setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build()
      )
      .setAudioFormat(
        AudioFormat.Builder()
          .setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
          .setSampleRate(sampleRate)
          .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
          .build()
      )
      .setBufferSizeInBytes(bufferSize)
      .setTransferMode(AudioTrack.MODE_STREAM)
      .build()
    audioTrack?.play()
  }

  // MARK: - Speak

  override fun speak(
    text: String,
    onAudioChunk: (samples: ArrayBuffer, sampleRate: Double) -> Unit,
    onGenerated: () -> Unit,
    onDone: () -> Unit
  ): Promise<Unit> {
    return Promise.async {
      val ttsInstance = tts
        ?: throw IllegalStateException("Not initialized. Call initialize() first.")

      val myGeneration = generation.incrementAndGet()
      isSpeaking = true

      val genConfig = GenerationConfig(
        sid = modelConfig?.speakerId?.toInt() ?: 0,
        speed = modelConfig?.speed?.toFloat() ?: 1.0f
      )

      val currentSampleRate = ttsInstance.sampleRate().toDouble()
      var framesWritten = 0L
      var samplesProduced = 0L

      // Restart the track in case a previous stop() paused it.
      if (playbackEnabled) {
        val track = audioTrack
        if (track != null &&
            track.state == AudioTrack.STATE_INITIALIZED &&
            track.playState != AudioTrack.PLAYSTATE_PLAYING) {
          track.play()
        }
      }

      // Hands one chunk to JS and, if enabled, to the speaker.
      fun deliver(samples: FloatArray) {
        samplesProduced += samples.size
        val buffer = ArrayBuffer.allocate(samples.size * 4) // Float = 4 bytes
        buffer.getBuffer(false).order(ByteOrder.nativeOrder()).asFloatBuffer().put(samples)
        onAudioChunk(buffer, currentSampleRate)

        if (playbackEnabled) {
          framesWritten += samples.size
          try {
            playbackExecutor.execute {
              if (generation.get() != myGeneration) return@execute
              val track = audioTrack ?: return@execute
              try {
                track.write(samples, 0, samples.size, AudioTrack.WRITE_BLOCKING)
              } catch (e: IllegalStateException) {
                // Track was released underneath us — drop the chunk.
              }
            }
          } catch (e: RejectedExecutionException) {
            // destroy() already shut the executor down.
          }
        }
      }

      // Stream: the callback fires per generated chunk. Returning 0 aborts
      // generation, which is how stop() cancels an in-progress utterance.
      //
      // The whole body is guarded: the sherpa JNI calls this via CallObjectMethod
      // and does NOT call ExceptionClear, so any Java exception escaping here
      // leaves a pending exception across subsequent JNI calls (CheckJNI aborts).
      val callback = SherpaAudioCallback { samples ->
        try {
          if (generation.get() != myGeneration) return@SherpaAudioCallback 0
          if (samples.isNotEmpty()) deliver(samples)
          1
        } catch (t: Throwable) {
          0
        }
      }
      val audio = try {
        ttsInstance.generateWithConfigAndCallback(text, genConfig, callback)
      } finally {
        isSpeaking = false
      }

      // Suppress callbacks for an utterance that stop()/destroy() superseded.
      if (generation.get() != myGeneration) return@async

      // Not every model family streams: as of sherpa-onnx 2.0.1, Kitten never
      // calls the callback and only returns the finished utterance.
      if (samplesProduced == 0L && audio.samples.isNotEmpty()) deliver(audio.samples)

      if (samplesProduced == 0L) throw IllegalStateException(NO_AUDIO_MESSAGE)

      onGenerated()

      if (!playbackEnabled) {
        // Nothing is playing, so there is nothing to wait for.
        onDone()
        return@async
      }

      // Wait for the audio to actually be heard. Queued writes drain first
      // because the executor is serial; then the track still holds buffered
      // frames that haven't reached the speaker.
      val total = framesWritten
      try {
        playbackExecutor.execute {
          if (generation.get() != myGeneration) return@execute
          val track = audioTrack ?: return@execute
          val deadline = System.currentTimeMillis() + 30_000
          try {
            while (System.currentTimeMillis() < deadline) {
              if (generation.get() != myGeneration) return@execute
              // getPlaybackHeadPosition() is an unsigned frame count in an Int.
              val played = track.playbackHeadPosition.toLong() and 0xFFFFFFFFL
              if (played >= total) break
              Thread.sleep(10)
            }
          } catch (e: IllegalStateException) {
            // Track released while draining.
          }
          if (generation.get() == myGeneration) onDone()
        }
      } catch (e: RejectedExecutionException) {
        onDone()
      }
    }
  }

  // MARK: - Stop / Destroy

  override fun stop(): Promise<Unit> {
    return Promise.async {
      // Bumping the token both aborts the generation callback and invalidates
      // every playback write and drain-wait still queued on playbackExecutor.
      generation.incrementAndGet()
      // pause() + flush() also unblocks a writer sitting in WRITE_BLOCKING.
      audioTrack?.pause()
      audioTrack?.flush()
      audioTrack?.play() // ready for next speak()
    }
  }

  override fun destroy(): Promise<Unit> {
    return Promise.async {
      generation.incrementAndGet()

      // Unblock any writer parked in WRITE_BLOCKING, then drain the queue before
      // touching the track.
      audioTrack?.pause()
      audioTrack?.flush()
      playbackExecutor.shutdownNow()
      playbackExecutor.awaitTermination(500, TimeUnit.MILLISECONDS)

      // The sherpa JNI casts the engine pointer without validating it, so freeing
      // it under an in-flight generateWithConfigAndCallback is a use-after-free.
      // Wait (bounded) for the callback loop to unwind.
      val deadline = System.currentTimeMillis() + 2000
      while (isSpeaking && System.currentTimeMillis() < deadline) {
        Thread.sleep(10)
      }

      audioTrack?.stop()
      audioTrack?.release()
      audioTrack = null
      tts?.release()
      tts = null
    }
  }

  private companion object {
    // sherpa-onnx returns empty audio rather than an error when its frontend
    // can't turn the text into tokens; without this check speak() would
    // "succeed" in silence.
    const val NO_AUDIO_MESSAGE =
      "The model produced no audio for this text. sherpa-onnx 2.x turns text into " +
        "phonemes with a lexicon: set files.lexicon (or put lexicon.txt in the model " +
        "directory). Words missing from the lexicon are skipped, so text made only of " +
        "unknown words is silent too."
  }
}

/**
 * The streaming callback handed to sherpa's JNI. It has to be a kept class, not
 * a lambda: the JNI looks the method up as `invoke([F)Ljava/lang/Integer;`,
 * which only a class-backed function object declares. Kotlin 2 compiles lambdas
 * through invokedynamic, leaving just the erased `invoke(Object)`, and R8 is
 * free to rename a method nothing in Kotlin calls. The failed lookup leaves a
 * NoSuchMethodError pending and the next JNI call aborts the process.
 */
@Keep
@DoNotStrip
private class SherpaAudioCallback(
  private val onSamples: (FloatArray) -> Int
) : (FloatArray) -> Int {
  override fun invoke(samples: FloatArray): Int = onSamples(samples)
}
