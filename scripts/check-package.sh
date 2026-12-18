#!/usr/bin/env bash
#
# Installs the library into a brand-new Expo app the way the README says to,
# from the same tarball npm would publish, and makes a release build of it.
#
#   scripts/check-package.sh ios|android
#
# The example app can't catch what this does: it resolves the library from the
# repo, so a file missing from the package's "files" list, a dependency that is
# only installed here, or a broken config plugin would go unnoticed.

set -euo pipefail

platform="${1:-}"
case "$platform" in ios|android) ;; *) echo "usage: $0 ios|android" >&2; exit 2 ;; esac

repo="$(cd "$(dirname "$0")/.." && pwd)"
lib="$repo/packages/react-native-nitro-voice"
# The Expo SDK the example uses, e.g. 57.
sdk="$(node -p "require('$repo/examples/demo/package.json').dependencies.expo.match(/\d+/)[0]")"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

echo "── Packing"
# The .tsbuildinfo too, or tsc thinks lib/ is up to date and writes nothing.
rm -rf "$lib/lib" "$lib/tsconfig.tsbuildinfo"
npm run typescript --prefix "$lib"
(cd "$lib" && npm pack --silent --pack-destination "$work")
tarball="$(ls "$work"/*.tgz)"
tar -tzf "$tarball" | sed 's|^package/||' | sort > "$work/files"
for f in lib/index.js lib/index.d.ts src/index.ts app.plugin.js react-native.config.js \
  NitroVoice.podspec sherpa-onnx-ios.podspec android/build.gradle android/CMakeLists.txt \
  android/src/main/AndroidManifest.xml ios/HybridSTT.swift \
  nitrogen/generated/ios/NitroVoice+autolinking.rb \
  nitrogen/generated/android/NitroVoice+autolinking.gradle; do
  grep -qxF "$f" "$work/files" || { echo "Missing from the package: $f" >&2; exit 1; }
done
if grep -E '__tests__|\.xcframework|(^|/)build/|\.tsbuildinfo$' "$work/files"; then
  echo "The files above should not be in the package." >&2
  exit 1
fi

echo "── Creating an Expo SDK $sdk app"
cd "$work"
export CI=1
npx --yes create-expo-app@latest app --template "blank-typescript@sdk-$sdk" --no-agents-md
cd app
npm install "$tarball" react-native-nitro-modules
npx expo install expo-build-properties
node - <<'JS'
const fs = require('fs')
const app = JSON.parse(fs.readFileSync('app.json', 'utf8'))
app.expo.ios = { ...app.expo.ios, bundleIdentifier: 'com.example.packagecheck' }
app.expo.android = { ...app.expo.android, package: 'com.example.packagecheck' }
app.expo.plugins = [
  ['react-native-nitro-voice', { microphonePermission: 'To hear you.' }],
  ['expo-build-properties', { android: { minSdkVersion: 29 } }],
]
fs.writeFileSync('app.json', JSON.stringify(app, null, 2))
JS
cat > App.tsx <<'TSX'
import { useEffect, useState } from 'react'
import { Text } from 'react-native'
import { NitroAudio, NitroSTT, NitroTTS, NitroVAD, type STTConfig } from 'react-native-nitro-voice'

const config: STTConfig = { modelDir: '/nowhere', type: 'whisper', language: 'en' }

export default function App() {
  const [status, setStatus] = useState('')
  useEffect(() => {
    NitroSTT.create(config).catch((e: Error) => setStatus(e.message))
  }, [])
  return <Text>{[status, NitroAudio.name, NitroTTS.name, NitroVAD.name].join(' ')}</Text>
}
TSX
npx tsc --noEmit

echo "── Building for $platform"
npx expo prebuild --platform "$platform" --no-install
if [ "$platform" = ios ]; then
  cd ios
  LANG=en_US.UTF-8 pod install
  xcodebuild -workspace ./*.xcworkspace -scheme "$(basename ./*.xcworkspace .xcworkspace)" \
    -configuration Release -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
    -derivedDataPath build ARCHS=arm64 ONLY_ACTIVE_ARCH=NO CODE_SIGNING_ALLOWED=NO -quiet build
else
  cd android
  # One 64-bit and one 32-bit ABI: the generated C++ is compiled for each.
  ./gradlew app:assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a --console=plain
  # Captured first: with pipefail, grep -q would end unzip early and fail the pipe.
  contents="$(unzip -l app/build/outputs/apk/release/app-release.apk)"
  for so in libNitroVoice.so libsherpa-onnx-jni.so libonnxruntime.so; do
    grep -q "lib/arm64-v8a/$so" <<< "$contents" || { echo "$so is not in the APK" >&2; exit 1; }
  done
fi

echo "── The package installs and builds on $platform"
