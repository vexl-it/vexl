import {
  type E164PhoneNumber,
  toNationalSignificantNumber,
} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {Array, Option, pipe} from 'effect'
import {needsNormalization, type StoredContact} from './domain'

export function canDetectContactsRemovedFromPhone(
  rawNumbersOnDevice: ReadonlySet<string> | undefined
): rawNumbersOnDevice is ReadonlySet<string> {
  // An empty read can be a glitch (e.g. iCloud contacts still syncing)
  return rawNumbersOnDevice !== undefined && rawNumbersOnDevice.size > 0
}

function numbersOf(
  contacts: readonly StoredContact[],
  predicate: (contact: StoredContact) => boolean
): ReadonlySet<E164PhoneNumber> {
  return new Set(
    pipe(
      contacts,
      Array.filter(predicate),
      Array.filterMap((contact) =>
        Option.map(contact.computedValues, (one) => one.normalizedNumber)
      )
    )
  )
}

export function findActiveNumbers(
  storedContacts: readonly StoredContact[]
): ReadonlySet<E164PhoneNumber> {
  return numbersOf(storedContacts, (contact) => contact.flags.imported)
}

/**
 * Normalized numbers of stored contacts whose raw number is in the address
 * book.
 */
export function findNumbersInPhone(
  storedContacts: readonly StoredContact[],
  rawNumbersOnDevice: ReadonlySet<string>
): ReadonlySet<E164PhoneNumber> {
  return numbersOf(storedContacts, (contact) =>
    rawNumbersOnDevice.has(contact.info.rawNumber)
  )
}

/**
 * A stored contact is on the device when its raw number is in the address
 * book, or when another address book entry has the same normalized number.
 */
export function createIsOnDevice(
  storedContacts: readonly StoredContact[],
  rawNumbersOnDevice: ReadonlySet<string>
): (
  rawNumber: string,
  normalizedNumber: Option.Option<E164PhoneNumber>
) => boolean {
  const numbersInPhone = findNumbersInPhone(storedContacts, rawNumbersOnDevice)

  return (rawNumber, normalizedNumber) =>
    rawNumbersOnDevice.has(rawNumber) ||
    Option.exists(normalizedNumber, (one) => numbersInPhone.has(one))
}

function isEveryDeviceNumberResolved(
  storedContacts: readonly StoredContact[],
  rawNumbersOnDevice: ReadonlySet<string>
): boolean {
  const storedByRawNumber = new Map(
    Array.map(storedContacts, (contact) => [contact.info.rawNumber, contact])
  )
  return Array.every(Array.fromIterable(rawNumbersOnDevice), (rawNumber) => {
    const contact = storedByRawNumber.get(rawNumber)
    return contact !== undefined && !needsNormalization(contact)
  })
}

const COMPARED_NATIONAL_DIGITS = 8

/**
 * Whether a number is in the phone: a stored contact on the device has it, or
 * an address book entry contains the last digits of its national number - the
 * same number written with a trunk zero, a national prefix, an extension or
 * other text that changes how it parses.
 */
function createIsInPhone(
  storedContacts: readonly StoredContact[],
  rawNumbersOnDevice: ReadonlySet<string>
): (number: E164PhoneNumber) => boolean {
  const numbersInPhone = findNumbersInPhone(storedContacts, rawNumbersOnDevice)
  const digitsInPhone = Array.map(
    Array.fromIterable(rawNumbersOnDevice),
    (rawNumber) => rawNumber.replace(/\D/g, '')
  )
  return (number) => {
    if (numbersInPhone.has(number)) return true
    const subscriberDigits = toNationalSignificantNumber(number).slice(
      -COMPARED_NATIONAL_DIGITS
    )
    return Array.some(digitsInPhone, (digits) =>
      digits.includes(subscriberDigits)
    )
  }
}

interface PhoneComparison {
  readonly storedContacts: readonly StoredContact[]
  readonly rawNumbersOnDevice: ReadonlySet<string> | undefined
  readonly numbersInPhoneAtLastSync: readonly E164PhoneNumber[] | undefined
}

/**
 * Numbers that were in the phone at the last sync and are missing from this
 * read. None when they can't be compared: on the first sync after an update,
 * when the read is empty, or while some address book entries are not stored
 * and normalized yet (they can be a saved number in a new format).
 */
export function findNumbersMissingFromPhone({
  storedContacts,
  rawNumbersOnDevice,
  numbersInPhoneAtLastSync,
}: PhoneComparison): Option.Option<ReadonlySet<E164PhoneNumber>> {
  if (
    !canDetectContactsRemovedFromPhone(rawNumbersOnDevice) ||
    numbersInPhoneAtLastSync === undefined ||
    !isEveryDeviceNumberResolved(storedContacts, rawNumbersOnDevice)
  )
    return Option.none()

  const isInPhone = createIsInPhone(storedContacts, rawNumbersOnDevice)
  return Option.some(
    new Set(
      Array.filter(numbersInPhoneAtLastSync, (number) => !isInPhone(number))
    )
  )
}

