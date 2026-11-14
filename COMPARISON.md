# react-native-nitro-voice vs react-native-sherpa-onnx

A deep comparison against the main competitor in the React Native offline-speech space.
Written 2026-08-06, updated 2026-09-26 — see **Update** below. Both libraries wrap
[k2-fsa/sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx); the differences are entirely in
the RN integration layer.

**Sources.** August pass: `react-native-sherpa-onnx` from a clone of `main` @ `642b138`
(package.json `0.4.2`, npm latest `0.4.3`); `react-native-nitro-voice` from the local working
copy @ `1f92cb5` (v0.1.1). September pass: their `main` @ `67ca2e5` (v0.4.4). Everything in
§§2–7 was verified against the April clone and has not been re-read line by line since; the
architectural findings are unaffected by what shipped in 0.4.4.

---

## Update — 26 September 2026

Re-checked after a seven-week gap. Their `main` unfroze, **0.4.4** shipped on 8 September, and
the maintainer launched a paid app. The library's roadmap did not move.

**What landed.** 18 commits since 2026-04-07 — and 0.4.4 is mostly a *release* rather than new
work. The download manager, Cohere Transcribe, Qwen3-ASR hotwords, Dolphin language tags and
resumable extraction were all merged into `main` on 7 April, one commit after 0.4.2 shipped,
then sat unreleased for five months while 0.4.3 came off a hotfix branch. So those features are
new to npm consumers and five months old in the repo. Genuinely new since April: Android 16 KB
page alignment, an AGP 9 / built-in-Kotlin-plugin fix **contributed by Gabriel Donadel of the
Expo core team**, CI moved to RN 0.83.10 / Xcode 26.2, and a README rework.

**The strategic shift — they monetised an app, not the library.** Their README now leads with
**VoiceLab**: *Voice Lab: STT, TTS & More*, freemium on both stores ($2.99/month, $11.99
lifetime, ads on the free tier; v0.0.5 on 30 Aug, v0.1.0 on 1 Sep). The library is now the
substrate for a commercial product and a funnel to it, alongside a Buy Me a Coffee button.

That explains the pattern precisely: toolchain fixes get done because the app has to ship, while
VAD, diarization and source separation stay stubbed because the app implements what it needs
privately. Note the tension — VoiceLab advertises **VAD** as a feature while the SDK's own table
still says VAD is "Not yet supported, scheduled for 0.7.0".

**Three things that did not change.**

- **Issue #112 is still open with zero comments** — the New-Arch iOS
  `getEnforcing('SherpaOnnx')` install failure, filed 14 July, unacknowledged for 2½ months.
- **Still pinned to sherpa-onnx 1.12.35**, while upstream is at **v1.13.8** — fourteen releases
  back. Their own prebuilt CI is what makes bumping expensive.
- **espeak-ng's GPL-3.0 is still undocumented on their side.** Grepping the whole repo, espeak
  appears only operationally — path-length bugs, lexicon requirements. Their licensing notice
  covers FFmpeg and Shine under LGPL and stops there. The largest licensing exposure in this
  stack is unflagged by them, and documented by us.

**Growth has flattened — but don't call it a decline yet.** Monthly: 21,262 (Jul) → 20,734
(Aug) → 19,471 (30 days to 25 Sep). However the most recent single week, 19–25 Sep, is **6,447**,
well above the ~4,500/week that month implies — most likely 0.4.4 propagating through lockfiles.
The compounding has stopped; whether it reverses needs another month of data.

**Contributor question, now answered.** §10 listed this as unresolved. The commit log is 1,069
from XDcobra across two git identities, 43 from a Copilot agent, 27 from github-actions, and
**exactly one** from an outside human (the AGP 9 fix). Effectively a solo project with bot help.

**And the uncomfortable half: we shipped nothing.** `react-native-nitro-voice` is still 0.1.1 at
102 downloads/month. Everything in §7, plus the D1–D5 API work and the example-app foundation,
is still unbuilt in the working tree. Their stall changes nothing for us until we publish. The
download ratio actually got *worse* — 62× in August, 191× now — because our 340/month baseline
was inflated by a release-day spike that has since washed out.

