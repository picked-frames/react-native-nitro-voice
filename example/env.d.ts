/**
 * Expo inlines `EXPO_PUBLIC_*` variables at build time.
 *
 * Declared here rather than installing @types/node, which would pull Node's
 * globals into a React Native app and start an argument over what `setTimeout`
 * returns.
 */
declare const process: {
  env: {
    EXPO_PUBLIC_R2_BASE_URL?: string
    NODE_ENV?: 'development' | 'production' | 'test'
    [key: string]: string | undefined
  }
}
