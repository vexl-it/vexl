import {type OfferId} from '@vexl-next/domain/src/general/offers'
import {Array, Effect} from 'effect'
import {atom, type Atom, type PrimitiveAtom, type WritableAtom} from 'jotai'
import {singleOfferAtom} from '../../../state/marketplace/atoms/offersState'
import {lastUsedOfferSpokenLanguagesAtom} from '../../../utils/preferences'
import {type EditableOfferField} from '../offerSetupSteps'
import {changedOfferFields} from './offerFormFieldGroups'
import {
  createInitialOfferFormState,
  offerFormStateFromOffer,
  type OfferFormState,
} from './offerFormState'

export interface OfferFormLifecycleAtoms {
  readonly setOfferFormActionAtom: WritableAtom<
    null,
    [OfferId | undefined],
    void
  >
  readonly resetOfferFormActionAtom: WritableAtom<null, [], void>
  readonly initializeValuesForOfferFormActionAtom: WritableAtom<
    null,
    [],
    Effect.Effect<void>
  >
  readonly discardChangesActionAtom: WritableAtom<null, [], void>
  readonly changedFieldsAtom: Atom<readonly EditableOfferField[]>
  readonly hasUnsavedChangesAtom: Atom<boolean>
}

export function createOfferFormLifecycleAtoms({
  workingFormAtom,
  committedFormAtom,
  editedOfferIdAtom,
  offerActiveAtom,
  initializeSatsValueFromBtcPriceActionAtom,
  initializeAmountTopLimitFromBtcPriceActionAtom,
}: {
  workingFormAtom: PrimitiveAtom<OfferFormState>
  committedFormAtom: PrimitiveAtom<OfferFormState>
  editedOfferIdAtom: PrimitiveAtom<OfferId | undefined>
  offerActiveAtom: PrimitiveAtom<boolean>
  initializeSatsValueFromBtcPriceActionAtom: WritableAtom<
    null,
    [],
    Effect.Effect<void>
  >
  initializeAmountTopLimitFromBtcPriceActionAtom: WritableAtom<
    null,
    [],
    Effect.Effect<void>
  >
}): OfferFormLifecycleAtoms {
  const setOfferFormActionAtom = atom(
    null,
    (get, set, offerId: OfferId | undefined) => {
      const offer = get(singleOfferAtom(offerId))
      if (!offer) return

      const initialFormState = offerFormStateFromOffer(offer)
      set(editedOfferIdAtom, offer.offerInfo.offerId)
      set(workingFormAtom, initialFormState)
      set(committedFormAtom, initialFormState)
      set(offerActiveAtom, offer.offerInfo.publicPart.active)
      void Effect.runPromise(set(initializeSatsValueFromBtcPriceActionAtom))
    }
  )

  const resetOfferFormActionAtom = atom(null, (get, set) => {
    const state: OfferFormState = {
      ...createInitialOfferFormState(),
      spokenLanguages: [...get(lastUsedOfferSpokenLanguagesAtom)],
    }
    set(editedOfferIdAtom, undefined)
    set(workingFormAtom, state)
    set(committedFormAtom, state)
    set(offerActiveAtom, true)
  })

  const initLanguagesFromPreferencesActionAtom = atom(null, (get, set) => {
    const savedLanguages = [...get(lastUsedOfferSpokenLanguagesAtom)]
    set(workingFormAtom, (state) => ({
      ...state,
      spokenLanguages: savedLanguages,
    }))
    set(committedFormAtom, (state) => ({
      ...state,
      spokenLanguages: savedLanguages,
    }))
  })

  const initializeValuesForOfferFormActionAtom = atom(
    null,
    (get, set): Effect.Effect<void> => {
      set(initLanguagesFromPreferencesActionAtom)
      return set(initializeAmountTopLimitFromBtcPriceActionAtom)
    }
  )

  const discardChangesActionAtom = atom(null, (get, set) => {
    set(setOfferFormActionAtom, get(editedOfferIdAtom))
  })

  const changedFieldsAtom = atom((get) => {
    const original = get(singleOfferAtom(get(editedOfferIdAtom)))
    return original
      ? changedOfferFields(
          get(committedFormAtom),
          offerFormStateFromOffer(original)
        )
      : []
  })
  const hasUnsavedChangesAtom = atom((get) =>
    Array.isNonEmptyArray(get(changedFieldsAtom))
  )

  return {
    setOfferFormActionAtom,
    resetOfferFormActionAtom,
    initializeValuesForOfferFormActionAtom,
    discardChangesActionAtom,
    changedFieldsAtom,
    hasUnsavedChangesAtom,
  }
}
