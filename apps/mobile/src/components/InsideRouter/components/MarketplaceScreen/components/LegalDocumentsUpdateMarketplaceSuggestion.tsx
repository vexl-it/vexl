import {useNavigation} from '@react-navigation/native'
import {Stack} from '@vexl-next/ui'
import {Option} from 'effect'
import {useAtomValue, useSetAtom} from 'jotai'
import React from 'react'
import {
  legalDocumentsUpdateTitleKey,
  legalDocumentsUpdateToShowAtom,
} from '../../../../../state/legalDocumentsUpdate'
import {dismissLegalDocumentsUpdateInMarketplaceSuggestionActionAtom} from '../../../../../state/marketplace/atoms/offerSuggestionVisible'
import {useTranslation} from '../../../../../utils/localization/I18nProvider'
import TextWithMarkdownLinks from '../../../../TextWithMarkdownLinks'
import DismissableMarketplaceBanner from './DismissableMarketplaceBanner'

function LegalDocumentsUpdateMarketplaceSuggestion(): React.ReactElement | null {
  const {t} = useTranslation()
  const navigation = useNavigation()
  const update = useAtomValue(legalDocumentsUpdateToShowAtom)
  const dismiss = useSetAtom(
    dismissLegalDocumentsUpdateInMarketplaceSuggestionActionAtom
  )

  if (Option.isNone(update)) return null

  return (
    <Stack paddingTop="$5" paddingHorizontal="$5">
      <DismissableMarketplaceBanner
        color="pink"
        title={t(legalDocumentsUpdateTitleKey(update.value))}
        description={
          <TextWithMarkdownLinks
            text={Option.getOrElse(update.value.changesSummary, () =>
              t('marketplace.legalDocumentsUpdateSuggestion.description')
            )}
            variant="description"
          />
        }
        primaryButton={{
          label: t('marketplace.legalDocumentsUpdateSuggestion.button'),
          onPress: () => {
            dismiss()
            navigation.navigate('TermsAndConditions', {
              activeTab: update.value.documents[0],
            })
          },
        }}
        secondaryButton={{
          label: t('marketplace.legalDocumentsUpdateSuggestion.dismiss'),
          onPress: dismiss,
        }}
      />
    </Stack>
  )
}

export default LegalDocumentsUpdateMarketplaceSuggestion
