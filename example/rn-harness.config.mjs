// On-device tests: the app is opened on a simulator or emulator and
// __tests__/*.harness.ts run inside it, against the real native modules.
import { execFileSync } from 'node:child_process'
import { androidEmulator, androidPlatform } from '@react-native-harness/platform-android'
import { applePlatform, appleSimulator } from '@react-native-harness/platform-apple'
import { androidDevLauncherPlugin, runningEmulator } from './harness/dev-launcher.mjs'
import { testModelsPlugin } from './harness/test-models.mjs'

const APP_ID = 'com.pickedframes.nitrovoiceexample'
// Not Metro's 8081, so the tests can run while a dev server is up.
const METRO_PORT = 8791

// In a monorepo, Expo's Metro config serves from the repo root, but the harness
// asks for ./index.js relative to this directory.
process.env.EXPO_NO_METRO_WORKSPACE_ROOT = '1'

// CI has the harness create an emulator from a description. That is not for
// local use: the harness deletes an emulator of the same name that doesn't
// match. Without a description it only uses one that is already running.
const emulator = process.env.CI
  ? androidEmulator('nitro_voice_ci', {
      apiLevel: 35,
      profile: 'pixel_7',
      diskSize: '4G',
      heapSize: '512M',
    })
  : androidEmulator(runningEmulator() ?? 'no-emulator-is-running')

/** The iPhone simulator that is running, or else one on the newest iOS installed. */
function iphone() {
  try {
    const list = execFileSync('xcrun', ['simctl', 'list', 'devices', 'available', '--json'], { encoding: 'utf8' })
    const phones = Object.entries(JSON.parse(list).devices).flatMap(([runtime, devices]) => {
      const version = /iOS-([\d-]+)$/.exec(runtime)?.[1]?.replaceAll('-', '.')
      return version ? devices.filter((d) => d.name.startsWith('iPhone')).map((d) => ({ ...d, version })) : []
    })
    const newest = phones.sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true }))
    const phone = newest.find((d) => d.state === 'Booted') ?? newest[0]
    if (phone) return appleSimulator(phone.name, phone.version)
  } catch {
    // No Xcode: this is an Android run on Linux.
  }
  return appleSimulator('no-iphone-simulator-found', '0')
}

export default {
  entryPoint: './index.js',
  appRegistryComponentName: 'main',
  metroPort: METRO_PORT,
  runners: [
    applePlatform({
      name: 'ios',
      device: iphone(),
      bundleId: APP_ID,
      // expo-dev-client opens its launcher screen unless it is told what to load.
      appLaunchOptions: { arguments: ['--initialUrl', `http://localhost:${METRO_PORT}`] },
    }),
    androidPlatform({
      name: 'android',
      device: emulator,
      bundleId: APP_ID,
    }),
  ],
  plugins: [
    testModelsPlugin(),
    androidDevLauncherPlugin({ appId: APP_ID, scheme: 'nitrovoiceexample', metroPort: METRO_PORT }),
  ],
  // Loading a model and transcribing 25 s of speech, on a slow CI machine.
  testTimeout: 180_000,
  bridgeTimeout: 180_000,
  bundleStartTimeout: 180_000,
  platformReadyTimeout: 600_000,
}
