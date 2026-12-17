import {type E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {type HashedPhoneNumber} from '@vexl-next/domain/src/general/HashedPhoneNumber.brand'
import {type ServerToClientHashedNumber} from '@vexl-next/domain/src/general/ServerToClientHashedNumber'
import {Array, HashMap, HashSet, Option, pipe} from 'effect'
import {type SessionV2} from '../../../brands/Session.brand'
import {phoneNumbersOfSession} from '../../session/sessionPhoneNumbers'
import {
  type StoredContact,
  type StoredContactWithComputedValues,
} from '../domain'

export const CONTACT_IMPORT_BATCH_SIZE = 1000
export const CONTACT_IMPORT_LOCAL_PROCESSING_CHUNK_SIZE = 500
export const CONTACT_NORMALIZATION_CHUNK_SIZE = 50
// UX threshold, intentionally independent of the processing chunk size above —
// tuning chunk sizes for performance must not change when the dialog appears.
export const CONTACT_IMPORT_PROGRESS_DIALOG_MIN_CONTACTS = 500

export function isOwnPhoneNumber(
  number: E164PhoneNumber,
  ownNumbers: readonly E164PhoneNumber[]
): boolean {
  return Array.contains(ownNumbers, number)
}

export function percentageFromProgress({
  processed,
  total,
}: {
  readonly processed: number
  readonly total: number
}): number {
  return total === 0 ? 100 : Math.round((processed / total) * 100)
}

/**
 * The account's own numbers are never imported as its contacts.
 */
export function withoutOwnPhoneNumbers<
  C extends {readonly computedValues: {readonly hash: HashedPhoneNumber}},
>(contacts: readonly C[], session: SessionV2): C[] {
  const ownHashes = Array.map(phoneNumbersOfSession(session), (one) => one.hash)
  return Array.filter(
    contacts,
    (one) => !Array.contains(ownHashes, one.computedValues.hash)
  )
}

export function determineContactsImportUpdatePlan({
  contactsThatShouldBeImported,
  someContactsShouldBeRemovedFromImport,
  forceFullReplace,
  resendImportedContacts,
}: {
  readonly contactsThatShouldBeImported: readonly StoredContactWithComputedValues[]
  readonly someContactsShouldBeRemovedFromImport: boolean
  readonly forceFullReplace: boolean
  readonly resendImportedContacts: boolean
}): {
  readonly doIncrementalUpdate: boolean
  readonly newContactsToImport: readonly StoredContactWithComputedValues[]
} {
  const doIncrementalUpdate =
    !forceFullReplace && !someContactsShouldBeRemovedFromImport

  const newContactsToImport =
    doIncrementalUpdate && !resendImportedContacts
      ? pipe(
          contactsThatShouldBeImported,
          Array.filter((contact) => !contact.flags.imported)
        )
      : contactsThatShouldBeImported

  return {
    doIncrementalUpdate,
    newContactsToImport,
  }
}

export function updateStoredContactImportState({
  contact,
  ownNumbers = [],
  doIncrementalUpdate,
  hashedNumbersToServerClientHash,
  importedNumbers,
}: {
  readonly contact: StoredContact
  readonly ownNumbers?: readonly E164PhoneNumber[]
  readonly doIncrementalUpdate: boolean
  readonly hashedNumbersToServerClientHash: HashMap.HashMap<
    HashedPhoneNumber,
    ServerToClientHashedNumber
  >
  readonly importedNumbers: HashSet.HashSet<E164PhoneNumber>
}): StoredContact {
  if (
    Option.isNone(contact.computedValues) ||
    isOwnPhoneNumber(contact.computedValues.value.normalizedNumber, ownNumbers)
  ) {
    return {
      ...contact,
      flags: {...contact.flags, imported: false},
    }
  }

  const computedValues = contact.computedValues.value

  if (HashSet.has(importedNumbers, computedValues.normalizedNumber)) {
    return {
      ...contact,
      serverHashToClient: HashMap.get(
        hashedNumbersToServerClientHash,
        computedValues.hash
      ),
      flags: {...contact.flags, imported: true},
    }
  }

  return {
    ...contact,
    flags: {
      ...contact.flags,
      imported: doIncrementalUpdate ? contact.flags.imported : false,
    },
  }
}
