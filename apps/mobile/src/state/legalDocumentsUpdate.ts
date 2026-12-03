import {type LegalDocumentType} from '@vexl-next/domain/src/general/legalDocuments'
import {UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {type TranslationKey} from '@vexl-next/localization/src/translations'
import {type LegalDocumentsUpdateNotice} from '@vexl-next/rest-api/src/services/content/contracts'
import {Array, Option, Order, Schema} from 'effect'
import {atom} from 'jotai'
import {atomWithParsedMmkvStorageWithImmediateSaveOption} from '../utils/atomUtils/atomWithParsedMmkvStorage'

export const legalDocumentsInTabOrder: readonly LegalDocumentType[] = [
  'termsOfUse',
  'privacyPolicy',
  'childSafety',
]

export interface LegalDocumentsUpdate {
  /** In tab order. */
  readonly documents: Array.NonEmptyReadonlyArray<LegalDocumentType>
  readonly changesSummary: Option.Option<string>
}

/** Keyed by the changed documents in tab order, joined with '+'. */
const titleByDocuments: Record<string, TranslationKey> = {
  termsOfUse: 'marketplace.legalDocumentsUpdateSuggestion.titleTermsOfUse',
  privacyPolicy:
    'marketplace.legalDocumentsUpdateSuggestion.titlePrivacyPolicy',
  childSafety: 'marketplace.legalDocumentsUpdateSuggestion.titleChildSafety',
  'termsOfUse+privacyPolicy':
    'marketplace.legalDocumentsUpdateSuggestion.titleTermsOfUseAndPrivacyPolicy',
  'termsOfUse+childSafety':
    'marketplace.legalDocumentsUpdateSuggestion.titleTermsOfUseAndChildSafety',
  'privacyPolicy+childSafety':
    'marketplace.legalDocumentsUpdateSuggestion.titlePrivacyPolicyAndChildSafety',
}

export function legalDocumentsUpdateTitleKey({
  documents,
}: LegalDocumentsUpdate): TranslationKey {
  return (
    titleByDocuments[documents.join('+')] ??
    'marketplace.legalDocumentsUpdateSuggestion.titleSeveralDocuments'
  )
}

const noUpdateSeen = {publishedAt: Schema.decodeSync(UnixMilliseconds)(0)}

/**
 * Device only: never send it to a backend, report it or put it in a backup.
 * Wiped with the rest of MMKV on logout and when the login flow starts.
 * Missing on devices that updated from an app without the banner, so they see
 * every notice. Without `publishedAt` the user has just logged in. Saved
 * immediately, so a remount never reads an older value from storage.
 */
const lastSeenStorage = atomWithParsedMmkvStorageWithImmediateSaveOption(
  'lastSeenLegalDocumentsUpdate',
  noUpdateSeen,
  Schema.Struct({publishedAt: Schema.optional(UnixMilliseconds)})
)
export const lastSeenLegalDocumentsUpdateAtom = lastSeenStorage.atom
const saveLastSeenAtom = lastSeenStorage.setAndSaveImmediatelyAtom

/** The user accepted the current documents, adopt them on the next load. */
export const acceptLegalDocumentsAtLoginActionAtom = atom(null, (_, set) => {
  set(saveLastSeenAtom, {})
})

const legalDocumentsUpdateNoticesAtom = atom<
  readonly LegalDocumentsUpdateNotice[]
>([])

const newest = Array.max(
  Order.mapInput(
    Order.number,
    (notice: LegalDocumentsUpdateNotice) => notice.publishedAt
  )
)

const pendingNoticesAtom = atom((get) => {
  const lastSeen = get(lastSeenLegalDocumentsUpdateAtom).publishedAt
  if (lastSeen === undefined) return []

  return Array.filter(
    get(legalDocumentsUpdateNoticesAtom),
    (notice) => notice.publishedAt > lastSeen
  )
})

export const legalDocumentsUpdateToShowAtom = atom(
  (get): Option.Option<LegalDocumentsUpdate> => {
    const pending = get(pendingNoticesAtom)
    if (!Array.isNonEmptyReadonlyArray(pending)) return Option.none()

    const documents = Array.filter(legalDocumentsInTabOrder, (document) =>
      Array.some(pending, (notice) =>
        Array.contains(notice.documents, document)
      )
    )
    if (!Array.isNonEmptyReadonlyArray(documents)) return Option.none()

    return Option.some({
      documents,
      changesSummary: newest(pending).changesSummary,
    })
  }
)

const storeLastSeen = (
  notices: Array.NonEmptyReadonlyArray<LegalDocumentsUpdateNotice>
): {publishedAt: UnixMilliseconds} => ({
  publishedAt: newest(notices).publishedAt,
})

/**
 * Call only with a successful response. Right after login the notices are
 * adopted silently. An empty list still stores a baseline, so the first notice
 * published later shows the banner.
 */
export const receiveLegalDocumentsUpdateNoticesActionAtom = atom(
  null,
  (get, set, notices: readonly LegalDocumentsUpdateNotice[]) => {
    set(legalDocumentsUpdateNoticesAtom, notices)

    if (get(lastSeenLegalDocumentsUpdateAtom).publishedAt === undefined)
      set(
        saveLastSeenAtom,
        Array.isNonEmptyReadonlyArray(notices)
          ? storeLastSeen(notices)
          : noUpdateSeen
      )
  }
)

export const acknowledgeLegalDocumentsUpdateActionAtom = atom(
  null,
  (get, set) => {
    const pending = get(pendingNoticesAtom)
    if (Array.isNonEmptyReadonlyArray(pending))
      set(saveLastSeenAtom, storeLastSeen(pending))
  }
)
