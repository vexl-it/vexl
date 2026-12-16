import {Array, Option, Schema, pipe} from 'effect/index'
import {atom} from 'jotai'
import {focusAtom} from 'jotai-optics'
import {Platform} from 'react-native'
import {atomWithParsedMmkvStorage} from '../../../utils/atomUtils/atomWithParsedMmkvStorage'
import {
  showCreateOfferInMarketplaceSuggestionAtom,
  showEnableBackgroundRefreshInMarketplaceSuggestionAtom,
  showEnableNotificationsInMarketplaceSuggestionAtom,
  showImportContactsInMarketplaceSuggestionAtom,
} from '../../../utils/preferences'
import {reachNumberAtom} from '../../connections/atom/connectionStateAtom'
import {newPhoneContactsToReviewRawNumbersAtom} from '../../contacts/atom/contactsWithoutOwnNumbersAtom'
import {
  acknowledgeLegalDocumentsUpdateActionAtom,
  legalDocumentsUpdateToShowAtom,
} from '../../legalDocumentsUpdate'
import {notificationsEnabledAtom} from '../../notifications/areNotificationsEnabledAtom'
import {REACH_NUMBER_THRESHOLD} from '../domain'
import {filteredOffersIncludingLocationFilterAtomsAtom} from './filteredOffers'
import {
  areThereAnyMyOffersAtom,
  myProductOffersMissingCategoryAtom,
} from './myOffers'

export const addMoreContactsSuggestionVisibleAtom = atom<boolean>(true)
export const resetFilterSuggestionVisibleAtom = atom<boolean>(true)
export const joinVexlClubsSuggestionVisibleAtom = atom<boolean>(true)

export const createOfferSuggestionVisibleStorageAtom =
  atomWithParsedMmkvStorage(
    'createOfferSuggestionVisible',
    {
      visible: true,
    },
    Schema.Struct({
      visible: Schema.Boolean,
    })
  )

export const createOfferSuggestionVisibleAtom = focusAtom(
  createOfferSuggestionVisibleStorageAtom,
  (o) => o.prop('visible')
)

export const importNewContactsSuggestionDismissedStorageAtom =
  atomWithParsedMmkvStorage(
    'importNewContactsSuggestionDismissed',
    {
      dismissedRawNumbers: [],
    },
    Schema.Struct({
      dismissedRawNumbers: Schema.Array(Schema.String).pipe(Schema.mutable),
    })
  )

export const shouldShowCreateOfferInMarketplaceSuggestionAtom = atom((get) => {
  return (
    Array.isNonEmptyArray(
      get(filteredOffersIncludingLocationFilterAtomsAtom)
    ) &&
    !get(areThereAnyMyOffersAtom) &&
    get(showCreateOfferInMarketplaceSuggestionAtom)
  )
})

export const shouldShowImportContactsInMarketplaceSuggestionAtom = atom(
  (get) => {
    return (
      Array.isNonEmptyArray(
        get(filteredOffersIncludingLocationFilterAtomsAtom)
      ) &&
      get(reachNumberAtom) < REACH_NUMBER_THRESHOLD &&
      get(showImportContactsInMarketplaceSuggestionAtom)
    )
  }
)

export const shouldShowImportNewContactsInMarketplaceSuggestionAtom = atom(
  (get) => {
    const newPhoneContactsRawNumbers = get(
      newPhoneContactsToReviewRawNumbersAtom
    )
    const dismissedRawNumbers = get(
      importNewContactsSuggestionDismissedStorageAtom
    ).dismissedRawNumbers

    const hasUndismissedNewPhoneContacts = pipe(
      newPhoneContactsRawNumbers,
      Array.findFirst(
        (rawNumber) => !pipe(dismissedRawNumbers, Array.contains(rawNumber))
      ),
      Option.isSome
    )

    return (
      Array.isNonEmptyArray(
        get(filteredOffersIncludingLocationFilterAtomsAtom)
      ) && hasUndismissedNewPhoneContacts
    )
  }
)

export const shouldShowEnableNotificationsInMarketplaceSuggestionAtom = atom(
  (get) => {
    const notificationsEnabled = get(notificationsEnabledAtom)

    return (
      Array.isNonEmptyArray(
        get(filteredOffersIncludingLocationFilterAtomsAtom)
      ) &&
      Option.isSome(notificationsEnabled) &&
      !notificationsEnabled.value.notifications &&
      get(showEnableNotificationsInMarketplaceSuggestionAtom)
    )
  }
)

export const shouldShowEnableBackgroundRefreshInMarketplaceSuggestionAtom =
  atom((get) => {
    const notificationsEnabled = get(notificationsEnabledAtom)

    return (
      Platform.OS === 'ios' &&
      Array.isNonEmptyArray(
        get(filteredOffersIncludingLocationFilterAtomsAtom)
      ) &&
      Option.isSome(notificationsEnabled) &&
      notificationsEnabled.value.notifications &&
      !notificationsEnabled.value.backgroundTasks &&
      get(showEnableBackgroundRefreshInMarketplaceSuggestionAtom)
    )
  })

