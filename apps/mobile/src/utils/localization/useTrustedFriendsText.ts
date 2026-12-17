import {useAtomValue} from 'jotai'
import {trustedFriendsEnabledAtom} from '../../state/deviceConfig'
import {useTranslation} from './I18nProvider'

export function useTrustedFriendsText(count: number): string | undefined {
  const enabled = useAtomValue(trustedFriendsEnabledAtom)
  const {t} = useTranslation()

  return enabled && count > 0
    ? t('marketplace.trustedFriendsCount', {count})
    : undefined
}
