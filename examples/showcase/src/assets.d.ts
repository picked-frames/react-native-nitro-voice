/** Text files bundled with the app, as Metro hands them over: an asset to load. */
declare module '*.txt' {
  const asset: number
  export default asset
}
