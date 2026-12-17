---
'react-native-nitro-voice': minor
---

Move to sherpa-onnx 2.0.4, which removes espeak-ng: nothing GPL-licensed is linked any more.

**Breaking**

- **TTS needs a lexicon.** sherpa-onnx 2.x has no built-in phonemizer, so text reaches VITS/Piper, Kokoro, Kitten and Matcha models through a word-to-phoneme lexicon. Most model-zoo voices don't ship one; sherpa-onnx publishes a shared English lexicon (`tts-models/lexicon-en-us.txt`). Put it in the model directory (it is found as `lexicon.txt` or a single `lexicon*.txt`) or pass `files.lexicon`. Words missing from the lexicon are skipped.
- `TTSModelFiles.dataDir` is removed. sherpa-onnx 2.x ignores espeak-ng data, and bundles that still contain `espeak-ng-data` can drop it.

**Added**

- `TTSModelFiles` entries can be absolute paths, so one lexicon (or vocoder) can be shared by several voices; `lexicon` also takes a comma-separated list. Kokoro v1.x now works by naming the lexicons for the languages it should speak.
- `TTSModelFiles.ruleFsts` loads the rule files that come with some bundles and write numbers and dates out as words. Without them, digits in Chinese text were silently skipped; only a file called `rule.fst` was ever loaded.

**Changed**

- `speak()` rejects when the model produces no audio — a missing lexicon, or text made only of words the lexicon doesn't contain — instead of resolving in silence.
- Kitten doesn't stream under sherpa-onnx 2.0.4: the utterance is generated in one batch and `onAudioChunk` fires once.

**Fixed**

- iOS errors reach JS as plain messages instead of `Error Domain=… UserInfo=…` dumps.
- Android names the files it couldn't load when an STT or VAD model is missing or wrong, as iOS does.

**Size**

- The iOS frameworks are ~56 MiB to download (~220 MB unpacked), down from ~74 MiB.
