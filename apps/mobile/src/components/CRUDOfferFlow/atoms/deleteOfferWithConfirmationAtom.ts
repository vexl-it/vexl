import {type OfferId} from '@vexl-next/domain/src/general/offers'
import {Effect} from 'effect'
import {atom, type Atom, type WritableAtom} from 'jotai'
import {deleteOffersActionAtom} from '../../../state/marketplace/atoms/deleteOffersActionAtom'
import {singleOfferAtom} from '../../../state/marketplace/atoms/offersState'
import {translationAtom} from '../../../utils/localization/I18nProvider'
import {toCommonErrorMessage} from '../../../utils/useCommonErrorMessages'
import {showErrorAlert} from '../../ErrorAlert'
import {globalChoiceDialogAtom, globalDialogAtom} from '../../GlobalDialog'
import {loadingOverlayDisplayedAtom} from '../../LoadingOverlayProvider'

type OfferActionResult = 'paused' | 'deleted' | undefined

export function createDeleteOfferWithConfirmationAtom({
  editedOfferIdAtom,
  offerActiveAtom,
  hasUnsavedChangesAtom,
  toggleOfferActiveAtom,
}: {
  editedOfferIdAtom: Atom<OfferId | undefined>
  offerActiveAtom: Atom<boolean>
  hasUnsavedChangesAtom: Atom<boolean>
  toggleOfferActiveAtom: WritableAtom<null, [], Effect.Effect<boolean>>
}): WritableAtom<null, [], Effect.Effect<OfferActionResult>> {
  return atom(null, (get, set) =>
    Effect.gen(function* () {
      const {t} = get(translationAtom)
      const offerId = get(editedOfferIdAtom)
      const offer = get(singleOfferAtom(offerId))
      if (!offer?.ownershipInfo) return

      if (get(offerActiveAtom) && !get(hasUnsavedChangesAtom)) {
        const choice = yield* set(globalChoiceDialogAtom, {
          title: t('editOffer.suggestPauseTitle'),
          subtitle: t('editOffer.suggestPauseDescription'),
          positiveButtonText: t('editOffer.pauseOffer'),
          negativeButtonText: t('editOffer.deleteAnyway'),
          negativeButtonVariant: 'destructive',
          dismissLabel: t('common.close'),
        })
        if (get(editedOfferIdAtom) !== offerId) return
        if (choice === 'positive') {
          if (!get(offerActiveAtom)) return
          return (yield* set(toggleOfferActiveAtom)) ? 'paused' : undefined
        }
        if (choice !== 'negative') return
      } else {
        const confirmed = yield* set(globalDialogAtom, {
          title: t('editOffer.deleteOffer'),
          subtitle: t('editOffer.deleteOfferDescriptionShort'),
          positiveButtonText: t('common.yesDelete'),
          positiveButtonVariant: 'destructive',
          negativeButtonText: t('common.cancel'),
        })
        if (!confirmed) return
      }

      set(loadingOverlayDisplayedAtom, true)
      return yield* set(deleteOffersActionAtom, {
        adminIds: [offer.ownershipInfo.adminId],
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            set(loadingOverlayDisplayedAtom, false)
          })
        ),
        Effect.match({
          onSuccess: (): OfferActionResult => 'deleted',
          onFailure: (error) => {
            showErrorAlert({
              title:
                toCommonErrorMessage(error, t) ??
                t('editOffer.errorDeletingOffer'),
              error,
            })
            return undefined
          },
        })
      )
    })
  )
}
