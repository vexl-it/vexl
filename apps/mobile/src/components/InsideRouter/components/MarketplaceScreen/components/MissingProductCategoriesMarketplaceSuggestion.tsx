import {useNavigation} from '@react-navigation/native'
import {Array, Option, pipe} from 'effect'
import {useAtomValue, useSetAtom} from 'jotai'
import React from 'react'
import {myProductOffersMissingCategoryAtom} from '../../../../../state/marketplace/atoms/myOffers'
import {dismissMissingProductCategoriesInMarketplaceSuggestionActionAtom} from '../../../../../state/marketplace/atoms/offerSuggestionVisible'
import {useTranslation} from '../../../../../utils/localization/I18nProvider'
import DismissableMarketplaceBanner from './DismissableMarketplaceBanner'

function MissingProductCategoriesMarketplaceSuggestion({
  placement,
}: {
  readonly placement: 'allOffers' | 'myOffers'
}): React.ReactElement | null {
  const {t} = useTranslation()
  const navigation = useNavigation()
  const dismissMissingProductCategoriesSuggestion = useSetAtom(
    dismissMissingProductCategoriesInMarketplaceSuggestionActionAtom
  )
  const missingProductCategoryOffers = useAtomValue(
    myProductOffersMissingCategoryAtom
  )
  const affectedOffersCount = missingProductCategoryOffers.length
  const firstOfferMissingCategory = pipe(
    missingProductCategoryOffers,
    Array.head,
    Option.getOrUndefined
  )

  if (!firstOfferMissingCategory) return null

  return (
    <DismissableMarketplaceBanner
      promptId="missingProductCategories"
      color="pink"
      title={t('marketplace.missingProductCategoriesSuggestion.title')}
      description={t(
        placement === 'allOffers'
          ? 'marketplace.missingProductCategoriesSuggestion.allOffersDescription'
          : 'marketplace.missingProductCategoriesSuggestion.myOffersDescription',
        {count: affectedOffersCount}
      )}
      primaryButton={{
        label:
          placement === 'allOffers'
            ? t(
                'marketplace.missingProductCategoriesSuggestion.allOffersPrimaryButton'
              )
            : t(
                'marketplace.missingProductCategoriesSuggestion.myOffersPrimaryButton',
                {count: affectedOffersCount}
              ),
        onPress: () => {
          dismissMissingProductCategoriesSuggestion()

          if (placement === 'allOffers') {
            navigation.navigate('InsideTabs', {
              screen: 'Marketplace',
              params: {
                initialTab: 'myOffers',
                tabSwitchRequestId: String(Date.now()),
              },
            })
          } else {
            navigation.navigate('MyOfferDetail', {
              offerId: firstOfferMissingCategory.offerInfo.offerId,
            })
          }
        },
      }}
      secondaryButton={{
        label: t('common.close'),
        onPress: dismissMissingProductCategoriesSuggestion,
      }}
    />
  )
}

export default MissingProductCategoriesMarketplaceSuggestion
