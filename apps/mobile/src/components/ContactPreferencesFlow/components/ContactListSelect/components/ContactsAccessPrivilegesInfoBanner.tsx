import {Banner} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/dist/react'
import {useAtomValue, useSetAtom} from 'jotai'
import {Linking} from 'react-native'
import {useTranslation} from '../../../../../utils/localization/I18nProvider'
import {contactSelectMolecule} from '../atom'

export default function ContactsAccessPrivilegesInfoBanner(): React.ReactElement | null {
  const {t} = useTranslation()
  const {contactsBannerAtom, limitedAccessDismissedAtom} = useMolecule(
    contactSelectMolecule
  )
  const banner = useAtomValue(contactsBannerAtom)
  const setLimitedAccessDismissed = useSetAtom(limitedAccessDismissedAtom)

  if (banner !== 'allowAccess' && banner !== 'limitedAccess') return null

  const limited = banner === 'limitedAccess'
  return (
    <Banner
      color="pink"
      title={t(
        limited
          ? 'contacts.limitedAccessToContacts'
          : 'contactPreferences.emptyContacts.allowAccessTitle'
      )}
      description={t(
        limited
          ? 'contacts.vexlHasLimitedAccessToYourContacts'
          : 'contactPreferences.emptyContacts.allowAccessDescription'
      )}
      primaryButton={{
        label: t(
          limited
            ? 'common.openSettings'
            : 'contactPreferences.emptyContacts.allowAccessInSettings'
        ),
        onPress: () => {
          void Linking.openSettings()
        },
      }}
      secondaryButton={
        limited
          ? {
              label: t('common.close'),
              onPress: () => {
                setLimitedAccessDismissed(true)
              },
            }
          : undefined
      }
    />
  )
}
