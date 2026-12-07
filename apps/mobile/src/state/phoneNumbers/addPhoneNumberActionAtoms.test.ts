import {E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {PhoneNumberLimitReachedError} from '@vexl-next/rest-api/src/services/contact/contracts'
import {Effect, Either, Schema} from 'effect'
import {createStore} from 'jotai'

const mockAddExtraPhoneNumber = jest.fn(
  (_body: unknown): Effect.Effect<void, PhoneNumberLimitReachedError> =>
    Effect.void
)
const mockReencrypt = jest.fn()

jest.mock('../../api', () => {
  const {atom} = jest.requireActual('jotai')
  return {
    apiAtom: atom({
      contact: {
        addExtraPhoneNumber: (body: unknown) => mockAddExtraPhoneNumber(body),
      },
    }),
  }
})
jest.mock('../../api/contactApiForSession', () => ({}))
jest.mock('../../components/LoadingOverlayProvider', () => {
  const {atom} = jest.requireActual('jotai')
  return {
    withLoadingOverlayAtom: atom(null, () => (effect: unknown) => effect),
  }
})
jest.mock('../../components/LoginFlow/api/initPhoneVerificationAtom', () => ({
  initPhoneVerificationAtom: null,
}))
jest.mock('../../components/LoginFlow/api/verifyPhoneNumberAtom', () => ({
  verifyPhoneNumberAtom: null,
}))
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
jest.mock('../session/upgradeSession', () => ({}))
jest.mock('../session/verifyLoginChallenge', () => ({}))

// eslint-disable-next-line import/first
import {sessionDataOrDummyAtom} from '../session'
// eslint-disable-next-line import/first
import {dummySession} from '../session/dummySesssion'
// eslint-disable-next-line import/first
import {addVerifiedPhoneNumberActionAtom} from './addPhoneNumberActionAtoms'

const numberToAdd = {
  phoneNumber: Schema.decodeSync(E164PhoneNumber)('+420777777777'),
  sessionCredentials: dummySession.sessionCredentials,
}

beforeEach(() => {
  jest.clearAllMocks()
})

it('attaches the number on contact-service and stores it in the session', async () => {
  const store = createStore()

  await Effect.runPromise(
    store.set(addVerifiedPhoneNumberActionAtom, numberToAdd)
  )

  expect(mockAddExtraPhoneNumber).toHaveBeenCalledWith({
    hash: numberToAdd.sessionCredentials.hash,
    signature: numberToAdd.sessionCredentials.signature,
  })
  expect(store.get(sessionDataOrDummyAtom).extraPhoneNumbers).toEqual([
    numberToAdd,
  ])
  expect(mockReencrypt).toHaveBeenCalled()
})

it('keeps the session as it was when contact-service rejects the number', async () => {
  const store = createStore()
  mockAddExtraPhoneNumber.mockImplementationOnce(() =>
    Effect.fail(new PhoneNumberLimitReachedError())
  )

  const result = await Effect.runPromise(
    Effect.either(store.set(addVerifiedPhoneNumberActionAtom, numberToAdd))
  )

  expect(Either.isLeft(result)).toBe(true)
  expect(store.get(sessionDataOrDummyAtom)).toBe(dummySession)
  expect(mockReencrypt).not.toHaveBeenCalled()
})

it('does not call contact-service for a number the account already has', async () => {
  const store = createStore()

  const result = await Effect.runPromise(
    Effect.either(
      store.set(addVerifiedPhoneNumberActionAtom, {
        ...numberToAdd,
        phoneNumber: dummySession.phoneNumber,
      })
    )
  )

  expect(Either.isLeft(result)).toBe(true)
  expect(mockAddExtraPhoneNumber).not.toHaveBeenCalled()
})