const MIN_MISSING_NUMBERS_LIMIT = 10

/**
 * Missing numbers the user deleted from the phone. None also when too many are
 * missing at once (e.g. contacts still syncing after a phone restore).
 */
export function findNumbersDeletedFromPhone(
  comparison: PhoneComparison
): Option.Option<ReadonlySet<E164PhoneNumber>> {
  const limit = Math.max(
    MIN_MISSING_NUMBERS_LIMIT,
    (comparison.numbersInPhoneAtLastSync?.length ?? 0) / 10
  )
  return Option.filter(
    findNumbersMissingFromPhone(comparison),
    (missing) => missing.size <= limit
  )
}

/**
 * Remembered numbers plus the newly seen ones. Keeps numbers matched only by
 * their digits, so deleting them later is still noticed.
 */
export function addNumbersInPhone(
  numbersInPhoneAtLastSync: readonly E164PhoneNumber[] | undefined,
  storedContacts: readonly StoredContact[],
  rawNumbersOnDevice: ReadonlySet<string>
): readonly E164PhoneNumber[] {
  return Array.fromIterable(
    new Set([
      ...(numbersInPhoneAtLastSync ?? []),
      ...findNumbersInPhone(storedContacts, rawNumbersOnDevice),
    ])
  )
}

const MIN_REMOVED_NUMBERS_LIMIT = 3

/**
 * Active numbers to remove from the network. A number is kept while any of its
 * contacts was added in Vexl. None when it would take out more than half of
 * the active phone contacts - that is more likely a bad read than the user
 * deleting contacts. A few numbers are always removed, so a small network can
 * follow the phone too.
 */
export function findNumbersToRemoveFromNetwork(
  storedContacts: readonly StoredContact[],
  numbersDeletedFromPhone: ReadonlySet<E164PhoneNumber>
): Option.Option<ReadonlySet<E164PhoneNumber>> {
  const numbersAddedInVexl = numbersOf(
    storedContacts,
    (contact) => contact.flags.importedManually
  )
  const activePhoneNumbers = Array.filter(
    Array.fromIterable(findActiveNumbers(storedContacts)),
    (number) => !numbersAddedInVexl.has(number)
  )
  const numbersToRemove = Array.filter(activePhoneNumbers, (number) =>
    numbersDeletedFromPhone.has(number)
  )
  const limit = Math.max(
    MIN_REMOVED_NUMBERS_LIMIT,
    activePhoneNumbers.length / 2
  )
  return numbersToRemove.length > limit
    ? Option.none()
    : Option.some(new Set(numbersToRemove))
}

/**
 * Makes stored contacts follow the device address book: contacts found in
 * the phone become phone contacts, and inactive phone contacts deleted from
 * the phone are dropped. Active ones are removed from the network first
 * (removeContactsDeletedFromPhoneActionAtom). Returns the same array when
 * nothing changes.
 */
export function syncStoredContactsWithDevice(
  storedContacts: StoredContact[],
  rawNumbersOnDevice: ReadonlySet<string> | undefined,
  numbersInPhoneAtLastSync: readonly E164PhoneNumber[] | undefined
): StoredContact[] {
  if (!canDetectContactsRemovedFromPhone(rawNumbersOnDevice))
    return storedContacts

  const isOnDevice = createIsOnDevice(storedContacts, rawNumbersOnDevice)
  const numbersDeletedFromPhone = Option.getOrElse(
    findNumbersDeletedFromPhone({
      storedContacts,
      rawNumbersOnDevice,
      numbersInPhoneAtLastSync,
    }),
    () => new Set<E164PhoneNumber>()
  )
  let someContactChanged = false

  const syncedContacts = pipe(
    storedContacts,
    Array.filterMap((contact) => {
      const normalizedNumber = Option.map(
        contact.computedValues,
        (one) => one.normalizedNumber
      )

      if (isOnDevice(contact.info.rawNumber, normalizedNumber)) {
        if (!contact.flags.importedManually) return Option.some(contact)

        someContactChanged = true
        return Option.some({
          ...contact,
          flags: {...contact.flags, importedManually: false},
        })
      }

      if (
        contact.flags.importedManually ||
        contact.flags.imported ||
        !Option.exists(normalizedNumber, (one) =>
          numbersDeletedFromPhone.has(one)
        )
      )
        return Option.some(contact)

      someContactChanged = true
      return Option.none()
    })
  )

  return someContactChanged ? syncedContacts : storedContacts
}
