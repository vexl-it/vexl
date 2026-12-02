import {Effect} from 'effect'
import {useStore} from 'jotai'
import {type Store} from 'jotai/vanilla/store'
import {useEffect} from 'react'
import {analyticsConsentAtom} from '../utils/analytics/atoms'
import {refreshUserOnContactService} from './refreshUserOnContactServiceInAppBackgroundTask'
import {userLoggedInAtom} from './session'

/** Consent given before login is reported by the refresh that runs right after login. */
export const refreshUserOnAnalyticsConsentChange = (
  store: Store
): (() => void) =>
  store.sub(analyticsConsentAtom, () => {
    if (store.get(userLoggedInAtom))
      Effect.runFork(Effect.ignore(refreshUserOnContactService(store)))
  })

export function useRefreshUserOnAnalyticsConsentChange(): void {
  const store = useStore()
  useEffect(() => refreshUserOnAnalyticsConsentChange(store), [store])
}
