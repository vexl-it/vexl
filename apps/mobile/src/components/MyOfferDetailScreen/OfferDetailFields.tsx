import {type OfferId} from '@vexl-next/domain/src/general/offers'
import {EditRow} from '@vexl-next/ui'
import {
  BoxProduct,
  ChatBubbles,
  ConferenceClub,
  ListWriteDocument,
  MoneyBankNotes,
  OfferHandCash,
  PeopleUsers,
  PinGeolocation,
} from '@vexl-next/ui/src/icons'
import {useMolecule} from 'bunshi/dist/react'
import {Array, Number, pipe} from 'effect'
import {useAtomValue} from 'jotai'
import React, {useMemo} from 'react'
import {
  clubsWithMembersAtom,
  useGetAllClubsNamesForIds,
} from '../../state/clubs/atom/clubsWithMembersAtom'
import {getClubReach} from '../../state/clubs/utils'
import {isOfferMissingProductCategoryAtom} from '../../state/marketplace/atoms/offersState'
import {useTranslation} from '../../utils/localization/I18nProvider'
import {formatInteger} from '../../utils/localization/formatting'
import {formattingLocaleAtom} from '../../utils/localization/formattingLocaleAtom'
import {getOfferExpirationLabel} from '../../utils/offerAmountDetails'
import {offerFormMolecule} from '../CRUDOfferFlow/atoms/offerFormStateAtoms'
import AmountStep from '../CRUDOfferFlow/components/AmountStep'
import DescribeStep from '../CRUDOfferFlow/components/DescribeStep'
import LanguageStep from '../CRUDOfferFlow/components/LanguageStep'
import LocationStep from '../CRUDOfferFlow/components/LocationStep'
import NetworkStep from '../CRUDOfferFlow/components/NetworkStep'
import PriceUpToStep from '../CRUDOfferFlow/components/PriceUpToStep'
import ProductCategoryStep from '../CRUDOfferFlow/components/ProductCategoryStep'
import {type EditableOfferField} from '../CRUDOfferFlow/offerSetupSteps'
import {useFriendLevelLabels} from '../CRUDOfferFlow/useFriendLevelLabels'

export function OfferDetailFields({
  offerId,
  navigateToEdit,
}: {
  readonly offerId: OfferId
  readonly navigateToEdit: (field: EditableOfferField) => void
}): React.JSX.Element {
  const {t} = useTranslation()
  const locale = useAtomValue(formattingLocaleAtom)
  const {
    listingTypeAtom,
    expirationDateAtom,
    selectedClubsUuidsAtom,
    changedFieldsAtom,
  } = useMolecule(offerFormMolecule)
  const listingType = useAtomValue(listingTypeAtom)
  const changedFields = useAtomValue(changedFieldsAtom)
  const expirationDate = useAtomValue(expirationDateAtom)
  const selectedClubsUuids = useAtomValue(selectedClubsUuidsAtom)
  const selectedClubNames = useGetAllClubsNamesForIds(selectedClubsUuids)
  const allClubsWithMembers = useAtomValue(clubsWithMembersAtom)
  const isMissingProductCategory = useAtomValue(
    useMemo(() => isOfferMissingProductCategoryAtom(offerId), [offerId])
  )

  const friendLevelLabels = useFriendLevelLabels()
  const expirationLabel = getOfferExpirationLabel({
    expirationDate,
    locale,
    t,
  })

  const hasSelectedClubs = Array.isNonEmptyArray(selectedClubNames)
  const clubsReach = pipe(
    allClubsWithMembers,
    Array.filter((c) => selectedClubsUuids.includes(c.club.uuid)),
    Array.map(getClubReach),
    Number.sumAll
  )

  function editedLabel(field: EditableOfferField): string | undefined {
    return changedFields.includes(field) ? t('editOffer.edited') : undefined
  }

  function stepProps(
    field: EditableOfferField
  ): Pick<
    React.ComponentProps<typeof AmountStep>,
    'active' | 'editedLabel' | 'onEdit' | 'onComplete'
  > {
    return {
      active: false,
      editedLabel: editedLabel(field),
      onEdit: () => {
        navigateToEdit(field)
      },
      onComplete: () => {},
    }
  }

  return (
    <>
      {listingType === 'PRODUCT' ? (
        <ProductCategoryStep
          {...stepProps('productCategory')}
          icon={BoxProduct}
          missing={isMissingProductCategory}
          missingHeadline={t('editOffer.categoryRequired')}
          overline={t('editOffer.detail.productCategory')}
        />
      ) : null}
      {listingType === 'BITCOIN' ? (
        <AmountStep
          {...stepProps('amount')}
          icon={MoneyBankNotes}
          overline={t('editOffer.detail.amount')}
        />
      ) : (
        <PriceUpToStep
          {...stepProps('amount')}
          icon={MoneyBankNotes}
          overline={t('editOffer.detail.amount')}
        />
      )}
      <LocationStep
        {...stepProps('location')}
        icon={PinGeolocation}
        overline={t('editOffer.detail.location')}
      />
      <NetworkStep
        {...stepProps('network')}
        icon={OfferHandCash}
        overline={t('editOffer.detail.paymentDetails')}
      />
      <DescribeStep
        {...stepProps('describe')}
        icon={ListWriteDocument}
        overline={t('editOffer.detail.offerDescription')}
      />
      <LanguageStep
        {...stepProps('language')}
        icon={ChatBubbles}
        overline={t('editOffer.detail.offerLanguage')}
      />
      <EditRow
        state="completed"
        icon={PeopleUsers}
        overline={t('editOffer.detail.whoCanSeeYourOffer')}
        headline={friendLevelLabels.headline}
        subheadline={[friendLevelLabels.reachLabel, expirationLabel]}
        editedLabel={editedLabel('friendLevel')}
        onPress={() => {
          navigateToEdit('friendLevel')
        }}
      />
      {Array.isNonEmptyReadonlyArray(allClubsWithMembers) ||
      changedFields.includes('clubs') ? (
        <EditRow
          state="completed"
          icon={ConferenceClub}
          overline={t('editOffer.detail.publishToVexlClub')}
          headline={
            hasSelectedClubs
              ? selectedClubNames.join(', ')
              : t('editOffer.noClubsSelected')
          }
          subheadline={
            hasSelectedClubs
              ? t('offerForm.friendLevel.reachPeopleFormatted', {
                  localizedString: formatInteger(clubsReach, locale),
                })
              : undefined
          }
          editedLabel={editedLabel('clubs')}
          onPress={() => {
            navigateToEdit('clubs')
          }}
        />
      ) : null}
    </>
  )
}
