import {Array, pipe} from 'effect'
import {atom} from 'jotai'
import {userPhoneNumbersAtom} from '../../session/userDataAtoms'
import {type StoredContactWithComputedValues} from '../domain'
import {isOwnPhoneNumber} from './contactImportUtils'
import {normalizedContactsAtom} from './contactsStore'

/**
 * The account's own numbers are never offered or imported as its contacts.
 */
export const contactsWithoutOwnNumbersAtom = atom((get) => {
  const ownNumbers = get(userPhoneNumbersAtom)
  return Array.filter(
    get(normalizedContactsAtom),
    (contact) =>
      !isOwnPhoneNumber(contact.computedValues.normalizedNumber, ownNumbers)
  )
})

export function isNewContact(
  contact: StoredContactWithComputedValues
): boolean {
  return !contact.flags.seen
}

export const newPhoneContactsToReviewRawNumbersAtom = atom((get) =>
  pipe(
    get(contactsWithoutOwnNumbersAtom),
    Array.filter(isNewContact),
    Array.map((contact) => contact.info.rawNumber)
  )
)
