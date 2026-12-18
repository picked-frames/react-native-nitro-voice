// Opens the test bundle in an Expo dev client on Android.
//
// expo-dev-client starts on its launcher screen, or on whatever it loaded last.
// iOS takes --initialUrl (see rn-harness.config.mjs), but Android can only be
// told through a deep link. One is enough: every later start, including the
// harness's own restarts, reloads the same address.
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { definePlugin } from '@react-native-harness/plugins'

const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT
/** -e: the emulator, even if a phone is plugged in too. */
const adb = (...args) =>
  execFileSync(sdk ? path.join(sdk, 'platform-tools', 'adb') : 'adb', ['-e', ...args], {
    encoding: 'utf8',
    stdio: 'pipe',
  })

/** The AVD name of the emulator that is running, if there is one. */
export function runningEmulator() {
  try {
    return adb('emu', 'avd', 'name').split(/\r?\n/)[0]
  } catch {
    return undefined
  }
}

/** Where the launcher records what it has loaded, and when. */
const RECENT = 'shared_prefs/expo.modules.devlauncher.recentyopenedapps.xml'

export function androidDevLauncherPlugin({ appId, scheme, metroPort }) {
  const url = encodeURIComponent(`http://localhost:${metroPort}`)
  // disableAutoLaunch: no developer menu over the app, not even the first time.
  const link = `${scheme}://expo-development-client/?url=${url}&disableAutoLaunch=1`
  const recent = () => adb('shell', `run-as ${appId} cat ${RECENT} 2>/dev/null || true`)

  return definePlugin({
    name: 'android-dev-launcher',
    hooks: {
      harness: {
        // Metro is up and the app is installed, but not started yet.
        beforeRun: async (ctx) => {
          if (ctx.platform.platformId !== 'android') return
          const before = recent()
          adb('shell', `am start -a android.intent.action.VIEW -d '${link}' ${appId}`)
          const deadline = Date.now() + 120_000
          while (recent() === before) {
            if (Date.now() > deadline) throw new Error('The dev client did not load the test bundle')
            await new Promise((resolve) => setTimeout(resolve, 500))
          }
        },
      },
    },
  })
}
