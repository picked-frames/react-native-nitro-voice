/**
 * ONNX Runtime execution provider.
 *
 * Deliberately a closed union: sherpa-onnx treats several other provider
 * strings (`rknn`, `qnn`, `axera`, `ascend`) and any `provider:configPath`
 * form as a request to use a backend that isn't compiled in, and responds
 * with `_Exit(-1)` — an uncatchable process kill with no JS error.
 *
 * - `cpu` — always available. The default, and the right answer for VAD and
 *   for any small or stateful model.
 * - `coreml` — iOS only. Falls back to CPU elsewhere. Worth measuring for
 *   large single-session offline encoders (whisper, sense_voice, nemo_ctc);
 *   frequently *slower* for streaming transducers and TTS, and the bundled
 *   ONNX Runtime has no model cache, so it recompiles on every init.
 * - `xnnpack` — Android. Falls back to CPU on iOS (not compiled into the
 *   prebuilt). Pair with a low `numThreads`: sherpa-onnx doesn't reduce the
 *   session thread count, so XNNPACK's own pool can oversubscribe the CPU.
 *
 * NNAPI is intentionally absent: the official sherpa-onnx Android artifact is
 * built at API 21 and NNAPI needs 27, so the code path is compiled out.
 */
export type ExecutionProvider = 'cpu' | 'coreml' | 'xnnpack'
