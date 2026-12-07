import {NotFoundError} from '@vexl-next/domain/src/general/commonErrors'
import {E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {HashedPhoneNumber} from '@vexl-next/domain/src/general/HashedPhoneNumber.brand'
import {Effect, Option, Schema} from 'effect'
import {createStore, type PrimitiveAtom} from 'jotai'
import {
  type SessionPhoneNumber,
  type SessionV2,
} from '../../brands/Session.brand'

const mockCheckExtraPhoneNumbers = jest.fn()
const mockRemoveExtraPhoneNumber = jest.fn()
const mockImportContacts = jest.fn()
const mockReencrypt = jest.fn()

jest.mock('react-native-mmkv')
jest.mock('@react-native-async-storage/async-storage', () => ({}))
jest.mock('../../api', () => {
  const {atom} = jest.requireActual('jotai')
  return {
    apiAtom: atom({
      contact: {
        checkExtraPhoneNumbers: (body: unknown) =>
          mockCheckExtraPhoneNumbers(body),
        removeExtraPhoneNumber: (body: unknown) =>
          mockRemoveExtraPhoneNumber(body),
        importContacts: (body: unknown) => mockImportContacts(body),
      },
    }),
  }
})
jest.mock('../../components/GlobalDialog', () => ({globalDialogAtom: null}))
jest.mock('../../utils/localization/I18nProvider', () => ({
  translationAtom: null,
}))
jest.mock('../contacts/atom/contactsStore', () => {
  const {atom} = jest.requireActual('jotai')
  return {importedContactsAtom: atom([]), storedContactsAtom: atom([])}
})
jest.mock(
  '../connections/atom/updateAndReencryptAllConnectionsActionAtom',
  () => {
    const {atom} = jest.requireActual('jotai')
    const {Effect} = jest.requireActual('effect')
    return {
      updateAndReencryptAllConnectionsActionAtom: atom(null, () => {
        mockReencrypt()
        return Effect.void
      }),
    }
  }
)
jest.mock('../session', () => {
  const {atom} = jest.requireActual('jotai')
  const {dummySession} = jest.requireActual('../session/dummySesssion')
  return {sessionDataOrDummyAtom: atom(dummySession)}
})

// eslint-disable-next-line import/first
import {sessionDataOrDummyAtom} from '../session'
// eslint-disable-next-line import/first
import {dummySession} from '../session/dummySesssion'
// eslint-disable-next-line import/first
import {dropDetachedExtraPhoneNumbersActionAtom} from './dropDetachedExtraPhoneNumbersActionAtom'
// eslint-disable-next-line import/first
import {lostPhoneNumbersNoticeAtom} from './lostPhoneNumbersNotice'
// eslint-disable-next-line import/first
import {removePhoneNumberActionAtom} from './removePhoneNumberActionAtom'

const {importedContactsAtom} = jest.requireMock<{
  importedContactsAtom: PrimitiveAtom<unknown[]>
}>('../contacts/atom/contactsStore')

const extraPhoneNumber = (
  number: string,
  hash: string
): SessionPhoneNumber => ({
  phoneNumber: Schema.decodeSync(E164PhoneNumber)(number),
  sessionCredentials: {
    ...dummySession.sessionCredentials,
    hash: Schema.decodeSync(HashedPhoneNumber)(hash),
  },
})
const kept = extraPhoneNumber('+420601100001', 'kept-hash')
const takenOver = extraPhoneNumber('+420601100002', 'taken-over-hash')
const sessionWithExtraNumbers: SessionV2 = {
  ...dummySession,
  extraPhoneNumbers: [kept, takenOver],
}

const importedContact = (number: string, hash: string): unknown => ({
  info: {},
  flags: {imported: true},
  serverHashToClient: Option.none(),
  computedValues: {
    normalizedNumber: Schema.decodeSync(E164PhoneNumber)(number),
    hash: Schema.decodeSync(HashedPhoneNumber)(hash),
  },
})

const storeWithSession = (
  session: SessionV2
): ReturnType<typeof createStore> => {
  const store = createStore()
  store.set(sessionDataOrDummyAtom, session)
  store.set(lostPhoneNumbersNoticeAtom, {phoneNumbers: []})
  return store
}

beforeEach(() => {
  jest.clearAllMocks()
  mockImportContacts.mockReturnValue(
    Effect.succeed({phoneNumberHashesToServerToClientHash: []})
  )
})

describe('dropping extra numbers someone else took over', () => {
  it('makes no request for a single-number account', async () => {
    const store = storeWithSession(dummySession)

    await Effect.runPromise(store.set(dropDetachedExtraPhoneNumbersActionAtom))

    expect(mockCheckExtraPhoneNumbers).not.toHaveBeenCalled()
    expect(store.get(sessionDataOrDummyAtom)).toBe(dummySession)
  })

  it('drops the numbers missing from the response and tells the user', async () => {
    const store = storeWithSession(sessionWithExtraNumbers)
    mockCheckExtraPhoneNumbers.mockReturnValue(
      Effect.succeed({attachedHashes: ['kept-hash']})
    )

    await Effect.runPromise(store.set(dropDetachedExtraPhoneNumbersActionAtom))

    expect(mockCheckExtraPhoneNumbers).toHaveBeenCalledWith({
      hashes: ['kept-hash', 'taken-over-hash'],
    })
    expect(store.get(sessionDataOrDummyAtom).extraPhoneNumbers).toEqual([kept])
    expect(store.get(lostPhoneNumbersNoticeAtom).phoneNumbers).toEqual([
      '+420601100002',
    ])
  })

  it('changes nothing when the check fails', async () => {
    const store = storeWithSession(sessionWithExtraNumbers)
    mockCheckExtraPhoneNumbers.mockReturnValue(Effect.fail(new NotFoundError()))

    await Effect.runPromise(store.set(dropDetachedExtraPhoneNumbersActionAtom))

    expect(store.get(sessionDataOrDummyAtom)).toBe(sessionWithExtraNumbers)
    expect(store.get(lostPhoneNumbersNoticeAtom).phoneNumbers).toEqual([])
  })
})

describe('removing an extra number', () => {
  it('detaches it on contact-service and removes it from the session', async () => {
    const store = storeWithSession(sessionWithExtraNumbers)
    mockRemoveExtraPhoneNumber.mockReturnValue(Effect.void)

    await Effect.runPromise(
      store.set(
        removePhoneNumberActionAtom,
        Schema.decodeSync(E164PhoneNumber)('+420601100002')
      )
    )

    expect(mockRemoveExtraPhoneNumber).toHaveBeenCalledWith({
      hash: 'taken-over-hash',
    })
    expect(store.get(sessionDataOrDummyAtom).extraPhoneNumbers).toEqual([kept])
    expect(mockImportContacts).not.toHaveBeenCalled()
    expect(mockReencrypt).toHaveBeenCalled()
  })

  it('imports it as an ordinary contact when the user imported it', async () => {
    const store = storeWithSession(sessionWithExtraNumbers)
    store.set(importedContactsAtom, [
      importedContact('+420601100002', 'contact-hash'),
      importedContact('+420601100003', 'other-contact-hash'),
    ])
    mockRemoveExtraPhoneNumber.mockReturnValue(Effect.void)

    await Effect.runPromise(
      store.set(
        removePhoneNumberActionAtom,
        Schema.decodeSync(E164PhoneNumber)('+420601100002')
      )
    )

    expect(mockImportContacts).toHaveBeenCalledWith({
      contacts: ['contact-hash'],
      replace: false,
    })
  })

  it('keeps the number when contact-service fails', async () => {
    const store = storeWithSession(sessionWithExtraNumbers)
    mockRemoveExtraPhoneNumber.mockReturnValue(Effect.fail(new NotFoundError()))

    await Effect.runPromise(
      Effect.either(
        store.set(
          removePhoneNumberActionAtom,
          Schema.decodeSync(E164PhoneNumber)('+420601100002')
        )
      )
    )

    expect(store.get(sessionDataOrDummyAtom)).toBe(sessionWithExtraNumbers)
  })
})
