const { compileModsAsync } = require('@expo/config-plugins')
const fs = require('fs')
const os = require('os')
const path = require('path')

const withNitroVoice = require('../app.plugin')

const PODFILE = `platform :ios, '16.4'

target 'App' do
  use_expo_modules!
  config = use_native_modules!(config_command)
end
`
const BUILD_GRADLE = `buildscript {
  repositories {
    google()
  }
}

allprojects {
  repositories {
    google()
    mavenCentral()
  }
}
`
const INFO_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict></dict></plist>
`
const MANIFEST = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <application android:name=".MainApplication"/>
</manifest>
`

let root
const at = (file) => path.join(root, file)
const read = (file) => fs.readFileSync(at(file), 'utf8')
const write = (file, contents) => {
  fs.mkdirSync(path.dirname(at(file)), { recursive: true })
  fs.writeFileSync(at(file), contents)
}

/** Runs the plugin's mods over the project in `root`, as `expo prebuild` would. */
const prebuild = (props) =>
  compileModsAsync(
    withNitroVoice(
      {
        name: 'App',
        slug: 'app',
        ios: { bundleIdentifier: 'com.example.app' },
        android: { package: 'com.example.app' },
      },
      props
    ),
    { projectRoot: root, platforms: ['ios', 'android'] }
  )

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'nitro-voice-plugin-'))
  write('package.json', '{}')
  write('ios/Podfile', PODFILE)
  write('ios/App/Info.plist', INFO_PLIST)
  write('ios/App/AppDelegate.swift', '')
  write('ios/App.xcodeproj/project.pbxproj', '')
  write('android/build.gradle', BUILD_GRADLE)
  write('android/app/src/main/AndroidManifest.xml', MANIFEST)
})

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

it('adds the pod, the Maven repository and the permissions', async () => {
  await prebuild()
  expect(read('ios/Podfile')).toMatch(
    /use_expo_modules!\n {2}pod 'sherpa-onnx-ios', :path => .*react-native-nitro-voice/
  )
  expect(read('android/build.gradle')).toMatch(
    /allprojects {\s*repositories {\s*maven { url 'https:\/\/jitpack\.io' }/
  )
  expect(read('android/app/src/main/AndroidManifest.xml')).toContain(
    'android.permission.RECORD_AUDIO'
  )
  expect(read('ios/App/Info.plist')).toContain('NSMicrophoneUsageDescription')
})

it('changes nothing the second time', async () => {
  const files = [
    'ios/Podfile',
    'ios/App/Info.plist',
    'android/build.gradle',
    'android/app/src/main/AndroidManifest.xml',
  ]
  await prebuild()
  const first = files.map(read)
  await prebuild()
  expect(files.map(read)).toEqual(first)
})

it('adds the pod to a Podfile without Expo modules', async () => {
  write('ios/Podfile', PODFILE.replace('  use_expo_modules!\n', ''))
  await prebuild()
  expect(read('ios/Podfile')).toMatch(
    /target 'App' do\n {2}pod 'sherpa-onnx-ios'/
  )
})

it("uses the app's microphone message", async () => {
  await prebuild({ microphonePermission: 'To hear you.' })
  expect(read('ios/App/Info.plist')).toContain('<string>To hear you.</string>')
})

it('keeps a microphone message that is already there', async () => {
  write(
    'ios/App/Info.plist',
    INFO_PLIST.replace(
      '<dict></dict>',
      '<dict><key>NSMicrophoneUsageDescription</key><string>Mine.</string></dict>'
    )
  )
  await prebuild({ microphonePermission: 'To hear you.' })
  expect(read('ios/App/Info.plist')).toContain('<string>Mine.</string>')
})
