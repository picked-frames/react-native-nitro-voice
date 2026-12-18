---
name: react-native-nitro-voice
description: Add offline speech-to-text, text-to-speech, voice activity detection or a voice assistant to a React Native or Expo app with react-native-nitro-voice. Use when installing it, choosing or downloading models, writing code with NitroSTT, NitroTTS, NitroVAD or NitroAudio, or fixing silent audio, missing model files, an assistant that answers itself, or an app killed for using too much memory.
---

# react-native-nitro-voice

Speech on the device through sherpa-onnx. Nothing goes over the network, and no
models are included: the app downloads them and passes local paths.

The full API and every config type are in
`node_modules/react-native-nitro-voice/README.md`. Read the part you need before
writing code, because it matches the installed version. This file covers what
the types can't tell you.

## Install

1. Install `react-native-nitro-voice` and `react-native-nitro-modules`. Nitro has
   to be 0.37.2 or a later 0.37 release. The app has to use the New Architecture.
2. Set Android's `minSdkVersion` to 29. The Expo plugin doesn't do this; use
   `expo-build-properties`. iOS needs 16.4.
3. Expo: add `react-native-nitro-voice` to `plugins` in `app.json`, then run
   `npx expo prebuild --clean` if the project generates its native folders.
   Bare React Native: follow "iOS Setup", "Android Setup" and "Permissions" in
   the README.
4. Rebuild the app. It doesn't run in Expo Go, and reloading JavaScript isn't enough.

On Android, ask for `RECORD_AUDIO` at runtime before opening the microphone.

## Choose the mode and models

| The app needs | Use |
|---|---|
| Whole utterances: assistants, commands | `NitroSTT.startVADGated` with an offline model (`whisper`, `sense_voice`, `nemo_transducer`) and Silero VAD |
| Words as they are spoken: captions, dictation | `NitroSTT.startStreaming` with a streaming model (`transducer`, `zipformer2_ctc`) |
| A voice | `NitroTTS` with `kitten` (small), `vits` (Piper) or `kokoro` (best, and large) |
| Audio for another recognizer | `NitroAudio`, with `NitroVAD` to cut it into utterances |

Not every `transducer`, `nemo_transducer`, `paraformer` or `nemo_ctc` bundle can
stream. Check that the bundle's name or page says "streaming".

## Memory

Work this out before choosing models. A phone closes an app that uses too much
memory, and no JavaScript error is raised.

- Add up everything that is loaded at the same time, including any on-device LLM.
  The "Memory" section of the README has measured figures for common models. For
  others, take the size of the files it loads and add 100–400 MB.
- On a 4 GB phone, keep the total under about 1.2 GB. At 1.8 GB, an iPhone 13 ran
  a voice more than three times slower than normal. An 8 GB Galaxy S23 ran the same
  voice at full speed with 2 GB loaded.
- Ask which phones the app has to support. If the answer includes 4 GB phones,
  start with Whisper tiny or a streaming Zipformer, and KittenTTS or Piper. Offer
  Parakeet or Kokoro only where `DeviceInfo.getTotalMemory()` shows there is room.
- Long text can go into one `speak()`, which generates it sentence by sentence.
  Keep the sentences short: a voice's memory grows with the length of the longest
  one and isn't given back until `destroy()`.

## Get the models onto the device

- Download on first launch into a permanent directory, such as
  `RNFS.DocumentDirectoryPath`. Don't put models in the JavaScript bundle.
- sherpa-onnx publishes `.tar.bz2` files, which React Native can't unpack without
  another native library. Repack them as `.zip` and host them yourself.
- Point `modelDir` at the unpacked folder. Keep upstream's filenames, because the
  library works out which file is which. Set `files` only if it gets that wrong.
- Every English voice also needs a lexicon. Most bundles don't have one, so add
  [`lexicon-en-us.txt`](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/lexicon-en-us.txt)
  to the voice's folder.
- For Kokoro v1.x, name the lexicons and rule files. See "Several languages, and
  numbers" in the README.
- Delete any `espeak-ng-data` folder. It is ignored, and it is GPL.
- Tell the user to check the licence of each model they ship. Some forbid
  commercial use.

## Take turns in a voice assistant

Nothing cancels echo, so an open microphone hears the app's own voice and the
assistant answers itself. Close it for the whole reply:

```typescript
let replying = false;

await stt.startVADGated(
  { modelPath: vadPath },
  {
    onTranscript: async (text) => {
      // Speech that was already cut off when the microphone closed still arrives.
      if (replying || !text.trim()) return;
      replying = true;
      stt.stopMic();
      try {
        await tts.speakUntilDone(await answer(text));
      } finally {
        await stt.startMic();
        replying = false;
      }
    },
  }
);
```

- Reopen the microphone when playback ends: after `speakUntilDone`, or in
  `onDone`. `speak()` resolves, and `onGenerated` fires, when the audio has been
  generated, which is long before it has been heard.
- Don't speak an empty string. `speak()` rejects when there is nothing to say.
- `speakUntilDone` also resolves when `stop()`, `destroy()` or another `speak()`
  cuts it short, so code after the `await` always runs. `onDone` fires only if the
  speech played to the end. Use that if the app has to know the difference.

## Load and free

- Create each engine once and keep it. Loading takes from a fraction of a second
  to several seconds. Don't create one per utterance or per render.
- Call `destroy()` when a screen closes. JavaScript garbage collection doesn't
  free the models in time, and a second copy can get the app killed.
- A screen can close while `create()` is still running. Check afterwards, or
  nobody is left to free the engine:

```typescript
useEffect(() => {
  let closed = false;
  let tts: NitroTTS | undefined;

  NitroTTS.create(config)
    .then((engine) => {
      if (closed) return engine.destroy();
      tts = engine;
    })
    .catch(showError);

  return () => {
    closed = true;
    void tts?.destroy();
  };
}, []);
```

## When something is wrong

| Symptom | Cause |
|---|---|
| `speak()` rejects and says no audio was produced | The lexicon is missing, or has none of the words |
| Names or rare words are missing from the speech | They aren't in the lexicon. Add lines for them |
| Numbers are skipped | English lexicons get them written out by `speak()`, but only when every lexicon's filename says English (`lexicon-en-us.txt`). Otherwise call `spellOutNumbers(text)` first, or set `files.ruleFsts` if the bundle has `.fst` files for its language |
| Kokoro skips everyday words such as "minutes" or "that's" | Its lexicons leave out words its own front end derives. Load a second lexicon with them: `examples/showcase/scripts/kokoro-extra-lexicon.py` in the repo writes one |
| The audio plays twice | The library already plays it. Don't play `onAudioChunk` as well, or set `playback: false` |
| The assistant answers itself | The microphone was open during the reply. See "Take turns" |
| `create()` rejects and lists files | The error says what is in the folder and what it couldn't match. Check for a nested folder after unzipping |
| Text appears when nobody is speaking | Whisper makes words up in silence. Use a VAD, raise its `threshold`, or try another model |
| Speech is slower than real time | Set `numThreads: 4` |
| Android still shows the memory as used after `destroy()` | Android keeps freed memory with the app and reuses it. It is a leak only if the figure keeps growing each time you create and destroy an engine |
| The app closes with no JavaScript error | It probably ran out of memory. See "Memory" |

To check recognition without a microphone, pass `{ mic: false }` and give a
recording to `feedAudio(samples, sampleRate)` as mono Float32 PCM. It works on
simulators too.
