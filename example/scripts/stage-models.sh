#!/usr/bin/env bash
#
# Builds the model-bucket layout that src/catalog/defaultCatalog.ts expects,
# from upstream sherpa-onnx releases.
#
#   scripts/stage-models.sh [filter ...]
#
# With no arguments every catalog model is staged; otherwise only assets whose
# name contains one of the filters (e.g. `amy kitten lexicon silero`).
#
# Output, under example/.r2-staging/ (gitignored):
#   bucket/   upload its contents to the bucket root, as-is
#   cache/    upstream downloads, reused between runs
#
# Archives are repacked from .tar.bz2 to .zip, because React Native can't read
# bz2 without another native dependency, and `espeak-ng-data` is removed:
# sherpa-onnx >= 2.0 ignores it, and it is GPL-3.0. Nothing else changes —
# filenames stay as upstream ships them, since the library resolves them.
#
# bucket/manifest.tsv records each output's size (for the catalog's
# `sizeBytes`) and sha256 next to the upstream artifact it came from.
#
# To test against a local copy instead of the bucket:
#   (cd .r2-staging/bucket && python3 -m http.server 8787)
#   adb reverse tcp:8787 tcp:8787           # Android emulator
#   EXPO_PUBLIC_R2_BASE_URL=http://localhost:8787 npx expo start --dev-client --clear

set -euo pipefail

UPSTREAM=https://github.com/k2-fsa/sherpa-onnx/releases/download

ARCHIVES=(
  asr-models/sherpa-onnx-streaming-zipformer-en-2023-06-26.tar.bz2
  asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.tar.bz2
  asr-models/sherpa-onnx-whisper-tiny.en.tar.bz2
  asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09.tar.bz2
  tts-models/kokoro-en-v0_19.tar.bz2
  tts-models/vits-piper-en_US-amy-low.tar.bz2
  tts-models/kitten-nano-en-v0_1-fp16.tar.bz2
)

FILES=(
  asr-models/silero_vad.onnx
  asr-models/ten-vad.onnx
  tts-models/lexicon-en-us.txt
)

here="$(cd "$(dirname "$0")/.." && pwd)"
root="$here/.r2-staging"
bucket="$root/bucket"
cache="$root/cache"
mkdir -p "$bucket/models" "$cache"

wanted() {
  [ $# -gt 1 ] || return 0
  local name="$1"; shift
  for f in "$@"; do
    case "$name" in *"$f"*) return 0 ;; esac
  done
  return 1
}

fetch() {
  local asset="$1" dest="$cache/$(basename "$1")"
  if [ ! -s "$dest" ]; then
    echo "  downloading $asset" >&2
    curl -fsSL --retry 3 -o "$dest.part" "$UPSTREAM/$asset"
    mv "$dest.part" "$dest"
  fi
  printf '%s' "$dest"
}

manifest="$bucket/manifest.tsv"
[ -f "$manifest" ] || printf 'path\tbytes\tsha256\tupstream\tupstream_sha256\n' > "$manifest"

record() {
  local out="$1" upstream="$2" src="$3" rel
  rel="${out#"$bucket"/}"
  # Replace any earlier row for this path.
  grep -v "^$rel	" "$manifest" > "$manifest.tmp" || true
  mv "$manifest.tmp" "$manifest"
  printf '%s\t%s\t%s\t%s\t%s\n' "$rel" "$(stat -f %z "$out")" \
    "$(shasum -a 256 "$out" | cut -d' ' -f1)" "$UPSTREAM/$upstream" \
    "$(shasum -a 256 "$src" | cut -d' ' -f1)" >> "$manifest"
  echo "  -> $rel ($(stat -f %z "$out") bytes)" >&2
}

for asset in "${ARCHIVES[@]}"; do
  wanted "$asset" "$@" || continue
  name="$(basename "$asset" .tar.bz2)"
  out="$bucket/models/$name.zip"
  echo "$name" >&2
  src="$(fetch "$asset")"

  work="$(mktemp -d)"
  tar -xjf "$src" -C "$work"
  # Bundles wrap everything in one directory; the catalog's stripRoot expects it.
  top="$(ls "$work")"
  if [ "$(printf '%s\n' "$top" | wc -l | tr -d ' ')" != 1 ] || [ ! -d "$work/$top" ]; then
    echo "  expected a single top-level directory in $asset, got: $top" >&2
    exit 1
  fi
  if [ -d "$work/$top/espeak-ng-data" ]; then
    rm -rf "$work/$top/espeak-ng-data"
    echo "  removed espeak-ng-data" >&2
  fi
  rm -f "$out"
  (cd "$work" && zip -q -r -X "$out" "$top" -x '*.DS_Store')
  rm -rf "$work"
  record "$out" "$asset" "$src"
done

for asset in "${FILES[@]}"; do
  wanted "$asset" "$@" || continue
  name="$(basename "$asset")"
  out="$bucket/models/$name"
  echo "$name" >&2
  src="$(fetch "$asset")"
  cp "$src" "$out"
  record "$out" "$asset" "$src"
done

echo >&2
column -t -s $'\t' "$manifest" | cut -c1-120 >&2
