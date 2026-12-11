import { PermissionsAndroid, Platform } from 'react-native'

/**
 * Android needs RECORD_AUDIO granted at runtime before capture starts; the
 * manifest entry alone isn't enough. iOS prompts on first capture by itself.
 */
export async function ensureMicPermission(): Promise<void> {
  if (Platform.OS !== 'android') return
  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
  )
  if (result !== PermissionsAndroid.RESULTS.GRANTED) {
    throw new Error('Microphone permission was not granted.')
  }
}
