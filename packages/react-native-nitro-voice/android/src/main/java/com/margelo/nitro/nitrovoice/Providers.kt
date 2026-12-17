package com.margelo.nitro.nitrovoice

/**
 * Maps the closed [ExecutionProvider] union onto the strings sherpa-onnx
 * expects.
 *
 * The union is deliberately small: sherpa-onnx responds to several other
 * provider strings (`rknn`, `qnn`, `axera`, `ascend`) and to any
 * `provider:configPath` form by calling `_Exit(-1)` when the backend isn't
 * compiled in — an uncatchable process kill with no exception to catch.
 * Unsupported-but-known providers fall back to CPU with a log line instead.
 */
internal fun ExecutionProvider?.toSherpaProvider(): String = when (this) {
  ExecutionProvider.COREML -> "coreml" // iOS only; sherpa logs and falls back on Android
  ExecutionProvider.XNNPACK -> "xnnpack"
  ExecutionProvider.CPU, null -> "cpu"
}

/** sherpa-onnx validates `numThreads >= 1`; a lower value fails config validation. */
internal fun Double?.toThreadCount(default: Int): Int {
  val n = this?.toInt() ?: default
  return n.coerceIn(1, 8)
}

/**
 * Runs a sherpa-onnx constructor. Since 2.0 these throw (require) when the config
 * is rejected, in words that don't say which files were at fault; [message] does.
 */
internal inline fun <T> createOrExplain(message: String, create: () -> T): T = try {
  create()
} catch (e: IllegalArgumentException) {
  throw IllegalStateException(message, e)
}
