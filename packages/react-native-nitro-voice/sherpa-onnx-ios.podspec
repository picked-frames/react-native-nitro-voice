sherpa_version = '2.0.4'
sherpa_url = "https://github.com/k2-fsa/sherpa-onnx/releases/download/xcframework/sherpa-onnx-v#{sherpa_version}-ios-static.xcframework.zip"
# Matches the checksum in upstream's Package.swift for this version.
sherpa_sha256 = '4a4e58ea56acfb240003cb2fcf15c88117b3afbc75e779ab7fa12c7a005c8979'

# sherpa-onnx no longer bundles onnxruntime for iOS; this is the version its
# Package.swift pins (dependency on csukuangfj/onnxruntime-libs).
ort_version = '1.28.2'
ort_url = "https://github.com/csukuangfj/onnxruntime-libs/releases/download/v#{ort_version}/onnxruntime-ios-static-xcframework-#{ort_version}.xcframework.zip"
ort_sha256 = '2c2299acbb461d26d4bac4bc85985d40e7c7177ed6072703ae0846d88b0b4599'

Pod::Spec.new do |s|
  s.name = 'sherpa-onnx-ios'
  s.version = sherpa_version
  s.summary = 'Prebuilt sherpa-onnx iOS XCFrameworks'
  s.description = 'Wraps the upstream sherpa-onnx and onnxruntime static iOS XCFrameworks for CocoaPods consumption.'
  s.homepage = 'https://github.com/k2-fsa/sherpa-onnx'
  s.license = { :type => 'Apache-2.0' }
  s.authors = 'k2-fsa'
  s.platforms = { :ios => '15.1' }
  s.source = { :http => sherpa_url, :sha256 => sherpa_sha256 }

  # Upstream stopped publishing the combined `-ios.tar.bz2` after v1.13.4; iOS
  # now ships as separate SPM binary-target zips. The pod is normally consumed
  # via :path (see app.plugin.js), so fetch whatever is missing or stale here.
  #
  # The sherpa archive unpacks as `sherpa-onnx.xcframework` but holds
  # `SherpaOnnxC.framework`. CocoaPods derives the `-framework` link flag from
  # the .xcframework's basename, so it is renamed to match. Dependents include
  # the C API as <SherpaOnnxC/sherpa-onnx/c-api/c-api.h>.
  s.prepare_command = <<-CMD
    set -eu

    fetch() {
      src="$1"; dest="$2"; url="$3"; sha256="$4"; version="$5"; plist="$6"
      if [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$dest/$plist" 2>/dev/null)" = "$version" ]; then
        return
      fi
      echo "Downloading $dest $version..."
      tmp="$(mktemp -d)"
      curl -fsSL --retry 3 -o "$tmp/archive.zip" "$url"
      echo "$sha256  $tmp/archive.zip" | shasum -a 256 -c -
      unzip -q "$tmp/archive.zip" -d "$tmp"
      rm -rf "$dest"
      mv "$tmp/$src" "$dest"
      rm -rf "$tmp"
    }

    fetch sherpa-onnx.xcframework SherpaOnnxC.xcframework "#{sherpa_url}" "#{sherpa_sha256}" "#{sherpa_version}" ios-arm64/SherpaOnnxC.framework/Info.plist
    fetch onnxruntime.xcframework onnxruntime.xcframework "#{ort_url}" "#{ort_sha256}" "#{ort_version}" ios-arm64/onnxruntime.framework/Info.plist

    # Left behind by the pre-1.13.8 layout (and the :http source extraction).
    rm -rf sherpa-onnx.xcframework
  CMD

  s.vendored_frameworks = 'SherpaOnnxC.xcframework', 'onnxruntime.xcframework'
  s.preserve_paths = 'SherpaOnnxC.xcframework', 'onnxruntime.xcframework'

  # Mirrors the linkerSettings of upstream's SPM wrapper targets.
  s.frameworks = 'CoreML', 'Foundation', 'CoreFoundation'
  s.libraries = 'c++'
end
