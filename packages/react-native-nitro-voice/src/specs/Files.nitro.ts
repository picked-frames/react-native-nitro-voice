import type { HybridObject } from 'react-native-nitro-modules'

/**
 * Internal. Directory listing, so model-file resolution can live in
 * TypeScript instead of being duplicated across Swift and Kotlin.
 *
 * Not exported from the package — it exists so the library doesn't need a
 * peer dependency on a filesystem module just to find a model file.
 */
export interface Files extends HybridObject<{
  ios: 'swift'
  android: 'kotlin'
}> {
  /**
   * Names (not paths) of the regular files directly inside `dir`.
   * Returns an empty array if `dir` doesn't exist or isn't readable.
   */
  list(dir: string): string[]

  /** True if `dir` exists and is a directory. */
  isDirectory(path: string): boolean
}