// Prevents another marketplace suggestion banner from appearing immediately
// after the user dismisses one. Reset after offers refresh.
export const anyMarketplaceSuggestionDismissedInThisSessionAtom =
  atom<boolean>(false)
const missingProductCategoriesSuggestionDismissedThisSessionAtom =
  atom<boolean>(false)

// Shown above all other suggestions, which wait until it is acknowledged.
export const shouldShowLegalDocumentsUpdateSuggestionAtom = atom((get) =>
  Option.isSome(get(legalDocumentsUpdateToShowAtom))
)

export const shouldShowMissingProductCategoriesInMyOffersSuggestionAtom = atom(
  (get) =>
    !get(shouldShowLegalDocumentsUpdateSuggestionAtom) &&
    Array.isNonEmptyArray(get(myProductOffersMissingCategoryAtom)) &&
    !get(missingProductCategoriesSuggestionDismissedThisSessionAtom)
)

export const marketplaceFirstOfferBannerAtom = atom<
  | 'missingProductCategories'
  | 'importNewContacts'
  | 'importContacts'
  | 'enableNotifications'
  | 'enableBackgroundRefresh'
  | 'createOffer'
  | null
>((get) => {
  if (
    get(anyMarketplaceSuggestionDismissedInThisSessionAtom) ||
    get(shouldShowLegalDocumentsUpdateSuggestionAtom)
  ) {
    return null
  }

  if (get(shouldShowMissingProductCategoriesInMyOffersSuggestionAtom)) {
    return 'missingProductCategories'
  }

  if (get(shouldShowImportNewContactsInMarketplaceSuggestionAtom)) {
    return 'importNewContacts'
  }

  if (get(shouldShowImportContactsInMarketplaceSuggestionAtom)) {
    return 'importContacts'
  }

  if (get(shouldShowEnableNotificationsInMarketplaceSuggestionAtom)) {
    return 'enableNotifications'
  }

  if (get(shouldShowEnableBackgroundRefreshInMarketplaceSuggestionAtom)) {
    return 'enableBackgroundRefresh'
  }

  if (get(shouldShowCreateOfferInMarketplaceSuggestionAtom)) {
    return 'createOffer'
  }

  return null
})

export const dismissCreateOfferInMarketplaceSuggestionActionAtom = atom(
  null,
  (get, set) => {
    set(showCreateOfferInMarketplaceSuggestionAtom, false)
    set(anyMarketplaceSuggestionDismissedInThisSessionAtom, true)
  }
)

export const dismissImportContactsInMarketplaceSuggestionActionAtom = atom(
  null,
  (get, set) => {
    set(showImportContactsInMarketplaceSuggestionAtom, false)
    set(anyMarketplaceSuggestionDismissedInThisSessionAtom, true)
  }
)

export const dismissImportNewContactsInMarketplaceSuggestionActionAtom = atom(
  null,
  (get, set) => {
    const newPhoneContactsRawNumbers = get(
      newPhoneContactsToReviewRawNumbersAtom
    )

    set(importNewContactsSuggestionDismissedStorageAtom, (old) => ({
      dismissedRawNumbers: pipe(
        [...old.dismissedRawNumbers, ...newPhoneContactsRawNumbers],
        Array.dedupe
      ),
    }))
    set(anyMarketplaceSuggestionDismissedInThisSessionAtom, true)
  }
)

export const dismissEnableNotificationsInMarketplaceSuggestionActionAtom = atom(
  null,
  (get, set) => {
    set(showEnableNotificationsInMarketplaceSuggestionAtom, false)
    set(anyMarketplaceSuggestionDismissedInThisSessionAtom, true)
  }
)

export const dismissEnableBackgroundRefreshInMarketplaceSuggestionActionAtom =
  atom(null, (get, set) => {
    set(showEnableBackgroundRefreshInMarketplaceSuggestionAtom, false)
    set(anyMarketplaceSuggestionDismissedInThisSessionAtom, true)
  })

export const dismissMissingProductCategoriesInMarketplaceSuggestionActionAtom =
  atom(null, (get, set) => {
    set(missingProductCategoriesSuggestionDismissedThisSessionAtom, true)
    set(anyMarketplaceSuggestionDismissedInThisSessionAtom, true)
  })

export const dismissLegalDocumentsUpdateInMarketplaceSuggestionActionAtom =
  atom(null, (get, set) => {
    set(acknowledgeLegalDocumentsUpdateActionAtom)
    set(anyMarketplaceSuggestionDismissedInThisSessionAtom, true)
  })
