import { Asset } from 'expo-asset'
import type { Accent } from '../settings'
import gb from '../../assets/lexicon-gb-en-extra.txt'
import us from '../../assets/lexicon-us-en-extra.txt'

/**
 * Words Kokoro's own lexicons leave out, such as "minutes" and "that's". Kokoro's
 * front end works them out with suffix rules; sherpa-onnx only looks words up,
 * and skips any it can't find. scripts/kokoro-extra-lexicon.py writes these.
 */
const EXTRA = { gb, us }

/** Where the app's copy of the extra lexicon for an accent is, as a plain path. */
export async function extraLexicon(accent: Accent): Promise<string> {
  const asset = await Asset.fromModule(EXTRA[accent]).downloadAsync()
  if (!asset.localUri) throw new Error(`The ${accent} word list is missing from the app.`)
  return decodeURIComponent(asset.localUri).replace(/^file:\/\//, '')
}
