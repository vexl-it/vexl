import {type LegalDocumentsUpdateNoticeButton} from '@vexl-next/rest-api/src/services/content/contracts'
import {Stack, type BannerButton} from '@vexl-next/ui'
import {Effect, Option} from 'effect'
import {useAtomValue, useSetAtom} from 'jotai'
import React from 'react'
import {legalDocumentsUpdateToShowAtom} from '../../../../../state/legalDocumentsUpdate'
import {dismissLegalDocumentsUpdateInMarketplaceSuggestionActionAtom} from '../../../../../state/marketplace/atoms/offerSuggestionVisible'
import {handleDeepLinkActionAtom} from '../../../../../utils/deepLinks'
import {isVexlAppLink} from '../../../../../utils/deepLinks/parseDeepLink'
import openUrl from '../../../../../utils/openUrl'
import TextWithMarkdownLinks from '../../../../TextWithMarkdownLinks'
import DismissableMarketplaceBanner from './DismissableMarketplaceBanner'

function LegalDocumentsUpdateMarketplaceSuggestion(): React.ReactElement | null {
  const update = useAtomValue(legalDocumentsUpdateToShowAtom)
  const dismiss = useSetAtom(
    dismissLegalDocumentsUpdateInMarketplaceSuggestionActionAtom
  )
  const handleDeepLink = useSetAtom(handleDeepLinkActionAtom)

  if (Option.isNone(update)) return null

  const toBannerButton = (
    button: Option.Option<LegalDocumentsUpdateNoticeButton>
  ): BannerButton | undefined =>
    Option.getOrUndefined(
      Option.map(button, ({text, link}) => ({
        label: text,
        onPress: () => {
          dismiss()
          Option.map(link, (url) => {
            if (isVexlAppLink(url)) Effect.runFork(handleDeepLink(url))
            else openUrl(url)()
          })
        },
      }))
    )

  return (
    <Stack paddingTop="$5" paddingHorizontal="$5">
      <DismissableMarketplaceBanner
        color="pink"
        title={update.value.title}
        description={
          <TextWithMarkdownLinks
            text={update.value.description}
            variant="description"
          />
        }
        primaryButton={toBannerButton(update.value.leftButton)}
        secondaryButton={toBannerButton(update.value.rightButton)}
      />
    </Stack>
  )
}

export default LegalDocumentsUpdateMarketplaceSuggestion
