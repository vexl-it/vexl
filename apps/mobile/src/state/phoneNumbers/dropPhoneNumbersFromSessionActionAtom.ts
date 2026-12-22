import {type E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {type HashedPhoneNumber} from '@vexl-next/domain/src/general/HashedPhoneNumber.brand'
import {type ServerToClientHashedNumber} from '@vexl-next/domain/src/general/ServerToClientHashedNumber'
import {Array, Effect, HashMap, HashSet} from 'effect'
import {atom} from 'jotai'
import {apiAtom} from '../../api'
import {updateStoredContactImportState} from '../contacts/atom/contactImportUtils'
import {
  importedContactsAtom,
  storedContactsAtom,
} from '../contacts/atom/contactsStore'
import {withContactImportLock} from '../contacts/atom/withContactImportLock'
import {sessionDataOrDummyAtom} from '../session'
import {
  removePhoneNumbersFromSession,
  type CannotRemoveMainPhoneNumberError,
  type PhoneNumberNotInAccountError,
} from '../session/sessionPhoneNumbers'

/**
 * Imports never send the account's own numbers, so a dropped number the user
 * imported as a contact is sent now. Failing leaves it for a full import.
 */
const importDroppedPhoneNumbersAsContactsActionAtom = atom(
  null,
  (get, set, phoneNumbers: readonly E164PhoneNumber[]): Effect.Effect<void> => {
    const contactsToImport = Array.filter(get(importedContactsAtom), (one) =>
      Array.contains(phoneNumbers, one.computedValues.normalizedNumber)
    )
    if (!Array.isNonEmptyReadonlyArray(contactsToImport)) return Effect.void

    return get(apiAtom)
      .contact.importContacts({
        contacts: Array.map(contactsToImport, (one) => one.computedValues.hash),
        replace: false,
      })
      .pipe(
        Effect.map(({phoneNumberHashesToServerToClientHash}) => {
          const hashedNumbersToServerClientHash = Array.reduce(
            phoneNumberHashesToServerToClientHash,
            HashMap.empty<HashedPhoneNumber, ServerToClientHashedNumber>(),
            (map, {hashedNumber, serverToClientHash}) =>
              HashMap.set(map, hashedNumber, serverToClientHash)
          )
          const importedNumbers = HashSet.fromIterable(
            Array.map(
              contactsToImport,
              (one) => one.computedValues.normalizedNumber
            )
          )
          set(storedContactsAtom, (prev) =>
            Array.map(prev, (contact) =>
              updateStoredContactImportState({
                contact,
                doIncrementalUpdate: true,
                hashedNumbersToServerClientHash,
                importedNumbers,
              })
            )
          )
        }),
        Effect.catchAll((e) =>
          Effect.sync(() => {
            console.warn('🦋 Importing dropped phone numbers failed', e._tag)
          })
        )
      )
  }
)

export const dropPhoneNumbersFromSessionActionAtom = atom(
  null,
  (
    get,
    set,
    phoneNumbers: readonly E164PhoneNumber[]
  ): Effect.Effect<
    void,
    PhoneNumberNotInAccountError | CannotRemoveMainPhoneNumberError
  > =>
    Effect.gen(function* (_) {
      set(
        sessionDataOrDummyAtom,
        yield* _(
          removePhoneNumbersFromSession(
            get(sessionDataOrDummyAtom),
            phoneNumbers
          )
        )
      )
      yield* _(set(importDroppedPhoneNumbersAsContactsActionAtom, phoneNumbers))
    }).pipe(withContactImportLock(get, undefined))
)
