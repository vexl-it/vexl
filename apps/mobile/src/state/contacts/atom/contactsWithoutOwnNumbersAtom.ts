import {Array} from 'effect'
import {atom} from 'jotai'
import {userPhoneNumbersAtom} from '../../session/userDataAtoms'
import {normalizedContactsAtom} from './contactsStore'

/**
 * The account's own numbers are never offered or imported as its contacts.
 */
export const contactsWithoutOwnNumbersAtom = atom((get) => {
  const ownNumbers = get(userPhoneNumbersAtom)
  return Array.filter(
    get(normalizedContactsAtom),
    (contact) =>
      !Array.contains(ownNumbers, contact.computedValues.normalizedNumber)
  )
})
