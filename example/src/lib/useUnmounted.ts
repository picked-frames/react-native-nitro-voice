import { useEffect, useRef } from 'react'

/**
 * True once the screen has closed. Loading a model takes seconds, so anything
 * async that ends up holding an engine or the microphone has to check this
 * afterwards: setState on a closed screen does nothing, and its cleanup has
 * already run, so nobody would be left to free them.
 */
export function useUnmounted() {
  const unmounted = useRef(false)
  useEffect(() => {
    unmounted.current = false
    return () => {
      unmounted.current = true
    }
  }, [])
  return unmounted
}
