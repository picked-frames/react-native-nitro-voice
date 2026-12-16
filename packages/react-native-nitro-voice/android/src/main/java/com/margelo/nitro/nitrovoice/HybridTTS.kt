package com.margelo.nitro.nitrovoice

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTimestamp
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
import java.util.concurrent.locks.ReentrantReadWriteLock
import kotlin.concurrent.read
import kotlin.concurrent.write

@Keep
@DoNotStrip
class HybridTTS : HybridTTSSpec() {

  // State
  @Volatile private var tts: OfflineTts? = null

  // The sherpa JNI casts the engine pointer without validating it, so freeing it
  // under an in-flight generate is a use-after-free. Generating holds the read
  // side and freeing takes the write side, so a free always waits. There is no
  // timeout: cancelling only takes effect between sentences, and one sentence of
  // a large voice can take several seconds on a phone.
  private val engineLock = ReentrantReadWriteLock()
  private var modelConfig: TTSConfig? = null
  @Volatile private var audioTrack: AudioTrack? = null
  @Volatile private var playbackEnabled = true

  // Frames written to audioTrack since it was created or last flushed: the same
  // origin its playback position counts from. The position runs on across
  // utterances, so it can't be compared with one utterance's length. Guarded by
  // frameLock; flushes tells a write that a flush happened while it blocked.
  private val frameLock = Any()
  private var framesOnTrack = 0L
  private var flushes = 0L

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
      releaseEngine()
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

  /** Frees the engine once nothing is generating with it. */
  private fun releaseEngine() = engineLock.write {
    val engine = tts
    tts = null
    engine?.release()
  }

  /** Writes [samples] to [track], blocking while its buffer is full. */
  private fun writeToTrack(track: AudioTrack, samples: FloatArray) {
    val before = synchronized(frameLock) { flushes }
    val written = track.write(samples, 0, samples.size, AudioTrack.WRITE_BLOCKING)
    synchronized(frameLock) {
      if (written > 0 && flushes == before) framesOnTrack += written
    }
  }

  /** Drops whatever hasn't been played. Also unblocks a write in progress. */
  private fun flushTrack() = synchronized(frameLock) {
    audioTrack?.pause()
    audioTrack?.flush()
    framesOnTrack = 0
    flushes++
  }

  /**
   * Waits until everything written to [track] has been heard, or until
   * [cancelled]. The playback position counts frames handed to the output, which
   * a speaker, and Bluetooth above all, plays a little later. The timestamp
   * counts frames presented, but isn't always available, so it only gets a
   * short extra wait.
   */
  private fun awaitPlayed(track: AudioTrack, cancelled: () -> Boolean) {
    val total = synchronized(frameLock) { framesOnTrack }

    var deadline = System.currentTimeMillis() + 30_000
    // getPlaybackHeadPosition() is an unsigned frame count in an Int.
    while ((track.playbackHeadPosition.toLong() and 0xFFFFFFFFL) < total) {
      if (cancelled() || System.currentTimeMillis() >= deadline) return
      Thread.sleep(10)
    }

    val timestamp = AudioTimestamp()
    deadline = System.currentTimeMillis() + 500
    while (track.getTimestamp(timestamp) && timestamp.framePosition < total) {
      if (cancelled() || System.currentTimeMillis() >= deadline) return
      Thread.sleep(10)
    }
  }

  private fun setupAudioTrack(sampleRate: Int) {
    audioTrack?.release()
    synchronized(frameLock) {
      framesOnTrack = 0
      flushes++
    }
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
      val currentSampleRate = engineLock.read { tts?.sampleRate()?.toDouble() }
        ?: throw IllegalStateException("Not initialized. Call initialize() first.")

      val myGeneration = generation.incrementAndGet()

      val genConfig = GenerationConfig(
        sid = modelConfig?.speakerId?.toInt() ?: 0,
        speed = modelConfig?.speed?.toFloat() ?: 1.0f
      )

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
          try {
            playbackExecutor.execute {
              if (generation.get() != myGeneration) return@execute
              val track = audioTrack ?: return@execute
              try {
                writeToTrack(track, samples)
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
      // Re-read inside the lock: destroy() may have freed the engine since.
      val audio = engineLock.read {
        tts?.generateWithConfigAndCallback(text, genConfig, callback)
      }

      // Suppress callbacks for an utterance that stop()/destroy() superseded.
      if (audio == null || generation.get() != myGeneration) return@async

      // Not every model family is sure to call the callback (Kitten didn't before
      // sherpa-onnx 2.0.4), but the finished utterance is always returned.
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
      try {
        playbackExecutor.execute {
          if (generation.get() != myGeneration) return@execute
          val track = audioTrack ?: return@execute
          try {
            awaitPlayed(track) { generation.get() != myGeneration }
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
      flushTrack()
      audioTrack?.play() // ready for next speak()
    }
  }

  override fun destroy(): Promise<Unit> {
    return Promise.async {
      generation.incrementAndGet()

      // Unblock any writer parked in WRITE_BLOCKING, then drain the queue before
      // touching the track.
      flushTrack()
      playbackExecutor.shutdownNow()
      playbackExecutor.awaitTermination(500, TimeUnit.MILLISECONDS)

      audioTrack?.stop()
      audioTrack?.release()
      audioTrack = null
      releaseEngine()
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
