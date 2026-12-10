import {type E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {UserName} from '@vexl-next/domain/src/general/UserName.brand'
import {unixMillisecondsNow} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {type UriString} from '@vexl-next/domain/src/utility/UriString.brand'
import {Array, Option, pipe, Schema} from 'effect/index'
import {atom} from 'jotai'
import anonymizePhoneNumber from '../../../state/chat/utils/anonymizePhoneNumber'
import {selectImageActionAtom} from '../../../state/selectImageActionAtom'
import {pickedPhoneNumberInAccount} from '../../../state/session/sessionPhoneNumbers'
import {
  invalidUsernameUIFeedbackAtom,
  realUserImageAtom,
  realUserNameAtom,
  userPhoneNumbersAtom,
} from '../../../state/session/userDataAtoms'
import {chatWithMessagesAtom} from '../../../state/tradeChecklist/atoms/fromChatAtoms'
import {
  clearUpdatesToBeSentActionAtom,
  updatesToBeSentAtom,
} from '../../../state/tradeChecklist/atoms/updatesToBeSentAtom'
import {
  defaultPhoneNumberToReveal,
  detailsSharedByThem,
  EXCHANGE_DETAIL_KEYS,
  isAnyDetailSelected,
  NO_DETAILS_SELECTED,
  otherSideSupportsPhotoOnlyExchange,
  pendingRequest,
  pendingRequestFromThem,
  revealFromSelection,
  selectionFromReveal,
  type ExchangeDetailKey,
  type ExchangeDetailsSelection,
} from '../../../state/tradeChecklist/utils/exchangeDetails'
import {submitTradeChecklistUpdatesActionAtom} from './updatesToBeSentAtom'

export const exchangeDetailsSelectionAtom =
  atom<ExchangeDetailsSelection>(NO_DETAILS_SELECTED)
export const exchangeDetailsNicknameAtom = atom<string>('')
export const exchangeDetailsPhotoUriAtom = atom<UriString | undefined>(
  undefined
)
// `undefined` = nothing picked yet (defaults to main); `Option.some(n)` = picked
// number `n`; `Option.none()` = previously drafted number is no longer in account.
const pickedPhoneNumberAtom = atom<Option.Option<E164PhoneNumber> | undefined>(
  undefined
)
// Exact number stored when saving a reveal into `updatesToBeSentAtom`, so
// reopening or restoring the draft still checks membership of that number.
const draftedPhoneNumberAtom = atom<E164PhoneNumber | undefined>(undefined)

// One number for both the nickname's partial number and the full number.
export const exchangeDetailsPhoneNumberAtom = atom(
  (get) => {
    const picked = get(pickedPhoneNumberAtom)
    if (picked !== undefined && Option.isNone(picked)) return undefined
    return Option.getOrUndefined(
      pickedPhoneNumberInAccount(
        get(userPhoneNumbersAtom),
        picked === undefined ? undefined : picked.value
      )
    )
  },
  (_get, set, phoneNumber: E164PhoneNumber) => {
    set(pickedPhoneNumberAtom, Option.some(phoneNumber))
  }
)

const phoneNumberToRevealMissingAtom = atom((get) => {
  const selection = get(exchangeDetailsSelectionAtom)
  return (
    (selection.nickname || selection.phoneNumber) &&
    !get(exchangeDetailsPhoneNumberAtom)
  )
})

export const requestedDetailsAtom = atom((get) =>
  pendingRequestFromThem(get(chatWithMessagesAtom))
)

export const detailsSharedByThemAtom = atom((get) =>
  detailsSharedByThem(get(chatWithMessagesAtom).chat)
)

export const availableDetailKeysAtom = atom((get) => {
  const sharedByThem = get(detailsSharedByThemAtom)
  const requested = get(requestedDetailsAtom)

  return pipe(
    EXCHANGE_DETAIL_KEYS,
    Array.filter((key) => requested[key] || !sharedByThem[key])
  )
})

const pendingSentRequestAtom = atom((get) =>
  pendingRequest({chat: get(chatWithMessagesAtom), direction: 'sent'})
)

export const pendingSentDetailsAtom = atom((get) =>
  selectionFromReveal(get(pendingSentRequestAtom))
)

export type ExchangeDetailsMode = 'respond' | 'pending' | 'complete' | 'request'

export const exchangeDetailsModeAtom = atom((get): ExchangeDetailsMode => {
  if (isAnyDetailSelected(get(requestedDetailsAtom))) return 'respond'
  if (isAnyDetailSelected(get(pendingSentDetailsAtom))) return 'pending'
  if (!Array.isNonEmptyArray(get(availableDetailKeysAtom))) return 'complete'
  return 'request'
})

// Sends the unanswered request again, with the same details.
export const prepareAskAgainActionAtom = atom(null, (get, set) => {
  const {identity, contact} = get(pendingSentRequestAtom)
  const timestamp = unixMillisecondsNow()

  set(updatesToBeSentAtom, (updates) => ({
    ...updates,
    ...(identity ? {identity: {...identity, timestamp}} : {}),
    ...(contact ? {contact: {...contact, timestamp}} : {}),
  }))
})

export const photoRequiresNicknameAtom = atom(
  (get) => !otherSideSupportsPhotoOnlyExchange(get(chatWithMessagesAtom).chat)
)

const setExchangeDetailSelectedActionAtom = atom(
  null,
  (get, set, key: ExchangeDetailKey, selected: boolean) => {
    const next = {...get(exchangeDetailsSelectionAtom), [key]: selected}

    if (get(photoRequiresNicknameAtom)) {
      if (key === 'photo' && next.photo) next.nickname = true
      if (key === 'nickname' && !next.nickname) next.photo = false
    }

    set(exchangeDetailsSelectionAtom, next)
  }
)

const revealPickedPhotoActionAtom = atom(
  null,
  (_get, set, photoUri: UriString) => {
    set(exchangeDetailsPhotoUriAtom, photoUri)
    set(setExchangeDetailSelectedActionAtom, 'photo', true)
  }
)

// A photo can be revealed only once it is set, so ticking it without one
// asks for the photo first and ticks it only when the user picks one.
export const toggleExchangeDetailActionAtom = atom(
  null,
  (get, set, key: ExchangeDetailKey) => {
    const selected = !get(exchangeDetailsSelectionAtom)[key]

    if (key === 'photo' && selected && !get(exchangeDetailsPhotoUriAtom)) {
      set(selectImageActionAtom, revealPickedPhotoActionAtom)
      return
    }

    set(setExchangeDetailSelectedActionAtom, key, selected)
  }
)

export const canSubmitExchangeDetailsAtom = atom((get) => {
  const selection = get(exchangeDetailsSelectionAtom)

  if (!isAnyDetailSelected(selection)) return false
  if (get(phoneNumberToRevealMissingAtom)) return false
  if (selection.nickname && !get(exchangeDetailsNicknameAtom).trim())
    return false
  if (selection.photo && !get(exchangeDetailsPhotoUriAtom)) return false
  return true
})

export const prepareExchangeDetailsDraftActionAtom = atom(null, (get, set) => {
  const updates = get(updatesToBeSentAtom)
  const realUserImage = get(realUserImageAtom)
  const draftedSelection =
    updates.identity || updates.contact
      ? selectionFromReveal(updates)
      : get(requestedDetailsAtom)

  const accountPhoneNumbers = get(userPhoneNumbersAtom)
  const draftedPhoneNumber = get(draftedPhoneNumberAtom)
  const draftPartialPhoneNumber =
    updates.identity?.deanonymizedUser?.partialPhoneNumber ??
    updates.identity?.partialPhoneNumber

  let nextPicked: Option.Option<E164PhoneNumber>
  if (updates.contact?.fullPhoneNumber !== undefined) {
    nextPicked = Option.some(updates.contact.fullPhoneNumber)
  } else if (draftPartialPhoneNumber !== undefined) {
    nextPicked =
      draftedPhoneNumber !== undefined &&
      anonymizePhoneNumber(draftedPhoneNumber) === draftPartialPhoneNumber
        ? Option.some(draftedPhoneNumber)
        : Array.findFirst(
            accountPhoneNumbers,
            (phoneNumber) =>
              anonymizePhoneNumber(phoneNumber) === draftPartialPhoneNumber
          )
  } else {
    set(draftedPhoneNumberAtom, undefined)
    nextPicked = Option.some(
      defaultPhoneNumberToReveal({
        accountPhoneNumbers,
        chat: get(chatWithMessagesAtom),
        draft: updates,
      })
    )
  }

  set(exchangeDetailsSelectionAtom, draftedSelection)
  set(pickedPhoneNumberAtom, nextPicked)
  set(
    exchangeDetailsNicknameAtom,
    updates.identity?.deanonymizedUser?.name ?? get(realUserNameAtom) ?? ''
  )
  set(
    exchangeDetailsPhotoUriAtom,
    updates.identity?.image ??
      (realUserImage?.type === 'imageUri' ? realUserImage.imageUri : undefined)
  )
})

export const discardExchangeDetailsDraftActionAtom = atom(null, (_get, set) => {
  set(exchangeDetailsSelectionAtom, NO_DETAILS_SELECTED)
  set(exchangeDetailsNicknameAtom, '')
  set(exchangeDetailsPhotoUriAtom, undefined)
  set(pickedPhoneNumberAtom, undefined)
})

// The draft must be restored from `updatesToBeSentAtom` before it is cleared,
// so a failed submit cannot leak into another chat's checklist send.
export const restoreExchangeDetailsDraftAfterFailedSubmitActionAtom = atom(
  null,
  (_get, set) => {
    set(prepareExchangeDetailsDraftActionAtom)
    set(clearUpdatesToBeSentActionAtom)
    set(draftedPhoneNumberAtom, undefined)
  }
)

export const saveExchangeDetailsDraftActionAtom = atom(
  null,
  (get, set): boolean => {
    const selection = get(exchangeDetailsSelectionAtom)
    if (get(phoneNumberToRevealMissingAtom)) return false

    const name = selection.nickname
      ? Schema.decodeUnknownOption(UserName)(
          get(exchangeDetailsNicknameAtom).trim()
        )
      : Option.none()
    if (selection.nickname && Option.isNone(name)) {
      void set(invalidUsernameUIFeedbackAtom)
      return false
    }
    const photo = selection.photo ? get(exchangeDetailsPhotoUriAtom) : undefined

    if (Option.isSome(name)) set(realUserNameAtom, name.value)
    if (photo) set(realUserImageAtom, {type: 'imageUri', imageUri: photo})

    const phoneNumber = get(exchangeDetailsPhoneNumberAtom)
    const {identity, contact} = revealFromSelection({
      selection,
      requested: get(requestedDetailsAtom),
      name: Option.getOrUndefined(name),
      photo,
      phoneNumber,
      timestamp: unixMillisecondsNow(),
    })

    set(
      draftedPhoneNumberAtom,
      selection.nickname || selection.phoneNumber ? phoneNumber : undefined
    )
    set(
      updatesToBeSentAtom,
      ({identity: _identity, contact: _contact, ...updates}) => ({
        ...updates,
        ...(identity ? {identity} : {}),
        ...(contact ? {contact} : {}),
      })
    )
    set(discardExchangeDetailsDraftActionAtom)

    return true
  }
)

export const declineExchangeDetailsActionAtom = atom(null, (get, set) => {
  const requested = get(requestedDetailsAtom)
  const timestamp = unixMillisecondsNow()

  set(draftedPhoneNumberAtom, undefined)
  set(updatesToBeSentAtom, (updates) => ({
    ...updates,
    ...(requested.nickname || requested.photo
      ? {identity: {status: 'DISAPPROVE_REVEAL', timestamp}}
      : {}),
    ...(requested.phoneNumber
      ? {contact: {status: 'DISAPPROVE_REVEAL', timestamp}}
      : {}),
  }))

  return set(submitTradeChecklistUpdatesActionAtom)
})
