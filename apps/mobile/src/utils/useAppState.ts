import {useEffect, useState} from 'react'
import {AppState} from 'react-native'

export function useAppState(
  callback: ((state: string) => () => void) | ((state: string) => void)
): void {
  const [appState, setAppState] = useState<string | null | undefined>(
    AppState.currentState
  )

  useEffect(() => {
    const subscription = AppState.addEventListener('change', setAppState)
    return () => {
      subscription.remove()
    }
  }, [])

  useEffect(() => {
    if (!appState) return
    const cleanup = callback(appState)
    if (cleanup) return cleanup
  }, [appState, callback])
}