Also still waiting: **there is no sherpa-onnx v2.x**, so the espeak-ng removal (upstream #3731)
has not shipped. Our decision to wait rather than fork holds, but it is now a three-month wait
with no date attached.

---

## 0. TL;DR

They are not the same kind of library.

**`react-native-sherpa-onnx` is a kitchen-sink SDK.** 20 STT model types, 8 TTS model types,
speech enhancement, forced alignment, hotwords, a full model download/extraction manager,
execution-provider acceleration (NNAPI / XNNPACK / Core ML / QNN), 25 CI workflows that
cross-compile sherpa-onnx + onnxruntime + FFmpeg + libarchive for both platforms, and 41 pages
of docs. It does ~190× our monthly downloads.

**`react-native-nitro-voice` is a focused, modern pipeline.** Three primitives (STT, TTS, VAD),
zero-copy `ArrayBuffer` audio over Nitro instead of boxed `number[]` over a TurboModule, real
Swift/Kotlin implementations instead of ObjC++ categories, an Expo config plugin, and a
built-in mic. It's ~3,000 lines to their ~50,000.

**The competitor's moat is breadth and build infrastructure. Their weakness is that the bridge
design is fundamentally slow for audio, and their feature roadmap has not moved since April 2026
— `main` unfroze in September for toolchain maintenance only.**

Our credible wedge, in order of defensibility:

1. **Zero-copy audio.** They marshal every PCM sample as a boxed `NSNumber`/`Double`. We pass
   `ArrayBuffer`. This is not a micro-optimisation — it's the difference between a real-time
   voice pipeline and one that fights the JS thread.
2. **VAD ships today.** Theirs is a `throw new Error('...placeholder module')`. So is diarization.
   So is source separation. All three are advertised in their npm description.
3. **Push, not poll.** Their streaming STT makes you drive a 5-call polling loop per audio chunk
   from JS. We hand you `onPartial` / `onFinal` callbacks fired from native.
4. **Expo actually works.** We ship a config plugin. They don't, and their most severe open
   issue (#112) is exactly a New-Arch/Expo install failure — filed 14 July, still open with zero
   comments as of late September.

**And we should be honest internally about the four things that will actually decide this:**
their 370 MB→80 MB prebuilt-framework work, their model auto-detection, their download manager,
and the fact that `react-native-executorch` (Software Mansion, 12k/week) is a bigger threat to
both of us than we are to each other.

---

## 1. Snapshot

| | react-native-nitro-voice | react-native-sherpa-onnx |
|---|---|---|
| Version / date | 0.1.1 — 2026-07-24 | **0.4.4 — 2026-09-08** |
| Published versions | 3 | 17 |
| Weekly downloads (19–25 Sep) | 15 | 6,447 |
| Monthly downloads (to 25 Sep) | 102 | 19,471 |
| GitHub stars / forks | 6 / 0 | 36 / 5 |
| Commits on `main` | 19 | 1,140 |
| Last commit on `main` | 2026-07-24 | 2026-09-08 |
| Last *feature* commit | 2026-07-24 | **2026-04-07** |
| Open issues | 0 | 6 (incl. the same install blocker) |
| CI workflows | 1 (`release.yml`) | 22 |
| Tests | 0 | 2 JS + 1 C++ suite |
| Hosted docs | 5 sections | 41 pages |
| Bridge | Nitro Modules (JSI, codegen) | TurboModule (codegen) |
| iOS language | Swift | ObjC++ (`.mm`) + 1 Swift file |
| Android language | Kotlin | Kotlin + ~4,800 lines JNI C++ |
| sherpa-onnx pinned | **1.13.0** | 1.12.35 (upstream: **v1.13.8**) |
| Platform floor | iOS 16.4+ / API 29+ / New Arch only | iOS 13+ / API 24+ (claims RN 0.70+) |
| Package size (npm) | ~30 KB source | ~2–3 MB source, 0 binaries |
| License | MIT (LICENSE now at root) | MIT + `THIRD_PARTY_LICENSES/` — but no espeak GPL-3.0 notice |

Their growth stopped compounding: +129% → +43% → +13% MoM across Apr→Jul, then 21,262 → 20,734 →
19,471 through late September. The 19–25 Sep week is an outlier on the high side, probably 0.4.4
moving through lockfiles — see **Update**.

---

## 2. Architecture

### 2.1 The bridge — this is the whole argument

**Theirs.** A single TurboModule singleton (`SherpaOnnx`) with **72 promise-returning methods**,
keyed by string handles (`stt_1`, `tts_2`, …). Every audio buffer crosses as a plain `number[]`:

```ts
// their src/NativeSherpaOnnx.ts
acceptSttWaveform(streamId: string, samples: number[], sampleRate: number): Promise<void>
generateTts(...): Promise<{ samples: number[]; sampleRate: number }>
```

On iOS that becomes `for (NSNumber *n in samples) floatSamples.push_back([n floatValue]);`
— one boxed object per sample. One second of 16 kHz audio is 16,000 `NSNumber` allocations,
*per chunk, per direction*. On Android it's `FloatArray(samples.size()) { samples.getDouble(it).toFloat() }`
over a `ReadableArray`.

They know. `runCTCForcedAlignment` passes its vocab as a stringified JSON blob with the comment
*"stringified to reduce bridge overhead"* — the mitigation exists in exactly two places and
neither is the audio path.

**Ours.** `ArrayBuffer` in both directions, via Nitro:

```ts
// our src/specs/STT.nitro.ts
feedAudio(samples: ArrayBuffer, sampleRate: number): void
```

```kotlin
// our HybridSTT.kt — no boxing, no copy on the way in
val floatBuffer = samples.getBuffer(false).order(ByteOrder.nativeOrder()).asFloatBuffer()
```

This is the single most defensible technical claim we have, and it is currently **undocumented
and unbenchmarked**. See §8.

### 2.2 Events and control flow

**Theirs.** Six event names over the legacy `DeviceEventEmitter` (`ttsStreamChunk`,
`pcmLiveStreamData`, …), untyped at the codegen level, process-global — JS filters by
`instanceId` + `requestId` by hand. There's a forced `setImmediate` yield in their streaming TTS
"so the bridge can register listeners before native emits", i.e. a race the design doesn't
otherwise prevent.

**Streaming STT has no push model at all.** The caller drives:

```ts
await stream.acceptWaveform(samples, 16000);
if (await stream.isReady()) { await stream.decode(); }
const result = await stream.getResult();
const done = await stream.isEndpoint();
```

Five bridge round-trips per chunk (or one, via the batched `processAudioChunk`), on the JS
thread, at ~30 chunks/second. Live mic audio arrives on a *different* channel that you then
feed back in yourself: base64 → `DataView.getInt16` scalar loop → `Float32Array` →
`Array.from()` → `ReadableArray` → `FloatArray`. Five representations per chunk.

**Ours.** Native-invoked callbacks, typed by the Nitro spec:

```ts
await stt.startStreaming({
  onPartial: (text) => setCaption(text),
  onFinal:   (text) => commit(text),
});
```

Mic capture is internal. There is no JS in the hot path.

### 2.3 Threading

**Theirs, Android: inference runs on the JS thread.** TurboModule methods are invoked directly
from JSI, and their helpers do the work inline before resolving. Verified:
`transcribeFile`, `transcribeSamples`, `processSttAudioChunk` (`while (isReady) decode`),
`generateTts`, `writeTtsPcmChunk` (a blocking `AudioTrack.write`), and every `enhance*`
method. Only init, alignment, and extraction are dispatched off-thread — and the TTS-init
executor's comment says it was added to stop the *debugger* WebSocket from racing, not as policy.

**Theirs, iOS:** no `methodQueue`, so RN gives them one serial background queue for the whole
module. JS isn't blocked, but all 72 methods serialize behind each other, and
`transcribeFile`/`transcribeSamples` hold a **process-global `std::mutex`** for the entire decode
— two STT instances cannot decode concurrently even in principle.

**Ours.** Nitro `Promise.async` off the JS thread, plus explicit per-hybrid workers:
`DispatchQueue(qos: .userInteractive)` on iOS, `Executors.newSingleThreadExecutor()` on Android,
and a `Thread.MAX_PRIORITY` capture thread. Callbacks hop to main before touching JS.

This is a real, demonstrable difference in perceived responsiveness — and again, undocumented.

### 2.4 Audio capture and resampling

| | ours | theirs |
|---|---|---|
| iOS capture | `AVAudioEngine` + `AVAudioConverter` | `AudioQueue` |
| Android capture | `AudioRecord` @ **native 16 kHz, PCM_FLOAT** | `AudioRecord` @ 16k/44.1k/48k probe, PCM_16BIT |
| Resampling (mic) | iOS: real `AVAudioConverter`. Android: **none needed** | linear interpolation, **no anti-alias filter**, both platforms |
| Delivery to JS | n/a — stays native | base64 Int16 → per-sample `DataView` loop in JS |
| Chunk size | 512 (matches Silero VAD window) | ~0.1 s |

Their 48 kHz → 16 kHz path aliases everything above 8 kHz back into the band, and on iOS the
base64 encode happens **on the main thread**, ~10×/second. Ours never leaves native and, on
Android, never resamples at all.

Caveat: our `feedAudio()` resampler (for external audio) is the same naive nearest-neighbour
drop-sample as theirs. See §7.

### 2.5 Native implementation

**Theirs, iOS:** one `RCTEventEmitter` subclass split into ObjC++ categories —
`+TTS.mm` alone is 1,877 lines, `+Alignment.mm` 704, `SherpaOnnxAudioConvert.mm` 954 — over a
plain-C++ wrapper layer, plus a 10-file `model_detect/` tree duplicated 1:1 with the Android JNI
version. Exactly one Swift file (24 lines, checks for an ANE).

**Theirs, Android:** Kotlin helpers calling the **sherpa-onnx Kotlin API** from a prebuilt AAR
for inference, plus ~4,800 lines of their own JNI C++ for model detection, archive extraction,
FFmpeg conversion and SHA-256. No prefab — a hand-rolled 4-stage Gradle resolver
(local → jniLibs → a personal GitHub-Pages Maven at `xdcobra.github.io/maven` → GitHub release
zip → throw).

**Ours:** ~1,400 lines of Swift + ~700 of Kotlin, both calling the same upstream APIs directly
(sherpa-onnx C API on iOS, Kotlin API on Android). Nitro generates the binding layer; our only
C++ is a 9-line `JNI_OnLoad`. Android uses standard prefab + a JitPack Gradle coordinate.

**Read:** their approach buys them platform reach and model breadth at the cost of a codebase
that's ~17× larger and duplicated across two native languages. Ours is far cheaper to extend
per-feature, which matters because we're one person.

### 2.6 Install, size, and Expo

| | ours | theirs |
|---|---|---|
| Expo config plugin | **yes** (`app.plugin.js`) | **no** — the README's one Expo mention refers to a *peer dep's* plugin |
| Expo Go | no (native code) | no |
| Prebuild / dev client | yes, plugin handles Podfile + JitPack + permissions | yes, but all edits manual and lost on every prebuild |
| iOS frameworks | upstream k2-fsa release, **~370 MB** download at `pod install` | their own trimmed prebuilts, **~80 MB** |
| iOS network at build | GitHub release CDN | **unauthenticated `api.github.com`** — 60 req/hr/IP, aborts the whole `pod install` on rate-limit |
| Android artifacts | JitPack `com.github.k2-fsa:sherpa-onnx:v1.13.0` | personal GitHub-Pages Maven + 4-stage fallback |
| Native `.so` count | sherpa + ORT + `libNitroVoice.so` | **~16 `.so` × 4 ABIs** (incl. FFmpeg ×7, libarchive, zstd) |
| Forced extra deps | none | `@dr.pogodin/react-native-fs`, `@kesha-antonov/react-native-background-downloader`, `play:asset-delivery`, `mmkv-shared` — all non-optional |
| Est. Android native payload | smaller (no FFmpeg/libarchive) | ~25–45 MB **per ABI**; ~100–180 MB universal APK |
| Build-time opt-outs | none | `SHERPA_ONNX_DISABLE_FFMPEG`, `SHERPA_ONNX_DISABLE_LIBARCHIVE` |

Two things cut against us here and we should say so plainly:

- **Their 80 MB beats our 370 MB** on first-install DX. They built CI to cross-compile trimmed
  sherpa-onnx/ORT/FFmpeg/libarchive for both platforms; we pull the full upstream release.
  That's the single biggest infrastructure gap, and it's months of work to close.
- **They statically link LGPL FFmpeg + Shine on iOS** and push the obligation onto the app
  developer. That's arguably a compliance problem for their users — and an argument for our
  "we ship less" position, since we link none of it.

Their stated "RN >= 0.70" floor is not credible: the Android library is `compileSdk 36` / AGP
8.7.2 / JDK 17 / Kotlin 2.0.21 with codegen TurboModules, and their example sets
`newArchEnabled=true`. Their *real* floor is much closer to ours than their README claims.

---

## 3. Feature matrix

| Capability | ours | theirs |
|---|---|---|
| **STT — offline/batch** | 5 types: whisper, transducer, paraformer, nemo_ctc, sense_voice | **20 types** incl. Moonshine, Canary, Dolphin, Qwen3, Cohere, FireRed, MedASR, Omnilingual, TeleSpeech |
| **STT — streaming** | 3 types (transducer, paraformer, nemo_ctc), push callbacks | 5 types, **polled** |
| STT — endpointing | hardcoded rules (2.4s / 1.2s / 20s) | fully configurable `EndpointConfig` |
| STT — hotwords / biasing | ✗ | ✓ (transducer + nemo_transducer) |
| STT — language selection | one `language?: string` | per-model curated code tables for 8 model families |
| STT — model auto-detection | ✗ | ✓ (`detectSttModel`, native file sniffing) |
| STT — file transcription | ✗ (`feedAudio` only) | ✓ `transcribeFile` |
| **TTS** | 3 types: vits, kokoro, matcha | **8 types** + voice cloning (Zipvoice, Pocket) |
| TTS — true streaming | **iOS only** — see §7 | ✓ both platforms |
| TTS — built-in playback | ✓ (always on — see §7) | streaming only; batch returns raw samples |
| TTS — timestamps / subtitles | ✗ | ✓ fast + wav2vec2 forced-alignment modes (English only) |
| TTS — save / share audio | ✗ | ✓ (SAF helpers, Android-heavy) |
| **VAD** | **✓ shipped** — standalone + VAD-gated STT | **✗ `throw new Error('placeholder')`** — roadmapped 0.7.0 |
| Speaker diarization | ✗ | **✗ placeholder** — roadmapped 0.5.0 |
| Source separation | ✗ | **✗ placeholder** — roadmapped 0.6.0 |
| Speech enhancement | ✗ | ✓ (GTCRN, DPDFNet) — batch + streaming |
| Keyword spotting | ✗ | ✗ (PR #111 exists, closed unmerged) |
| **Built-in mic capture** | ✓ internal, never touches JS | ✓ but PCM round-trips through JS |
| Execution providers | CPU only, `numThreads` hardcoded to 2 | CPU / NNAPI / XNNPACK / Core ML / QNN + capability probes |
| Model download manager | ✗ (example app rolls its own) | ✓ registry, checksums, resume, background, LRU eviction, licensing CSVs |
| Archive extraction | ✗ | ✓ libarchive (tar.bz2, tar.zst) |
| Audio format conversion | ✗ | ✓ FFmpeg |
| Play Asset Delivery | ✗ | ✓ |

**The honest read:** on breadth we lose badly, and no amount of positioning changes that. But
three of the six features in *their npm description* — diarization, separation, VAD — are
throwing stubs, and their docs site publishes pages for all three anyway. That's a real,
citable credibility gap, and VAD is the one we can point at with a working implementation.

---

## 4. API design

**Theirs** — closure-based factories returning plain objects, over a native singleton keyed by
string handles. Two handle levels for streaming (engine → stream). Some rough edges:

- `initializeStt` takes **15 positional parameters**; `initializeOnlineSttWithOptions` was moved
  to an options object specifically to "avoid iOS TurboModule marshalling crash with many args"
  — the same hazard, fixed on only one of the two paths.
- Batch and streaming TTS are **disjoint engines over the same model** — using both loads the
  model twice.
- `updateParams` encodes "unset" as `Number.NaN` across the bridge.
- Two unrelated things are both called `hotwords`.
- `checkDiskSpace()` is a public export whose underlying `getAvailableDiskSpace()`
  **hardcodes a 10 GB return value**.
- Their VAD/diarization/separation stubs mix `async` (rejects) and non-`async` (throws
  synchronously) on `Promise`-returning signatures, so `.catch()` won't catch two of the three.

**Ours** — ES classes with private constructors and static async factories:

```ts
const stt = await NitroSTT.create({ modelDir, type: 'whisper', language: 'en' });
await stt.startVADGated(vadPath, { onTranscript: (t) => log(t) });
```

Cleaner, smaller, and the mic lifecycle is folded into `startStreaming`/`stop` with an opt-out
(`{ mic: false }`) — a nice touch they don't have. The cost is that our config surface is thin
enough to be limiting: no `numThreads`, no `provider`, no decoding method, no endpoint tuning,
no per-call speaker/speed override (both are baked in at `create()`).

---

## 5. Where we win

1. **Zero-copy `ArrayBuffer` audio** vs per-sample boxing. Structural, not incremental.
2. **Push callbacks** vs a JS-driven polling loop for streaming STT.
3. **Inference genuinely off the JS thread** on both platforms, vs blocking JS on Android and a
   single serialized queue + global STT mutex on iOS.
4. **VAD works.** Standalone and as a gate for batch Whisper. Theirs throws.
5. **Expo config plugin.** Their worst open issue is an Expo/New-Arch install failure.
6. **Newer sherpa-onnx** — 1.13.0 vs their 1.12.35, which is now fourteen upstream releases
   behind. Their prebuilt CI is what makes bumping expensive for them.
7. **Better mic path.** Android captures native 16 kHz float (zero resampling); iOS uses a real
   `AVAudioConverter`. Theirs uses unfiltered linear interpolation on both.
8. **No forced dependencies.** They make every consumer install RNFS + a background downloader,
   plus MMKV and Play asset-delivery on Android, whether or not they're used.
9. **We document the espeak-ng GPL-3.0 exposure.** They do not — their licensing notice stops at
   FFmpeg and Shine under LGPL. For anyone shipping closed-source, that is the single most
   consequential thing about this stack, and only one of the two READMEs mentions it.
10. **~3,000 lines vs ~50,000.** Auditable, and cheap for one person to keep moving.
11. **Their roadmap is parked.** VAD, diarization and source separation have been "scheduled for
    0.5.0/0.6.0/0.7.0" since March and have not moved; the maintainer's attention is on a
    commercial app built atop the SDK. See **Update**.

## 6. Where we lose

1. **Traction: 62× monthly downloads.** Their three *dead* sibling packages each out-download us.
2. **Model breadth: 20 vs 5 STT, 8 vs 3 TTS.** No Moonshine, no Canary, no voice cloning.
   *Partly addressed unreleased:* 15 STT types and 4 TTS types now exist in the working tree.
3. **No model management.** They have a full download/extract/verify/evict manager; we have an
   example app with a hand-rolled downloader and a `.env` for an R2 bucket.
4. ~~**No model auto-detection.**~~ *Addressed in the working tree, unreleased.* File
   *resolution* now happens automatically (§7, D5) so an unzipped model-zoo bundle works as-is.
   Model *type* detection was deliberately skipped. Until it is published this is still a loss.
5. ~~**CPU only.**~~ *Addressed in the working tree, unreleased.* `provider` and `numThreads`
   are now configurable (D3), though NNAPI is unreachable upstream and QNN is out of scope.
6. **370 MB vs 80 MB** iOS framework download.
7. **Docs: 5 sections vs 41 pages.** Nothing on troubleshooting, bundle size, or model setup
   beyond a table.
8. **Zero tests, one CI workflow.** They have 25 workflows and cross-compilation pipelines.
9. **Narrower platform floor** (iOS 16.4+ / API 29+ / New Arch only vs iOS 13+ / API 24+).
10. **No file transcription, no enhancement, no alignment/subtitles, no hotwords.**
11. **Bus factor 1**, and two git identities make it look like 2. In fairness, theirs is also
    effectively 1 — see the contributor breakdown in **Update**.

---

## 7. Bugs found in our code — and what was done about them

Found while reading for this comparison, then extended by an adversarial review of
the fixes themselves. **All items below were fixed on 2026-08-06** unless marked
OPEN. None of it has been run on a device yet — see §10.

### Fixed

**Android streaming STT created a stream per chunk.** `HybridSTT.kt.processStreamingChunk`
called `recognizer.createStream()` on every ~32 ms chunk, so no decoding context carried
across chunks, `isEndpoint` was meaningless, and one native stream leaked per chunk
(~30/second). iOS was correct. Now one long-lived stream per session.

**TTS double-played audio.** Both platforms play generated audio themselves *and* pass the
same PCM to `onAudioChunk`, while the README told consumers to feed those samples to their
own player. Added `TTSConfig.playback` (default `true`); with `playback: false` the library
also leaves the iOS `AVAudioSession` category alone. README corrected.

**Android TTS was not streaming.** It used the blocking `generateWithConfig`, firing
`onAudioChunk` once at the end, while the README advertised streaming with no caveat.
Now uses `generateWithConfigAndCallback`.

**VAD windowing was wrong on both platforms — in opposite directions.** sherpa-onnx makes
*one* speech/non-speech decision per `AcceptWaveform` call (`is_speech` is OR-ed across
every window in the call) and can push at most one segment per call; upstream's own comment
says *"Please don't use a very large n."* Android passed whole chunks, collapsing many
windows into one decision — with ~1 s chunks a short pause never registers, so `onSpeechEnd`
stops firing and `wasSpeaking` latches `true` forever. iOS windowed at 512 but dropped the
sub-window remainder of every chunk. Both now window at 512 and carry the remainder.

> This one is worth remembering: the first fix here *introduced* the Android failure mode
> on iOS by "simplifying" to whole-chunk submission. The adversarial review caught it.
> Verify against `csrc/`, not against the API's shape.

**Non-owning `ArrayBuffer` read off-thread.** `STT.feedAudio` and `VAD.processChunk` on both
platforms dispatched to a background thread and *then* read `samples.data` /
`samples.getBuffer()`. Nitro's own docs: *"Non-owning ArrayBuffers ... can only be safely
accessed within the synchronous function's scope. Once you switch Threads, data access is
not safe anymore."* A use-after-free on every JS-supplied buffer. Now copied synchronously.

**Native handles freed under active use.** `stop()`/`destroy()`/re-`start` mutated
recognizers, streams and VAD handles from the caller's thread while the processing worker
was mid-decode. The sherpa JNI and C API both cast the pointer without validating it, so
this was a SIGSEGV, not an exception. All lifecycle mutation is now serialized onto the
same worker that does the processing.

**Session-switch bugs.** `startStreaming`/`startVADGated` leaked the previous recognizer
(hundreds of MB for a transducer), could publish a new recognizer paired with the *old*
stream, set `isRunning` before the handles were visible (dropping the first fraction of a
second of every utterance), and left the other mode's handles set so audio could be routed
into the wrong pipeline. Fixed with an explicit mode on Android, symmetric teardown on iOS,
and `isRunning` published last.

**`speak()` cancellation used a boolean.** A `stop()` followed by a new `speak()` reset the
flag and *un-cancelled* the older generation — two utterances then interleaved into the same
player and the wrong `onComplete` fired. Replaced with a monotonic generation token on both
platforms.

**`destroy()` freed the TTS engine mid-generation** and released `AudioTrack` with writes
still queued. Now bounded-waits for the generation callback to unwind and drains playback
first.

**Exceptions escaped the Android TTS callback into JNI**, which calls `CallObjectMethod`
and never calls `ExceptionClear` — a pending exception then makes every subsequent JNI call
undefined behaviour. The callback body is now fully guarded.

**Leaked `SherpaOnnxGeneratedAudio` on iOS.** `SherpaOnnxOfflineTtsGenerateWithConfig`
allocates and returns the full utterance even when a progress callback is supplied; the
result was discarded. ~2.6 MB per 30 s utterance.

**`initialize()` twice leaked the model** on both platforms (and left a second
`AVAudioEngine` holding the iOS audio session).

**No `LICENSE` at the repo root** — it lived only under `packages/`, so GitHub reported the
repo license as None. Copied to the root.

### OPEN

- **`onComplete` fires at end of generation, not end of playback.** With RTF ≈ 0.1 it fires
  roughly 10× early. Any app that unmounts or calls `destroy()` on `onComplete` truncates
  the utterance. Fixing this changes public semantics, so it needs a decision: fire on
  playback completion, or add a separate `onPlaybackComplete`.
- **Unbounded playback queue.** The whole utterance's PCM accumulates in memory while the
  writer drains at 1× realtime. Fine for sentences, not for long-form reading.
- **`feedAudio` resampling is nearest-neighbour** (`input[floor(i / ratio)]`, no low-pass) —
  the same flaw we criticise in theirs (§2.4). Doesn't affect the mic path. Either use a
  real resampler or document that callers should supply 16 kHz.
- **Swift 6 / strict concurrency.** `HybridTTS.swift` and `HybridVAD.swift` capture `self`
  in `@Sendable` closures without the `@unchecked Sendable` that `HybridSTT` carries; they
  will not compile under complete strict-concurrency checking. And `@unchecked Sendable` on
  `HybridSTT` is an assertion we should stop making now that the races behind it are fixed.
- **Version-floor inconsistency**: `NitroVoice.podspec` says iOS 16.4, `sherpa-onnx-ios.podspec`
  says 15.1, `app.plugin.js`'s comment says 15.5, the README says 16.4.
- **Placeholder git URL** in `NitroVoice.podspec` (`github.com/user/...`).
- **Dead code**: unused `processingQueue` and unused `import AVFoundation` in
  `HybridTTS.swift`/`HybridSTT.swift`; `TTSCallbackContext.onComplete` is stored and never
  invoked; a redundant elvis on a non-null `OfflineTts` constructor means TTS model-load
  failure isn't actually caught where it looks like it is.

## 8. Roadmap — prioritized

### Now

1. ~~Fix the Android per-chunk stream bug~~ — **done**.
2. ~~Verify the VAD windowing question~~ — **done**, and it turned out to be wrong on both
   platforms in opposite directions. Fixed.
3. ~~`LICENSE` at repo root~~ — **done**.
4. ~~Playback opt-out + README correction~~ — **done** (`TTSConfig.playback`).
5. **Build and run it.** Nothing in §7 has been compiled or exercised. Kotlin and Swift both
   need a real build, and the VAD/streaming changes need audio through them on a device.
   Argent is already set up to drive the iOS Simulator.
6. **Expand GitHub topics** from 5 to ~15 — add `sherpa-onnx`, `offline`, `on-device`, `stt`,
   `tts`, `whisper`, `expo`, `ios`, `android`, `nitro`. Free discoverability; they have 20.
7. **`.mailmap`** to collapse `Bryce` / `Bryce McMath`.
8. **Decide the `onComplete` semantics** (§7 OPEN) before anyone builds on the current
   behaviour.

### Next (the differentiation work)

9. **Benchmark and publish the bridge claim.** Measure `ArrayBuffer` vs `number[]` for a 30 s
   utterance, and time-to-first-partial for streaming STT on both libraries, same device,
   same model. Highest-ROI content available to us, and *nobody has written it* — there is
   currently zero head-to-head material in this space. Natural fit for a pickedframes.ca
   writing (the TTS/STT draft already in `drafts/` may be the vehicle).
10. **Expose the knobs we hardcode:** `numThreads`, `provider`, `decodingMethod`, endpoint
    rules, per-call `speakerId`/`speed`. Cheap, and removes the "toy" objection.
11. **`transcribeFile(path)`.** Common request, small surface, we can't do it at all today.
12. **A real resampler** for `feedAudio`, or document the 16 kHz expectation (§7 OPEN).
13. **Docs parity on the high-intent pages:** troubleshooting, model setup, bundle size, and
    an explicit "how this compares" page. People search those after they've decided to try you.

### Later (the moat-narrowing work)

14. **Model auto-detection.** Their `detectSttModel` is the difference between "works with any
    model-zoo download" and "works if you name files exactly right". Could be pure TS — sniff
    the directory, don't reimplement their C++.
15. **Execution providers** — Core ML on iOS, NNAPI/XNNPACK on Android. Where the real-world
    latency win lives, and currently a flat "CPU only" for us.
16. **Trimmed iOS prebuilts** to get off the 370 MB upstream tarball. Expensive (it's their
    entire CI moat) — weigh against simply documenting the one-time cost.
17. **More model types**, driven by demand rather than parity. Moonshine and the
    SenseVoice family first.
18. **A model download helper** — even a thin, optional `react-native-nitro-voice/download`
    subpath would remove the biggest "but theirs does X" objection. The example app already
    has the logic; it just isn't a public API.

### Explicitly *not* doing

Speech enhancement, source separation, diarization, FFmpeg audio conversion, Play Asset
Delivery, forced alignment/subtitles. These are why their package is what it is. Chasing them
converts our main advantage (small, fast, focused) into their main disadvantage.

---

## 9. Positioning

Consistent with the "proof, not claims" principle: every line below is checkable against source.

> **The React Native speech library that doesn't fight the JS thread.**
> Zero-copy audio over Nitro Modules, native push callbacks, and VAD that actually ships.

Supporting points, in the order they should appear on the docs site and README:

- **Zero-copy audio.** PCM crosses as `ArrayBuffer`, not as a JS array of boxed numbers. *(Back
  this with the benchmark from §8.7 before leading with it.)*
- **Streaming that streams.** `onPartial` / `onFinal` fired from native — no polling loop, no
  audio round-tripping through JavaScript.
- **VAD included.** Standalone, and as a gate for batch Whisper — the pattern conversational AI
  actually needs.
- **Expo-ready.** One config plugin; `expo prebuild` and you're done.
- **Small on purpose.** Three primitives, no FFmpeg, no libarchive, no forced peer dependencies.

Audience framing (per the contract-client positioning): this is the library that shows we can
build a correct, fast native module — not the library that has the most checkboxes. That's the
right story for the audience we're actually selling to, and it happens to be true.

**What not to claim** until it's fixed: "streaming TTS" without an Android caveat (§7 P1),
"real-time streaming STT" on Android (§7 P0), and any performance claim we haven't measured.

---

## 10. Verification notes

Confirmed by reading source in both repos. Where a claim came from metadata rather than code,
it's noted below.

**Not verified / open questions:**

- ~~Why their `main` was stale at 2026-04-07 while `pushed_at` was later and 0.4.3 shipped in
  May~~ — **answered** (Sep): 0.4.3 was cut from a hotfix branch containing only the 16 KB page
  fix, which is why `main` looked frozen while npm moved. The April feature work stayed
  unreleased until 0.4.4 in September.
- ~~Their contributor count (GitHub HTML said 3, libraries.io said 14)~~ — **answered** (Sep):
  1,069 commits from XDcobra across two identities, 43 from a Copilot agent, 27 from
  github-actions, one from an outside human.
- Binary size estimates (§2.6) are reasoned from artifact tags and their CI's `MIN_SIZE=52428800`
  gate on `libsherpa-onnx.a`, **not measured**. Nobody has published APK/IPA deltas for either
  library. Worth measuring for the benchmark post.
- ~~Whether sherpa-onnx 1.13.0's `Vad.acceptWaveform` buffers sub-window input~~ — **answered**:
  it does buffer (`last_.insert(...)`, `if (last_.size() < window_size) return;`), but the
  speech/non-speech *decision* is per-call, not per-window, so feeding large chunks is still
  wrong. See §7.
- **Nothing in §7 has been run on a device.** The fixes typecheck and the specs regenerate,
  but neither the Kotlin nor the Swift has been compiled, and no audio has been through the
  pipeline. Argent is set up to drive the iOS Simulator — that is the next step before any
  release.
- Their npm publish dates for 0.1.0 and 0.2.0 (registry JSON too large to page through).
- Whether the late-September download spike (6,447 in the week to 25 Sep, against a monthly rate
  implying ~4,500) is 0.4.4 adoption or noise. Needs another month.
- Whether VoiceLab ships VAD through unreleased SDK code or bypasses the public SDK path. Its
  store listing advertises VAD; the SDK says VAD is unsupported. Not resolvable from outside.
