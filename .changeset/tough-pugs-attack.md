---
'react-native-nitro-voice': minor
---

Fix several native correctness bugs, split the TTS completion callback, add 10 STT model types and KittenTTS, add execution-provider knobs, add TEN VAD, add standalone mic capture, and resolve model filenames automatically.

**Breaking**

- `TTS.speak` now takes `onGenerated` and `onDone` instead of a single `onComplete`. `onComplete` fired when the last sample was *generated* — at a real-time factor of ~0.1 that is roughly ten times earlier than the audio finishes playing, so an app that reopened the microphone there would hear its own output. `onGenerated` keeps the old timing; `onDone` waits for playback to drain (and fires immediately after `onGenerated` when `playback: false`). `NitroTTS.speakUntilDone()` wraps the common case.
- `startVADGated` takes a full `VADConfig` instead of a bare model path, so threshold and duration settings are no longer hardcoded and the VAD model family can be chosen.
- Requires `react-native-nitro-modules` 0.37.2 or a later 0.37 release.

**Added**

- **10 more STT model types**: `nemo_transducer`, `zipformer2_ctc`, `tone_ctc`, `zipformer_ctc`, `wenet_ctc`, `dolphin`, `omnilingual`, `medasr`, `fire_red_asr_ctc`, `telespeech_ctc`. `nemo_transducer` is the notable one — it shares the transducer file layout and unlocks NVIDIA Parakeet TDT and the Nemotron streaming models, which were previously unreachable because the library never set sherpa-onnx's `modelType`.
- **KittenTTS** (`type: 'kitten'`) — same layout as Kokoro; the nano build is ~25 MB.
- **TEN VAD** (`VADConfig.model: 'ten'`) — 256-sample window instead of Silero's 512, so twice the endpoint resolution. `VAD.windowSize` is now readable. The weights are not redistributed: TEN VAD's licence adds a non-compete and a single-application deployment clause on top of Apache-2.0.
- **`provider` and `numThreads`** on the STT, TTS and VAD configs. `provider` is a closed union of `cpu`, `coreml` and `xnnpack` — sherpa-onnx responds to other provider strings by calling `_Exit(-1)`, which no JS error handler can catch. NNAPI is omitted because the official sherpa-onnx Android artifact is built at API 21 and NNAPI needs 27.
- **`NitroAudio`** — microphone capture on its own, delivering Float32 PCM frames. For apps that want to own the recognition step (a cloud service, a custom model) while keeping native capture and, with `NitroVAD`, native endpointing.
- **Automatic model-file resolution.** Model-zoo bundles ship names like `tiny.en-encoder.int8.onnx` and `encoder-epoch-30-avg-4.int8.onnx`, so pointing the library at an unzipped bundle used to fail until you renamed things. Filenames are now resolved by inspecting the directory, preferring int8 for encoders and joiners and full precision for decoders, matching sherpa-onnx's own model presets. `files` overrides it. When init still fails, the error now lists what is in the directory and what could not be matched.

**Fixed**

- **Android streaming STT was broken.** It created a new `OnlineStream` for every audio chunk, so no decoding context carried across chunks and endpoint detection never worked. It also leaked a native stream per chunk.
- **Android TTS did not stream.** It used the blocking whole-utterance call, so audio arrived in one piece at the end.
- **TTS played every utterance twice** if you followed the README, which told you to play the PCM the library was already playing. New `playback` option (default `true`); with `playback: false` the library also leaves the iOS audio session category alone.
- **VAD audio was mis-windowed on both platforms, in opposite directions.** sherpa-onnx makes one speech/non-speech decision per call and emits at most one segment per call, so audio must be fed one window at a time. Android passed whole chunks, which could stop `onSpeechEnd` firing entirely; iOS windowed correctly but discarded the remainder of every chunk.
- **Non-owning `ArrayBuffer`s were read after a thread hop** in `feedAudio` and `processChunk` on both platforms — a use-after-free on JS-supplied buffers.
- **Native handles could be freed while in use.** All recognizer, stream and VAD lifecycle now runs on the same worker that processes audio; sherpa dereferences these pointers without validating them.
- Sessions no longer leak the previous recognizer on restart, can no longer pair a new recognizer with an old stream, no longer drop the first audio after `startStreaming`, and no longer misroute audio between streaming and VAD-gated modes.
- `speak()` cancellation uses a generation token, so a `stop()` followed by a new `speak()` can no longer resurrect the cancelled utterance.
- `destroy()` waits for in-flight generation before freeing the engine, however long the sentence takes, and drains playback before releasing the audio track.
- **iOS TTS was silent after the microphone had been used.** Opening or closing the mic stops the voice's audio engine, and `speak()` queued audio on it without restarting it. It now restarts playback first and rejects if it can't. Closing the mic also no longer deactivates the audio session while a voice is loaded.
- **iOS speech interrupted partway never finished.** Opening the mic, a phone call or a change of audio route stopped playback for good, and `onDone` never fired. Playback now resumes from where it stopped. If it can't, the rest is skipped and `onDone` still fires.
- **iOS stopped listening after a phone call.** A call, Siri or a change of audio route ended microphone capture for good, with no error. Capture now resumes by itself, and the gap is delivered as up to 3 seconds of silence so that speech from before and after it isn't joined together.
- Exceptions can no longer escape the Android TTS generation callback into JNI, which does not clear pending exceptions.
- Fixed a leak of the audio buffer returned by `SherpaOnnxOfflineTtsGenerateWithConfig` on iOS, and a model leak when `initialize()` was called twice.
- Added a `LICENSE` file at the repository root so the MIT licence is detected.
