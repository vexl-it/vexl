import {Array} from 'effect'
import {atom, type WritableAtom} from 'jotai'
import {atomWithDefault} from 'jotai/utils'
import {
  contactsWithoutOwnNumbersAtom,
  isNewContact,
} from '../../../../state/contacts/atom/contactsWithoutOwnNumbersAtom'
import {type ContactsFilter} from '../../../../state/contacts/domain'

export function createContactsFilterAtoms(): {
  readonly contactsFilterAtom: WritableAtom<
    ContactsFilter,
    [ContactsFilter],
    void
  >
  readonly finishInitialContactsLoadActionAtom: WritableAtom<null, [], void>
} {
  const contactsFilterAtom = atomWithDefault<ContactsFilter>((get) =>
    Array.some(get(contactsWithoutOwnNumbersAtom), isNewContact) ? 'new' : 'all'
  )
  // Follow cached contacts through the first device load only. Later refreshes
  // should leave the user on the same tab, even if they never changed it.
  const finishInitialContactsLoadActionAtom = atom(null, (get, set) => {
    set(contactsFilterAtom, get(contactsFilterAtom))
  })

  return {contactsFilterAtom, finishInitialContactsLoadActionAtom}
}
