# Demo

An [Expo](https://expo.dev) (CNG) app with a screen for each part of `react-native-nitro-voice`, and a choice of models to try on each. For a finished app built on one set of models, see the [showcase](../showcase).

## Setup

The example downloads its models at runtime from a bucket. Copy the env sample and set your bucket base URL:

```bash
cp .env.sample .env
# then edit .env and set EXPO_PUBLIC_R2_BASE_URL
```

The bucket holds upstream sherpa-onnx bundles repacked as `.zip`, the shared
English TTS lexicon, a small LLM for the Assistant, a `NOTICE.md` with each
file's source and licence, and `catalog.json`, which the app prefers over its
bundled catalog. `scripts/stage-models.sh` builds all of it from the upstream
releases into `.r2-staging/bucket/`, and `scripts/upload-models.sh` uploads
it with rclone. To try a staged copy without uploading it:

```bash
(cd .r2-staging/bucket && python3 -m http.server 8787)
adb reverse tcp:8787 tcp:8787   # Android emulator only
EXPO_PUBLIC_R2_BASE_URL=http://localhost:8787 npx expo start --dev-client --clear
```

## Run

Install once from the repo root:

```bash
npm install
```

Then build and launch a dev client (the first iOS build downloads the sherpa-onnx frameworks, ~56 MiB):

```bash
npx expo prebuild --clean
npx expo run:ios       # or: npx expo run:android
```

After the first native build, `npm start` gives you fast JS reloads on the dev client.

## The Assistant

The Assistant screen runs the whole loop on device: VAD-gated speech to text,
a reply from a local LLM through [llama.rn](https://github.com/mybigday/llama.rn),
then text to speech. Download **Qwen3 0.6B** on the Models screen and pick it
on the Assistant screen; with no language model picked, replies just echo what
was heard, which is enough to test the loop. Thinking is turned off, since
Qwen3 otherwise spends hundreds of tokens in a `<think>` block before it
answers. llama.rn's `npm install` step downloads its prebuilt native libraries
from its GitHub release and checks them against SHA-256 hashes.

## Testing without a microphone

The streaming STT, VAD-gated STT, VAD and Assistant screens have a **Use test
audio** switch. It feeds a bundled LibriSpeech recording through `feedAudio` /
`processChunk` at real-time pace instead of opening the mic, so recognition can
be checked on a simulator or emulator and gives the same result every run. The
expected transcript is shown under the clip; "Both, with a pause" produces two
utterances. The clips and their licence are in [`assets/audio`](assets/audio/README.md).

> Live-mic STT needs a real device (or a simulator with host-mic access). The Android emulator's virtual microphone often returns silence unless "Virtual microphone uses host audio input" is enabled and the emulator has macOS mic permission.

## Tests

`npm test` in the repo root runs the library's unit tests. The tests in
`__tests__/*.harness.ts` run inside this app, on a simulator or emulator, with
[React Native Harness](https://www.react-native-harness.dev): real models
transcribe the bundled recordings, a generated sentence is transcribed back, and
Kokoro v1.1 speaks English and Chinese.
They need a dev client installed, but no bucket and no running Metro:

```bash
npm run test:ios       # the running iPhone simulator, or the newest one installed
npm run test:android   # the running emulator; start one first
```

The first run downloads about 410 MB of models from sherpa-onnx's releases into
`.test-models/`. CI runs the same tests on every pull request. It also installs
the packed library into a new Expo app and builds that, which you can do with
`scripts/check-package.sh ios` (or `android`) from the repo root.
