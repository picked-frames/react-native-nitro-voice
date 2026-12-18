#!/usr/bin/env bash
#
# Builds the model bucket that src/catalog/defaultCatalog.ts expects, from
# upstream releases. Upload the result with scripts/upload-models.sh.
#
#   scripts/stage-models.sh [filter ...]
#
# With no arguments the bucket is rebuilt from scratch; otherwise only assets
# whose name contains one of the filters (e.g. `kitten lexicon silero`) are
# restaged, and everything else is left as it is.
#
# Output, under examples/demo/.r2-staging/ (gitignored):
#   bucket/   the bucket root, as-is:
#     models/        the files the catalog downloads
#     licenses/      licence texts for the hosted files that don't carry one
#     NOTICE.md      what each file is, where it came from and under what terms
#     catalog.json   the remote catalog the app prefers over its bundled copy
#     manifest.tsv   size and sha256 of each file, next to its upstream source
#   cache/    upstream downloads, reused between runs
#
# Archives are repacked from .tar.bz2 to .zip, because React Native can't read
# bz2 without another native dependency, and `espeak-ng-data` is removed:
# sherpa-onnx >= 2.0 ignores it, and it is GPL-3.0. Where upstream ships no
# licence file, one is added (LICENSE, or MODEL_LICENSE for FunASR). Nothing
# else changes: filenames stay as upstream ships them, since the library
# resolves them.
#
# Deliberately not hosted (see NOTICE.md): TEN VAD, whose licence forbids
# passing it on to other developers, and Piper's Amy voice, whose base voice
# was trained on non-commercial data.
#
# To test against a local copy instead of the bucket:
#   (cd .r2-staging/bucket && python3 -m http.server 8787)
#   adb reverse tcp:8787 tcp:8787           # Android emulator
#   EXPO_PUBLIC_R2_BASE_URL=http://localhost:8787 npx expo start --dev-client --clear

set -euo pipefail

UPSTREAM=https://github.com/k2-fsa/sherpa-onnx/releases/download

# Paths under $UPSTREAM.
ARCHIVES=(
  asr-models/sherpa-onnx-streaming-zipformer-en-2023-06-26.tar.bz2
  asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.tar.bz2
  asr-models/sherpa-onnx-whisper-tiny.en.tar.bz2
  asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09.tar.bz2
  tts-models/kokoro-en-v0_19.tar.bz2
  tts-models/kitten-nano-en-v0_1-fp16.tar.bz2
)

# Paths under $UPSTREAM, or full URLs (pinned to a revision where possible).
FILES=(
  asr-models/silero_vad.onnx
  tts-models/lexicon-en-us.txt
  https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/50968a4468ef4233ed78cd7c3de230dd1d61a56b/Qwen3-0.6B-Q4_K_M.gguf
)

# Licence texts published into bucket/licenses/.
LICENSES=(
  "Apache-2.0.txt https://www.apache.org/licenses/LICENSE-2.0.txt"
  "MIT-openai-whisper.txt https://raw.githubusercontent.com/openai/whisper/main/LICENSE"
  "MIT-silero-vad.txt https://raw.githubusercontent.com/snakers4/silero-vad/master/LICENSE"
  "FunASR-MODEL_LICENSE.txt https://raw.githubusercontent.com/modelscope/FunASR/main/MODEL_LICENSE"
  "GPL-3.0.txt https://www.gnu.org/licenses/gpl-3.0.txt"
  "BSD-2-Clause-cmudict.txt https://raw.githubusercontent.com/cmusphinx/cmudict/master/LICENSE"
)

# The licence file to add to an archive that ships without one: "<file in
# licenses/> <name inside the archive>", or nothing if upstream's is enough.
# (Parakeet's README already carries its CC BY 4.0 attribution.)
added_license() {
  case "$1" in
    sherpa-onnx-streaming-zipformer-*) echo "Apache-2.0.txt LICENSE" ;;
    sherpa-onnx-whisper-*) echo "MIT-openai-whisper.txt LICENSE" ;;
    sherpa-onnx-sense-voice-*) echo "FunASR-MODEL_LICENSE.txt MODEL_LICENSE" ;;
  esac
}

here="$(cd "$(dirname "$0")/.." && pwd)"
root="$here/.r2-staging"
bucket="$root/bucket"
cache="$root/cache"

# A full run starts from an empty bucket, so nothing dropped from the lists
# above lingers in it.
[ $# -gt 0 ] || rm -rf "$bucket"
mkdir -p "$bucket/models" "$bucket/licenses" "$cache/licenses"

wanted() {
  [ $# -gt 1 ] || return 0
  local name="$1"; shift
  for f in "$@"; do
    case "$name" in *"$f"*) return 0 ;; esac
  done
  return 1
}

url_of() {
  case "$1" in https://*) printf '%s' "$1" ;; *) printf '%s/%s' "$UPSTREAM" "$1" ;; esac
}

fetch() {
  local url dest
  url="$(url_of "$1")"
  dest="$cache/$(basename "$1")"
  if [ ! -s "$dest" ]; then
    echo "  downloading $url" >&2
    curl -fsSL --retry 3 -o "$dest.part" "$url"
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
    "$(shasum -a 256 "$out" | cut -d' ' -f1)" "$(url_of "$upstream")" \
    "$(shasum -a 256 "$src" | cut -d' ' -f1)" >> "$manifest"
  echo "  -> $rel ($(stat -f %z "$out") bytes)" >&2
}

echo "licences" >&2
for entry in "${LICENSES[@]}"; do
  name="${entry%% *}" url="${entry#* }"
  if [ ! -s "$cache/licenses/$name" ]; then
    curl -fsSL --retry 3 -o "$cache/licenses/$name" "$url"
  fi
  cp "$cache/licenses/$name" "$bucket/licenses/$name"
done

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
  lic="$(added_license "$name")"
  if [ -n "$lic" ]; then
    cp "$cache/licenses/${lic%% *}" "$work/$top/${lic#* }"
    echo "  added ${lic#* }" >&2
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

cp "$here/scripts/bucket-NOTICE.md" "$bucket/NOTICE.md"

# The remote catalog, generated from the bundled one so the two can't drift.
# An empty base URL leaves its download URLs as bucket paths (/models/…),
# which the app resolves against whichever base it fetched the catalog from.
(cd "$here" && EXPO_PUBLIC_R2_BASE_URL= node --no-warnings -e "
  import('./src/catalog/defaultCatalog.ts').then((m) =>
    process.stdout.write(JSON.stringify(m.defaultCatalog, null, 2) + '\n'))
") > "$bucket/catalog.json"
echo "catalog.json" >&2

# Every file the catalog points at must be in the bucket, at the size it says.
(cd "$here" && node --no-warnings -e "
  const fs = require('fs')
  const cat = JSON.parse(fs.readFileSync('$bucket/catalog.json', 'utf8'))
  let bad = 0
  for (const m of cat.models) {
    const files = [m.download.url, ...(m.extras ?? []).map((e) => e.url)]
    let total = 0
    for (const u of files) {
      const p = '$bucket' + u
      if (!fs.existsSync(p)) { console.error('  missing: ' + u + ' (' + m.id + ')'); bad++; continue }
      total += fs.statSync(p).size
    }
    if (total !== m.sizeBytes) { console.error('  size mismatch: ' + m.id + ' catalog ' + m.sizeBytes + ', bucket ' + total); bad++ }
  }
  if (bad) process.exit(1)
  console.error('catalog matches the bucket')
")

echo >&2
column -t -s $'\t' "$manifest" | cut -c1-120 >&2
