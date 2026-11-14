# HANDOFF — read me first

**Temporary file. Delete it when the build is green; do not commit it.**

Context handoff from a Cloud Cowork session (2026-08 → 2026-09-27) to a local Claude Code
session. The Cowork session could read and write this repo through a bridge, but that
bridge's shell is a sandboxed **Linux** VM — no `xcodebuild`, `pod`, `javac`, `gradle`,
`cmake`, or Android SDK. So every line of native code below was written **blind**, without
a single compile. You have the toolchain it didn't. That's the whole reason you're here.

---

## 1. The immediate job

Get `example/` to build and launch on Android, then iOS. Nothing has ever been compiled.

```bash
cd ~/dev/picked-frames-stuff/react-native-nitro-voice

# 1. Library must be built first — the example imports from lib/
cd packages/react-native-nitro-voice && npx tsc && cd ../..

# 2. Clear the wreckage of a failed prebuild (see §5)
rm -rf example/android example/ios

# 3. Regenerate native projects
cd example
npx expo prebuild --clean        # runs pod install; first run pulls ~74 MiB,
                                 # expands to ~370 MB of xcframeworks

# 4. Android first — Kotlin fails faster and louder than Swift
npx expo run:android

# 5. Then iOS
npx expo run:ios
```

If nitrogen output looks stale at any point:

```bash
cd packages/react-native-nitro-voice && npx nitrogen
```

Sanity check before the iOS leg — CocoaPods was **not** on the PATH the desktop app sees,
though `~/.cocoapods` exists (probably rbenv/gem):

```bash
pod --version
```

---

## 2. Repo state

- Branch: **`docs/readme`**, last commit `1f92cb5 docs: readme update`
- **Everything below is uncommitted**: 75 modified, 53 untracked, 24 deleted
- The 24 deletions are `example/ios/**` and `example/android/**`. **These were tracked in
  git**, not gitignored — a failed `expo prebuild` removed them. They are fully
  regenerable from `app.json` + the config plugin, so regenerate rather than
  `git checkout`: nitro and sherpa both moved, and the old projects were generated against
  the previous versions.
- Monorepo: `packages/react-native-nitro-voice` (the library) + `example` (RN 0.86 / Expo 57
  dev-client app). The example depends on the library by relative path.

---

## 3. Version bumps applied this session (unverified by any build)

| What | From | To | Where |
|---|---|---|---|
| sherpa-onnx (iOS) | 1.13.0 | **1.13.8** | `sherpa-onnx-ios.podspec`, `NitroVoice.podspec` |
| sherpa-onnx (Android) | v1.13.0 | **v1.13.8** | `packages/.../android/build.gradle` |
| nitro-modules + nitrogen | 0.36.1 | **0.36.5** | library + example `package.json` |

Stale 1.13.0 xcframeworks (369 MB: `onnxruntime.xcframework` 317M, `sherpa-onnx.xcframework`
52M) were **deleted** so `pod install` re-downloads 1.13.8. If the iOS build complains about
missing frameworks, that's expected until `pod install` runs.

Nitrogen was re-run under 0.36.5 and the generated spec signatures came out
**byte-identical** to 0.36.1. The bump should be a no-op at the API boundary.

---

## 4. Pre-flight already done — don't redo it

Verified by reading sherpa-onnx **v1.13.8** source directly (sparse clone):

- All **38 Kotlin imports** used by `HybridSTT.kt` / `HybridTTS.kt` / `HybridVAD.kt` exist
- Every **named constructor argument** matches: `OnlineModelConfig`, `OnlineRecognizerConfig`,
  `OfflineModelConfig` (all 11 sub-configs), `EndpointRule`, `VadModelConfig`,
  `SileroVadModelConfig`, `TenVadModelConfig` (incl. `maxSpeechDuration`),
  `OfflineTtsModelConfig`, `OfflineTtsKittenModelConfig`, `OfflineTtsConfig`, `GenerationConfig`
- `Tts.generateWithConfigAndCallback` present (Tts.kt:192); `OnlineStream.release`,
  `OnlineRecognizer.createStream`, `Vad.isSpeechDetected` all present
- All **9 iOS C API functions** and **13 struct fields** used exist, including `ten_vad`,
  `max_speech_duration`, `t_one_ctc`, `zipformer2_ctc`, `zipformer_ctc`, `wenet_ctc`,
  `dolphin`, `omnilingual`, `medasr`, `fire_red_asr_ctc`, `telespeech_ctc`, `model_type`, `kitten`

**Zero API mismatches.** So if Kotlin or Swift fails to compile, suspect *our logic*, not the
sherpa surface. See §6.

---

## 5. Known damage to clean up

- `example/android/` currently holds a single orphan `settings.gradle` and **no `gradlew`** —
  a half-written prebuild. `rm -rf` it.
- `example/ios/` is fully gone.
- Root cause of the prebuild failure was Node's recursive `fs.cpSync` returning `EACCES` on
  the bridge mount. **This will not happen for you** — you're on the real filesystem as the
  real user. If prebuild still fails with EACCES, that's a genuinely different bug.

---

## 6. Highest-risk code, ranked

