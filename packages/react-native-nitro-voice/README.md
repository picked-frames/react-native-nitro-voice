# react-native-nitro-voice

[![npm version](https://img.shields.io/npm/v/react-native-nitro-voice)](https://www.npmjs.com/package/react-native-nitro-voice)
[![npm downloads](https://img.shields.io/npm/dm/react-native-nitro-voice)](https://www.npmjs.com/package/react-native-nitro-voice)
[![license](https://img.shields.io/npm/l/react-native-nitro-voice)](https://www.npmjs.com/package/react-native-nitro-voice)

Fully offline, on-device **Speech-to-Text** and **Text-to-Speech** for React Native, powered by [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) and [Nitro Modules](https://github.com/mrousavy/nitro).

- All inference runs on-device — no network calls, no cloud dependency
- Models are not bundled — consumers download and manage their own model files
- New Architecture only (Nitro Modules)
- iOS 16.4+, Android API 29+

## Features

| Feature | Description |
|---------|-------------|
| **STT Streaming** | Real-time transcription with partial + final results. Best with transducer/Zipformer models. |
| **STT VAD-gated** | VAD detects end-of-speech, then runs batch inference. Best with Whisper models for conversational AI. |
| **TTS Streaming** | Generate speech from text with streaming PCM output. Supports VITS, Kokoro, Matcha models. Plays through the device speaker by default — opt out with `playback: false`. |
| **VAD Standalone** | Voice Activity Detection as a standalone utility for custom pipelines. |
| **Mic Capture** | Built-in microphone capture (16kHz mono). Also supports external audio via `feedAudio()`. |
| **Audio Tap** | `NitroAudio` exposes raw mic frames on their own, so you can pair native capture and VAD with your own recognizer. |
| **Acceleration** | Optional `provider` / `numThreads` on every engine. Defaults to CPU. |

## Installation

```bash
npm install react-native-nitro-voice react-native-nitro-modules
```

### iOS Setup

Add the following line to your app's `ios/Podfile` **inside the target block**, before calling `use_react_native!`:

```ruby
pod 'sherpa-onnx-ios', :path => '../node_modules/react-native-nitro-voice'
```

Then run:

```bash
cd ios && pod install
```

CocoaPods downloads the sherpa-onnx and onnxruntime XCFrameworks from their upstream GitHub releases automatically on first install — about 48 MiB over the wire, expanding to roughly 190 MB on disk. No manual framework management required.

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

## Model Directory Structure

Models are **not bundled** with the library. Download models from the [sherpa-onnx model zoo](https://k2-fsa.github.io/sherpa-onnx/) and place them in your app's accessible file system.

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
| `vits` | model, tokens, lexicon |
| `kokoro` | model, voices, tokens, lexicon |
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

Kitten doesn't stream in sherpa-onnx 2.0.1: the whole utterance is generated
first and `onAudioChunk` fires once.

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

Because models aren't bundled, your app fetches them at runtime, stores them in a writable directory on-device (e.g. `RNFS.DocumentDirectoryPath`), and passes those local paths to `NitroSTT.create`, `NitroTTS.create`, and `startVADGated`. There's no prescribed transport — obtain the model files from the [sherpa-onnx model zoo](https://k2-fsa.github.io/sherpa-onnx/), host them wherever you like, and download them on first launch.

The [example app](https://github.com/picked-frames/react-native-nitro-voice/tree/main/example) is a complete, working reference for this. Its catalog (`example/src/catalog/`) lists upstream model-zoo bundles, repacked from `.tar.bz2` to `.zip` with their filenames unchanged, and downloads each one with [`react-native-fs`](https://github.com/itinance/react-native-fs)' `downloadFile` before unpacking it with [`react-native-zip-archive`](https://github.com/mockingbot/react-native-zip-archive). TTS voices fetch the shared English lexicon alongside. The library's filename resolution then finds the encoder, tokens, lexicon and so on in each directory. The files are served from a Cloudflare R2 bucket (base URL injected via `example/.env`); `example/scripts/stage-models.sh` builds that bucket's contents from the upstream releases.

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

Then run `npx expo prebuild --clean` and build a dev client. The first iOS `pod install` downloads the sherpa-onnx frameworks (~48 MiB compressed).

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
```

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
| `speakUntilDone(text, callbacks?)` | As above, but resolves when playback has finished. |
| `stop()` | Cancel in-progress generation |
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

## Types

```typescript
type STTModelType = 'whisper' | 'transducer' | 'paraformer' | 'nemo_ctc' | 'sense_voice'

interface STTConfig {
  modelDir: string       // Path to directory containing model files
  type: STTModelType
  language?: string      // e.g. 'en', 'fr', 'zh' — required for Whisper
}

type TTSModelType = 'vits' | 'kokoro' | 'matcha'

interface TTSConfig {
  modelDir: string       // Path to directory containing model files
  type: TTSModelType
  speakerId?: number     // Speaker index for multi-speaker models (default: 0)
  speed?: number         // Speech rate multiplier (default: 1.0)
  playback?: boolean     // Play through the device speaker (default: true).
                         // Set false when routing onAudioChunk to your own player.
}

interface VADConfig {
  modelPath: string      // Path to silero_vad.onnx
  threshold?: number     // Speech detection threshold (default: 0.5)
  minSilenceDuration?: number  // Seconds of silence to end speech (default: 0.5)
  minSpeechDuration?: number   // Minimum seconds to count as speech (default: 0.25)
}

interface STTOptions {
  mic?: boolean          // Start microphone automatically (default: true)
}
```

## Example App

The `example/` directory contains a demo app showing:
- VAD-gated Whisper STT with microphone input
- Kokoro TTS with text input

The example app downloads its models from an R2 bucket. Before running, copy `example/.env.sample` to `example/.env` and set the bucket base URL:

```
R2_BASE_URL=https://pub-28d1fdcf7fc645feb5a92306699262f7 DOT r2 DOT dev
```

To run:

```bash
# Install deps
npm install

cd example

npm run ios
# or
npm run android
```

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
