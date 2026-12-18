# react-native-nitro-voice

[![npm version](https://img.shields.io/npm/v/react-native-nitro-voice)](https://www.npmjs.com/package/react-native-nitro-voice)
[![npm downloads](https://img.shields.io/npm/dm/react-native-nitro-voice)](https://www.npmjs.com/package/react-native-nitro-voice)
[![license](https://img.shields.io/npm/l/react-native-nitro-voice)](https://www.npmjs.com/package/react-native-nitro-voice)

Fully offline, on-device **Speech-to-Text**, **Text-to-Speech**, and **Voice Activity Detection** for React Native, powered by [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) and [Nitro Modules](https://github.com/mrousavy/nitro).

- Works with Whisper, Zipformer, SenseVoice, Kokoro, Piper, KittenTTS and other sherpa-onnx models — see [Model Directory Structure](#model-directory-structure)
- Models are not bundled — consumers download and manage their own model files
- STT, TTS and VAD all run on the device, with no network calls
- Large models can use more memory than an older phone has — see the [Memory](#memory) guide before choosing
- Optional acceleration: Core ML on iOS, XNNPACK on Android
- Includes a skill for coding agents — see [Coding agents](#coding-agents)
- New Architecture only (Nitro Modules)
- iOS 16.4+, Android API 29+

<div align="center">

https://github.com/user-attachments/assets/72737862-e1f7-4cc1-8970-13380afc1825

*The [showcase app](https://github.com/picked-frames/react-native-nitro-voice/tree/main/examples/showcase), running fully offline on an iPhone 13.*

</div>

## Features

| Feature | Description |
|---------|-------------|
| **STT Streaming** | Real-time transcription with partial + final results. Best with transducer/Zipformer models. |
| **STT VAD-gated** | VAD detects end-of-speech, then runs batch inference. Best with Whisper models for conversational AI. |
| **TTS Streaming** | Generate speech from text with streaming PCM output. Supports VITS/Piper, Kokoro, KittenTTS and Matcha models. Plays through the device speaker by default — opt out with `playback: false`. |
| **VAD Standalone** | Voice Activity Detection as a standalone utility for custom pipelines. |
| **Mic Capture** | Built-in microphone capture (16kHz mono). On iOS it resumes by itself after a phone call or a change of audio route. Also supports external audio via `feedAudio()`. |
| **Audio Tap** | `NitroAudio` exposes raw mic frames on their own, so you can pair native capture and VAD with your own recognizer. |
| **Acceleration** | Optional `provider` / `numThreads` on every engine. Defaults to CPU. |

## Installation

```bash
npm install react-native-nitro-voice react-native-nitro-modules
```

Requires `react-native-nitro-modules` 0.37.2 or a later 0.37 release.

If you use Expo, skip to [Expo (config plugin)](#expo-config-plugin), which does the setup below for you.

### iOS Setup

Add the following line to your app's `ios/Podfile` **inside the target block**, before calling `use_react_native!`:

```ruby
pod 'sherpa-onnx-ios', :path => '../node_modules/react-native-nitro-voice'
```

Then run:

```bash
cd ios && pod install
```

CocoaPods downloads the sherpa-onnx and onnxruntime XCFrameworks from their upstream GitHub releases automatically on first install — about 56 MiB over the wire, expanding to roughly 220 MB on disk. No manual framework management required.

### Android Setup

sherpa-onnx is included as a Gradle dependency automatically.

Add JitPack to your project-level `build.gradle` if not already present:

```groovy
allprojects {
  repositories {
    maven { url 'https://jitpack.io' }
  }
}
```

Set `minSdkVersion` to 29 or higher.

## Model Directory Structure

Models are **not bundled** with the library. Download models from the sherpa-onnx model zoo ([speech-to-text](https://k2-fsa.github.io/sherpa/onnx/pretrained_models/index.html), [text-to-speech](https://k2-fsa.github.io/sherpa/onnx/tts/pretrained_models/index.html)) and place them in your app's accessible file system.

### STT Models

Filenames are resolved automatically — point `modelDir` at an unzipped model-zoo
bundle and the library works out which file is the encoder, which is int8, and so
on. Override with `files` if you need to.

| Type | Files | Streaming | Best For |
|------|-------|-----------|----------|
| `transducer` | encoder + decoder + joiner | ✅ | Real-time captions |
| `nemo_transducer` | encoder + decoder + joiner | ✅ | **NVIDIA Parakeet TDT, Nemotron streaming** |
| `paraformer` | encoder + decoder (streaming) / single (offline) | ✅ | Balanced |
| `nemo_ctc` | single | ✅ | Fast inference |
| `zipformer2_ctc` | single | streaming only | Cheapest streaming path |
| `tone_ctc` | single | streaming only | T-One, Russian telephony |
| `whisper` | encoder + decoder | ❌ | High accuracy — but hallucinates on silence, which VAD-gating triggers |
| `sense_voice` | single | ❌ | Multilingual, plus emotion/event tags |
| `zipformer_ctc` | single | ❌ | |
| `wenet_ctc` | single | ❌ | CTC models from WeNet |
| `dolphin` | single | ❌ | 40 Eastern languages + Chinese dialects |
| `omnilingual` | single | ❌ | 1600+ languages |
| `medasr` | single | ❌ | English, medical domain |
| `fire_red_asr_ctc` | single | ❌ | Mandarin + English |
| `telespeech_ctc` | single | ❌ | TeleSpeech |

All types also need a tokens file. `whisper` needs `language`; `sense_voice` accepts it.

### TTS Models

| Type | Files |
|------|-------|
| `vits` | model, tokens, lexicon — includes Piper voices |
| `kokoro` | model, voices, tokens, lexicon — v1.x bundles have [one lexicon per language](#several-languages-and-numbers) |
| `kitten` | model, voices, tokens, lexicon — nano build is ~25 MB |
| `matcha` | acoustic model, vocoder, tokens, lexicon |

sherpa-onnx 2.x has no built-in phonemizer (espeak-ng was removed), so text
reaches these models through a **lexicon** that maps words to phonemes. Most
model-zoo voices don't ship one. sherpa-onnx publishes a shared English lexicon,
[`lexicon-en-us.txt`](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/lexicon-en-us.txt)
(6 MiB), for its English VITS/Piper, Kokoro, Kitten and Matcha voices. Drop it
into the model directory and it is found automatically (`lexicon.txt`, or a
single `lexicon*.txt`), or set `files.lexicon` — an absolute path lets several
voices share one copy, and a comma-separated list loads more than one.

Words missing from the lexicon are skipped rather than spelled out, so names and
rare words can drop out of the audio. `speak()` rejects when nothing at all could
be pronounced, which is also what a missing lexicon looks like.

Kitten doesn't stream in sherpa-onnx 2.0.4: the whole utterance is generated
first and `onAudioChunk` fires once.

#### Several languages, and numbers

Some bundles, such as Kokoro v1.0 and v1.1, come with a lexicon for each language
and with rule files (`.fst`) that write numbers, dates and phone numbers out as
words. Which of them to load depends on what you want to speak, so name them:

```typescript
const tts = await NitroTTS.create({
  modelDir: '/path/to/kokoro-int8-multi-lang-v1_1',
  type: 'kokoro',
  files: {
    lexicon: 'lexicon-us-en.txt,lexicon-zh.txt',
    ruleFsts: 'phone-zh.fst,date-zh.fst,number-zh.fst',
  },
});
```

Both are comma-separated lists of filenames in `modelDir` or absolute paths. The
rules are applied from left to right, so keep the order above for Chinese.
Without `lexicon`, `speak()` rejects because nothing can be pronounced. A file
called `rule.fst` is loaded on its own. Kokoro's `lang` and `dictDir` settings
have no equivalent here because sherpa-onnx 2.x ignores them.

A word that isn't in the lexicon is skipped, and so are digits. Lexicons spell
contractions with a straight apostrophe, so `speak()` straightens curly ones
inside words ("you’ll" becomes "you'll") for every voice. For English,
`speak()` writes numbers out first: amounts of money (`$12.50`, `£3 million`),
times (`7:45`, `9 a.m.`), decimals, percentages, ordinals, years and ranges
(`3-5`). It does this for KittenTTS, and for any voice whose lexicons all have
English in their filename (`lexicon-en-us.txt`, `lexicon-us-en.txt`,
`lexicon-gb-en.txt`) and no `ruleFsts`. For a lexicon named otherwise, call
`spellOutNumbers(text)` yourself before `speak()`.

Kokoro's English lexicons also leave out words that Kokoro's own front end works
out with suffix rules, such as "minutes", "asked" and "that's".
[`kokoro-extra-lexicon.py`](https://github.com/picked-frames/react-native-nitro-voice/blob/main/examples/showcase/scripts/kokoro-extra-lexicon.py)
writes them into a second lexicon to load next to the first. The
[showcase app](https://github.com/picked-frames/react-native-nitro-voice/tree/main/examples/showcase)
ships the ones it made, in `assets/`.

### VAD Model

Two families are supported:

| `model` | File | Window | Notes |
|---------|------|--------|-------|
| `silero` (default) | `silero_vad.onnx` | 512 samples (32 ms) | MIT. [silero-vad releases](https://github.com/snakers4/silero-vad/releases) |
| `ten` | `ten-vad.onnx` | 256 samples (16 ms) | ~300 KB, quicker on speech→silence. [ten-vad](https://github.com/TEN-framework/ten-vad) |

The window size is also the endpoint-detection granularity, which is why TEN VAD
feels more responsive for turn-taking. Two things to know before choosing it: its
licence is Apache-2.0 **plus** an Agora non-compete and a single-application
deployment clause, so read it and fetch the weights yourself; and sherpa-onnx's
implementation hardcodes the pitch feature to zero, so the vendor's published
accuracy numbers do not transfer (the latency advantage is architectural and does).

### Downloading Models

Because models aren't bundled, your app fetches them at runtime, stores them in a writable directory on-device (e.g. `RNFS.DocumentDirectoryPath`), and passes those local paths to `NitroSTT.create`, `NitroTTS.create`, and `startVADGated`. There's no prescribed transport — obtain the model files from the [sherpa-onnx model zoo](https://k2-fsa.github.io/sherpa/onnx/pretrained_models/index.html), host them wherever you like, and download them on first launch.

The [demo app](https://github.com/picked-frames/react-native-nitro-voice/tree/main/examples/demo) is a complete, working reference for this. Its catalog (`examples/demo/src/catalog/`) lists upstream model-zoo bundles, repacked from `.tar.bz2` to `.zip` with their filenames unchanged, and downloads each one with [`react-native-fs`](https://github.com/itinance/react-native-fs)' `downloadFile` before unpacking it with [`react-native-zip-archive`](https://github.com/mockingbot/react-native-zip-archive). TTS voices fetch the shared English lexicon alongside. The library's filename resolution then finds the encoder, tokens, lexicon and so on in each directory. The files are served from a Cloudflare R2 bucket (base URL injected via `examples/demo/.env`); `examples/demo/scripts/stage-models.sh` builds that bucket's contents from the upstream releases.

## Memory

A phone closes an app that uses too much memory, and JavaScript never sees an
error. What counts is everything that is loaded at once. Every engine keeps its
model in memory until you call `destroy()`, and an on-device LLM counts too.

**On a phone with 4 GB, keep the total under about 1.2 GB.** iOS lets an app use
2.2 GB on an iPhone 13, but the phone slows down well before that. Android has no
fixed limit: it closes other apps first, then yours.

| Loaded together | iPhone 13 (4 GB) | Galaxy S23 (8 GB) |
|---|---|---|
| Whisper tiny.en + KittenTTS + Qwen3 0.6B | 0.96 GB, full speed | 0.96 GB, full speed |
| Whisper tiny.en + Kokoro v0.19 + Qwen3 0.6B | 1.2 GB, full speed | 1.3 GB, full speed |
| Parakeet 0.6B + Kokoro v0.19 + Qwen3 0.6B | 1.8 GB. Kokoro took 34 s over a sentence that normally takes 10 s. iOS has closed a debug build at 1.9 GB | 2 GB. Kokoro ran at full speed, but Qwen3 took twice as long to reply |

The peak of each model on its own:

| Model | Files | iPhone 13 | Galaxy S23 |
|---|---|---|---|
| Silero VAD | 0.6 MB | 10 MB | 10 MB |
| Zipformer streaming, English (int8) | 73 MB | 140 MB | 150 MB |
| Whisper tiny.en (int8) | 103 MB | 425 MB | 360 MB |
| SenseVoice (int8) | 237 MB | 350 MB | 385 MB |
| Parakeet TDT 0.6B v2 (int8) | 661 MB | 1 GB | 1 GB |
| Piper, Amy low | 63 MB | 250–390 MB | 230–320 MB |
| KittenTTS nano (fp16) | 24 MB | 190–405 MB | 165–320 MB |
| Kokoro v1.1 (int8), English only | 168 MB | 395–535 MB | 355–470 MB |
| Kokoro v0.19 | 351 MB | 575 MB | 580–690 MB |
| Qwen3 0.6B (Q4_K_M), with llama.rn | 397 MB | 335 MB | 295 MB |

Measured in a release build with sherpa-onnx 2.0.4, on the CPU with 2 threads
(Qwen3 on the GPU on the iPhone). The app itself comes on top, which is about
75 MB on Android. The peak for speech-to-text is from a 17-second utterance. For
voices, the lower figure is from a 4-second sentence and the higher one from a
15-second sentence. Leave some room, because repeated runs on the S23 used up to
40 MB more. For a model that isn't listed, add 100–400 MB to the size of the files
it loads.

To use less:

- **Keep sentences short.** `speak()` generates one sentence at a time, so the
  length of the text doesn't matter, but a voice needs more memory the longer the
  sentence is, and keeps it until `destroy()`. Splitting a 15-second sentence into
  three lowered the peak of Piper, KittenTTS and Kokoro v1.1 by about 140 MB on the
  iPhone and 100 MB on the S23.
- **Destroy engines when a screen closes**, also when it closes while `create()`
  is still running. A second copy of a large voice is enough to get the app closed.
  Android leaves the freed memory with the app and reuses it for the next model, so
  a profiler still shows it as used. That isn't a leak.
- **Load only what the screen needs.** Streaming recognition with Zipformer needs
  less than half of what Whisper tiny does.
- **Choose the models by phone.** For example, with
  [`react-native-device-info`](https://github.com/react-native-device-info/react-native-device-info):

```typescript
import DeviceInfo from 'react-native-device-info';

// Phones report a little less than they are sold with: 3.8e9 bytes on a 4 GB
// iPhone 13, and 7.4e9 on an 8 GB Galaxy S23.
const small = (await DeviceInfo.getTotalMemory()) < 5e9;
const voice = small ? 'kitten-nano-en' : 'kokoro-en-v0_19';
```

On iOS, the
[increased memory limit](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.kernel.increased-memory-limit)
entitlement raises the limit on some devices. It doesn't add memory, so it won't
stop the phone from slowing down.

## Expo (config plugin)

If you use Expo with CNG (`expo prebuild`), you don't need the manual iOS Podfile, Android Gradle, or permission edits — this package ships an Expo config plugin that applies them for you. Add it to your `app.json`:

```json
{
  "expo": {
    "plugins": [
      [
        "react-native-nitro-voice",
        { "microphonePermission": "Used for on-device speech recognition. Your audio never leaves your device." }
      ]
    ]
  }
}
```

The plugin:

- adds the `sherpa-onnx-ios` CocoaPod to your Podfile (iOS),
- adds the JitPack Maven repository (Android),
- adds the microphone permission — `NSMicrophoneUsageDescription` (iOS; message configurable via the `microphonePermission` prop) and `RECORD_AUDIO` (Android).

The plugin intentionally does **not** set the iOS deployment target or Android `minSdkVersion`. This library targets **iOS 16.4+** and **Android API 29+** — the React Native 0.86 / Expo SDK 57 baseline. Expo already enforces the iOS floor for you, so in practice you only need to raise Android's `minSdkVersion` via `expo-build-properties`:

```json
[
  "expo-build-properties",
  {
    "android": { "minSdkVersion": 29 }
  }
]
```

Then run `npx expo prebuild --clean` and build a dev client. The first iOS `pod install` downloads the sherpa-onnx frameworks (~56 MiB compressed).

## Permissions

> Skip this section if you use the Expo config plugin above — it adds these for you.

### iOS

Add microphone usage description to your `Info.plist`:

```xml
<key>NSMicrophoneUsageDescription</key>
<string>Used for speech recognition</string>
```

### Android

Add the `RECORD_AUDIO` permission to your `AndroidManifest.xml`:

```xml
<uses-permission android:name="android.permission.RECORD_AUDIO" />
```

You must also request the permission at runtime before calling `startMic()` or using the default mic-enabled mode. Use `PermissionsAndroid` from React Native or a library like `react-native-permissions`.

## Usage

### Speech-to-Text (VAD-gated Whisper — recommended for conversational AI)

```typescript
import { NitroSTT } from 'react-native-nitro-voice';

const stt = await NitroSTT.create({
  modelDir: '/path/to/whisper-model',
  type: 'whisper',
  language: 'en',
});

// Start VAD-gated batch recognition (mic starts automatically)
await stt.startVADGated(
  { modelPath: '/path/to/silero_vad.onnx', minSilenceDuration: 0.4 },
  {
    onTranscript: (text) => {
      console.log('Transcript:', text);
    },
  }
);

// ... user speaks, pauses → clean transcript per utterance

// Stop (mic stops automatically)
await stt.stop();
await stt.destroy();
```

### Speech-to-Text (Streaming — real-time captions)

```typescript
import { NitroSTT } from 'react-native-nitro-voice';

const stt = await NitroSTT.create({
  modelDir: '/path/to/transducer-model',
  type: 'transducer',
});

await stt.startStreaming({
  onPartial: (text) => console.log('Partial:', text),
  onFinal: (text) => console.log('Final:', text),
});

// Mic starts automatically — stop with:
await stt.stop();
```

### Speech-to-Text (External audio source)

```typescript
const stt = await NitroSTT.create(config);

// Disable automatic mic — feed audio manually
await stt.startStreaming(callbacks, { mic: false });

// Feed pre-recorded or streamed audio
// Accepts any sample rate — resampled to 16kHz internally
stt.feedAudio(pcmArrayBuffer, 44100);
```

### Text-to-Speech

```typescript
import { NitroTTS } from 'react-native-nitro-voice';

const tts = await NitroTTS.create({
  modelDir: '/path/to/kokoro-model',
  type: 'kokoro',
  speed: 1.0,
  speakerId: 0,
  // Only needed when the lexicon isn't in modelDir — e.g. one copy shared by
  // several voices.
  files: { lexicon: '/path/to/lexicon-en-us.txt' },
});

console.log(`Sample rate: ${tts.sampleRate}, Speakers: ${tts.numSpeakers}`);

await tts.speak('Hello, world!', {
  onAudioChunk: (samples, sampleRate) => {
    // PCM Float32, delivered as it is generated.
    // The library is already playing this audio, so use the chunks for
    // waveform visualisation, recording, or analysis — not playback.
  },
  onGenerated: () => {
    // Every sample has been produced. Most of it has NOT been heard yet.
  },
  onDone: () => {
    // Playback finished. Reopen the microphone here, not in onGenerated —
    // otherwise the assistant hears itself.
  },
});

// Or, for the common case:
await tts.speakUntilDone('Hello, world!');

await tts.destroy();
```

#### Routing audio to your own player

By default `NitroTTS` plays the generated audio through the device speaker. If you
want to route it somewhere else — your own mixer, a recording buffer, an audio
graph — set `playback: false`, otherwise you'll hear the same audio twice.

```typescript
const tts = await NitroTTS.create({
  modelDir: '/path/to/kokoro-model',
  type: 'kokoro',
  playback: false, // library will not touch the audio session or speaker
});

await tts.speak('Hello, world!', {
  onAudioChunk: (samples, sampleRate) => {
    myPlayer.enqueue(samples, sampleRate); // e.g. react-native-audio-api
  },
  onDone: () => console.log('Done'),
});
```

With `playback: false` the library also leaves the iOS `AVAudioSession` category
alone, so it won't interrupt whatever else your app is playing.

### VAD Standalone

```typescript
import { NitroVAD } from 'react-native-nitro-voice';

const vad = await NitroVAD.create({
  modelPath: '/path/to/silero_vad.onnx',
  threshold: 0.5,
  minSilenceDuration: 0.5,
  minSpeechDuration: 0.25,
});

const cleanup = vad.start({
  onSpeechStart: () => console.log('Speech started'),
  onSpeechEnd: (audio) => {
    console.log(`Speech ended, ${audio.byteLength} bytes of audio`);
  },
});

// Feed 16kHz mono Float32 PCM chunks
vad.processChunk(audioChunk);

// Stop
cleanup();
vad.destroy();
```

### Raw microphone capture

`NitroAudio` is the capture layer `NitroSTT` uses, exposed on its own. Use it when
you want to own the recognition step — a cloud service, your own model, a recording —
while keeping native capture and, with `NitroVAD`, native endpointing. Nothing in
this library talks to the network; where the audio goes is entirely up to you.

```typescript
import { NitroAudio, NitroVAD } from 'react-native-nitro-voice';

const vad = await NitroVAD.create({ modelPath: '/path/to/silero_vad.onnx' });
const audio = await NitroAudio.create({ sampleRate: 16000 });

vad.start({
  onSpeechStart: () => console.log('speech started'),
  onSpeechEnd: (utterance) => {
    // A complete utterance, endpointed natively. Send it wherever you like.
    myTranscriptionService.send(utterance);
  },
});

await audio.start({
  onFrame: (samples) => vad.processChunk(samples),
});

// Later:
audio.destroy();
vad.destroy();
```

On iOS, a phone call or a change of audio route pauses capture. It resumes by
itself, starting with up to 3 seconds of silence in place of the gap, so that an
utterance cut off by the call ends there. The same goes for `NitroSTT`'s microphone.

## Mode Selection Guide

| Use Case | Mode | Model Type | Why |
|----------|------|-----------|-----|
| Conversational AI | VAD-gated | Whisper | Clean utterance boundaries, high accuracy |
| Live captions | Streaming | Transducer/Zipformer | Low latency, partial results |
| Voice commands | VAD-gated | Paraformer | Fast batch inference |
| Dictation | Streaming | Transducer | Real-time feedback |
| Multilingual | VAD-gated | SenseVoice | Multi-language support |

## API Reference

### `NitroSTT`

| Method | Description |
|--------|-------------|
| `NitroSTT.create(config: STTConfig)` | Factory — creates and initializes STT engine |
| `startStreaming(callbacks, options?)` | Start streaming recognition with `onPartial`/`onFinal`. Starts mic by default. |
| `startVADGated(vadConfig, callbacks, options?)` | Start VAD-gated batch recognition with `onTranscript`. Takes a full `VADConfig`. Starts mic by default. |
| `feedAudio(samples, sampleRate)` | Feed external audio (any sample rate, resampled internally) |
| `startMic()` | Manually start device microphone (for advanced use) |
| `stopMic()` | Manually stop microphone capture |
| `stop()` | Stop current recognition session (stops mic if active) |
| `destroy()` | Release all native resources |

### `NitroTTS`

| Method | Description |
|--------|-------------|
| `NitroTTS.create(config: TTSConfig)` | Factory — creates and initializes TTS engine |
| `speak(text, callbacks)` | Generate speech with `onAudioChunk` / `onGenerated` / `onDone`. Plays the audio unless `playback: false`. Resolves at end of *generation*. |
| `speakUntilDone(text, callbacks?)` | As above, but resolves when playback has finished, or when `stop()`, `destroy()` or another `speak()` cuts it short. `onDone` only fires in the first case. |
| `stop()` | Stop generation and playback. Neither `onGenerated` nor `onDone` fires. |
| `destroy()` | Release all native resources |
| `sampleRate` | Output sample rate of loaded model |
| `numSpeakers` | Number of speakers in loaded model |

### `NitroVAD`

| Method | Description |
|--------|-------------|
| `NitroVAD.create(config: VADConfig)` | Factory — creates and initializes VAD |
| `start(callbacks)` | Register `onSpeechStart`/`onSpeechEnd` callbacks. Returns cleanup function. |
| `processChunk(samples)` | Feed 16kHz mono Float32 PCM audio |
| `reset()` | Clear accumulated audio state |
| `destroy()` | Release all native resources |
| `windowSize` | Detection granularity in samples: 512 for Silero, 256 for TEN |

### `NitroAudio`

| Method | Description |
|--------|-------------|
| `NitroAudio.create(config?: AudioConfig)` | Factory — creates a microphone capture |
| `start({ onFrame })` | Start capturing. `onFrame(samples, sampleRate)` gets mono Float32 PCM, in frames of varying size. |
| `stop()` | Stop capturing |
| `destroy()` | Release all native resources |
| `sampleRate` | The rate frames are delivered at |

### Model files

| Function | Description |
|--------|-------------|
| `resolveSTTFiles(modelDir, type, overrides?)` | Which file was matched to which role, as `NitroSTT.create` sees it |
| `resolveTTSFiles(modelDir, type, overrides?)` | The same for `NitroTTS.create` |
| `describeModelDir(modelDir, resolved)` | The above as text, with what's in the directory and what is missing. `create` adds this to its errors. |

### Text

| Function | Description |
|--------|-------------|
| `spellOutNumbers(text)` | Writes numbers, money, times, decimals, percentages, ordinals, years and ranges out as English words. `speak()` does this itself for English lexicons; see [Several languages, and numbers](#several-languages-and-numbers). |

## Types

```typescript
type STTModelType =
  // Streaming or offline
  | 'transducer' | 'nemo_transducer' | 'paraformer' | 'nemo_ctc'
  // Streaming only
  | 'zipformer2_ctc' | 'tone_ctc'
  // Offline only
  | 'whisper' | 'sense_voice' | 'zipformer_ctc' | 'wenet_ctc' | 'dolphin'
  | 'omnilingual' | 'medasr' | 'fire_red_asr_ctc' | 'telespeech_ctc'

interface STTConfig {
  modelDir: string       // Path to directory containing model files
  type: STTModelType
  language?: string      // e.g. 'en', 'fr', 'zh' — required for Whisper
  files?: STTModelFiles  // Found automatically when omitted
  provider?: ExecutionProvider  // Default: 'cpu'
  numThreads?: number    // 1–8 (default: 2)
}

// Filenames within modelDir
interface STTModelFiles {
  encoder?: string
  decoder?: string
  joiner?: string
  model?: string
  tokens?: string
}

interface STTOptions {
  mic?: boolean          // Start microphone automatically (default: true)
}

type TTSModelType = 'vits' | 'kokoro' | 'kitten' | 'matcha'

interface TTSConfig {
  modelDir: string       // Path to directory containing model files
  type: TTSModelType
  speakerId?: number     // Speaker index for multi-speaker models (default: 0)
  speed?: number         // Speech rate multiplier (default: 1.0)
  playback?: boolean     // Play through the device speaker (default: true).
                         // Set false when routing onAudioChunk to your own player.
  files?: TTSModelFiles  // Found automatically when omitted
  provider?: ExecutionProvider  // Default: 'cpu'
  numThreads?: number    // 1–8 (default: 2)
}

// Filenames within modelDir, or absolute paths
interface TTSModelFiles {
  model?: string
  tokens?: string
  voices?: string        // Kokoro and Kitten
  acousticModel?: string // Matcha
  vocoder?: string       // Matcha
  lexicon?: string       // Comma-separated for several
  ruleFsts?: string      // Comma-separated, applied from left to right
}

interface VADConfig {
  modelPath: string      // Path to the VAD .onnx file
  model?: 'silero' | 'ten'     // Must match the file (default: 'silero')
  threshold?: number     // Speech detection threshold (default: 0.5)
  minSilenceDuration?: number  // Seconds of silence to end speech (default: 0.5)
  minSpeechDuration?: number   // Minimum seconds to count as speech (default: 0.25)
  maxSpeechDuration?: number   // Seconds after which a segment is ended anyway (default: 20)
  provider?: ExecutionProvider // Default: 'cpu'
  numThreads?: number    // 1–8 (default: 1)
}

interface AudioConfig {
  sampleRate?: number    // Capture rate in Hz (default: 16000)
}

// 'coreml' is iOS only and 'xnnpack' Android only; each falls back to the CPU elsewhere.
type ExecutionProvider = 'cpu' | 'coreml' | 'xnnpack'
```

## Coding agents

From version 0.2.1, the package includes a
[skill](https://github.com/picked-frames/react-native-nitro-voice/blob/main/packages/react-native-nitro-voice/skills/react-native-nitro-voice/SKILL.md)
for coding agents such as Claude Code, Codex and Cursor. It tells the agent how to
set the library up, choose models that fit the phones you support, take turns
without the app hearing itself, and track down common problems.

**Add it.** In your app's folder, with the library already installed, run the
[`skills`](https://github.com/vercel-labs/skills) tool:

```bash
npx skills sync
```

It links the skill from `node_modules` into the folder your agent reads, such as
`.claude/skills/`, so it stays in step with the version you have installed. It also
adds the links to `.gitignore`, so everyone on the team runs the command once.

This needs Node 22.20 or later. On an older version, run
`npx skills experimental_sync` instead. That one copies the skill, so run it again
after you update the library.

**Use it.** Ask for what you want, and the agent loads the skill when the task
calls for it:

- "Add push-to-talk transcription with react-native-nitro-voice."
- "Which speech models can we use if we support phones with 4 GB of memory?"
- "The voice assistant keeps answering itself. Fix it."

If it doesn't pick the skill up, name it: "Use the react-native-nitro-voice skill".
In Claude Code you can also type `/react-native-nitro-voice`.

**Without the tool,** add this line to your `AGENTS.md` or `CLAUDE.md`:

```md
Before working on speech, read node_modules/react-native-nitro-voice/skills/react-native-nitro-voice/SKILL.md
```

## Example Apps

**[Showcase](https://github.com/picked-frames/react-native-nitro-voice/tree/main/examples/showcase)** is a finished app: a voice assistant you can type or talk to, with everything running on the phone, including a 1.2B language model. It's made to fit a phone with 4 GB of memory. The models download on first launch, so there's nothing to set up:

```bash
# In the repo root
npm install
npm run showcase -- ios    # or: npm run showcase -- android
```

**[Demo](https://github.com/picked-frames/react-native-nitro-voice/tree/main/examples/demo)** has a screen for each part of the library: streaming and VAD-gated speech-to-text, text-to-speech, voice activity detection and raw microphone frames. Its Assistant screen puts them together with an on-device LLM. The speech-to-text and VAD screens can also run on bundled recordings, so you can try them on a simulator.

```bash
# In the repo root
npm install

cd examples/demo
cp .env.sample .env    # then edit it, as the comment in the file says
npx expo prebuild --clean
npm run ios            # or: npm run android
```

[Its README](https://github.com/picked-frames/react-native-nitro-voice/blob/main/examples/demo/README.md) covers the model bucket, the Assistant and the on-device tests.

## A note on model licences

The library is MIT, but the models and the speech stack underneath it are not all
equally permissive, and a few things are worth knowing before you ship:

- **Nothing GPL is linked.** sherpa-onnx before 2.0 statically linked espeak-ng
  (GPL-3.0) into every TTS-capable build; 2.0 removed it, and this library
  requires 2.0. Model-zoo bundles can still contain an `espeak-ng-data`
  directory, which 2.x ignores — delete it rather than ship it.
- **Lexicons are data with their own terms.** sherpa-onnx hasn't published a
  licence for the shared `lexicon-en-us.txt`; its header says it was generated
  from CMUDict and `en_list`. Check it, or bring your own lexicon, before you
  ship it.
- **TEN VAD** is Apache-2.0 with an added Agora non-compete and a
  single-application deployment clause. This library does not redistribute the
  weights; fetch them yourself and read the terms.
- **Models are licensed individually.** The sherpa-onnx model zoo mixes Apache-2.0,
  MIT, CC-BY and non-commercial models. Check the one you ship.

## License

MIT