All written blind. If something breaks, start here.

**Android (`packages/.../android/src/main/java/com/margelo/nitro/nitrovoice/`)**

1. `HybridSTT.kt` (~512 lines) — the `Mode` enum dispatch and the `runOnProcessingThread`
   helper. Check `@Volatile` placement on the session fields.
2. `HybridTTS.kt` — generation-cancellation token; the `onGenerated` vs `onDone` split.
3. `Providers.kt` (new) — `toSherpaProvider()` / `toThreadCount()`.
4. `HybridAudio.kt`, `HybridFiles.kt` (both new, small).

**iOS (`packages/.../ios/`)**

1. `HybridTTS.swift` (~413 lines) — the `NSLock`-guarded generation token.
2. `HybridSTT.swift` (~499 lines) — `processingQueue.sync` teardown blocks in `destroy()`;
   deadlock risk if any of them is reached from the processing queue itself.
3. Swift's exhaustive `switch` over the 15 `STTModelType` cases will catch any enum case the
   Kotlin side silently tolerated. Expect Swift to find more than Kotlin does.

**Example app** — TypeScript already typechecks clean on both the library and the example.
Runtime is untested. 8 screens, hand-rolled router in `App.tsx` (no react-navigation).

---

## 7. Invariants that must NOT be "simplified"

These are load-bearing and each one was learned the hard way. Verify against sherpa's
`csrc/`, never against the shape of the API.

- **VAD must be fed exactly one window per call** — 512 samples for Silero, 256 for TEN, with
  **remainder carry-over** between calls. `AcceptWaveform` buffers internally, but the
  speech/non-speech decision is *per call*: `is_speech` is OR'd across windows and **at most
  one segment is pushed per call**. Submitting a whole chunk drops segments. A previous
  attempt to "simplify" this introduced exactly that bug on iOS while fixing it on Android.
  See `csrc/voice-activity-detector.cc`.
- **Nitro non-owning `ArrayBuffer`s from JS are only valid inside the synchronous call.**
  Copy before any thread hop. No exceptions.
- **Provider strings are a closed union** (`'cpu' | 'coreml' | 'xnnpack'`). sherpa calls
  `SHERPA_ONNX_EXIT(-1)` → `_Exit()` on an unknown provider string. Uncatchable, kills the
  app. Do not widen this to `string`.
- **No exception may escape a JNI callback.** sherpa's JNI uses `CallObjectMethod` and never
  calls `ExceptionClear`.
- Nitro JS callbacks are `AsyncJSCallback` routed through the Dispatcher — safe to invoke
  from any thread. That part you don't have to worry about.

---

## 8. Licensing landmine (do not regress)

**espeak-ng is GPL-3.0 and is statically linked into every TTS-enabled sherpa build.**
`SHERPA_ONNX_ENABLE_TTS` is all-or-nothing. GPL-3.0 §5(c) whole-work copyleft and §6
(Corresponding Source + Installation Information / anti-tivoization) make this
App-Store-incompatible for a closed-source app. Upstream intends to remove it in sherpa 2.0.0
(issue #3731) but that has **not shipped** as of 1.13.8. This is documented at length in
`COMPARISON.md` — read that section before touching anything TTS-packaging-related.

MIT `LICENSE` was added at the repo root this session (untracked).

---

## 9. After the build is green

Roadmap, roughly in order:

1. Publish the app-size benchmark (the "trimmed prebuilts are much smaller" premise was
   measured and **overturned** — the common shortcut overstates iOS by ~22x, and on Android
   the competitor's is *larger* by default; numbers are in `COMPARISON.md`)
2. Expand GitHub topics 5 → ~15; add `.mailmap`
3. Smart Turn v3 end-of-turn detector
4. `transcribeFile(path)`
5. Real resampler for `feedAudio` (currently naive)
6. R2 model catalog: unmodified upstream bundles + `catalog.json`
7. llama.rn in `AssistantScreen` (currently a stub LLM)

Release flow is **changesets + npm Trusted Publishing (OIDC)**. There is already an unreleased
changeset at `.changeset/tough-pugs-attack.md` with full notes for this batch of work.

---

## 10. Do not

- Commit `example/.env` or the R2 base URL. `.env.sample` deliberately obfuscates it
  (" DOT " for ".") to deter scrapers — keep it that way.
- Add `@types/node` to the example. Expo's `tsconfig.base` constrains `types` and it drags
  Node globals into React Native. `example/env.d.ts` declares `process.env` locally instead.
- Add AsyncStorage. Settings persist to JSON via `react-native-fs` (`src/lib/settings.ts`).
- Add react-navigation. The router in `App.tsx` is deliberate and ~200 lines.
- Add `react-native-soft-ui`. Explicitly rejected for this example app.

---

## 11. Useful context files

- `COMPARISON.md` (repo root, ~620 lines, updated 2026-09-26) — full competitive analysis vs
  `react-native-sherpa-onnx`, architecture deep-dive, licensing, app-size benchmark, and a
  log of bugs found and how they were found
- `../nitro-voice-roadmap.md` (in `picked-frames-stuff/`, outside the repo) — planning doc
