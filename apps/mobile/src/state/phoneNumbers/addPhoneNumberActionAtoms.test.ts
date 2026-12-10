import {E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {HashedPhoneNumber} from '@vexl-next/domain/src/general/HashedPhoneNumber.brand'
import {ShortLivedTokenForAddingExtraPhoneNumber} from '@vexl-next/domain/src/general/ShortLivedTokenForAddingExtraPhoneNumber'
import {PhoneNumberLimitReachedError} from '@vexl-next/rest-api/src/services/contact/contracts'
import {PhoneNumberVerificationId} from '@vexl-next/rest-api/src/services/user/contracts'
import {Effect, Either, Schema} from 'effect'
import {createStore} from 'jotai'

const mockAddExtraPhoneNumber = jest.fn(
  (_body: unknown): Effect.Effect<void, PhoneNumberLimitReachedError> =>
    Effect.void
)
const mockVerifyExtraPhoneNumber = jest.fn()
const mockCheckExtraPhoneNumberExists = jest.fn()
const mockReencrypt = jest.fn()

jest.mock('../../api', () => {
  const {atom} = jest.requireActual('jotai')
  return {
    apiAtom: atom({
      user: {
        verifyExtraPhoneNumber: (body: unknown) =>
          mockVerifyExtraPhoneNumber(body),
      },
      contact: {
        addExtraPhoneNumber: (body: unknown) => mockAddExtraPhoneNumber(body),
        checkExtraPhoneNumberExists: (body: unknown) =>
          mockCheckExtraPhoneNumberExists(body),
      },
    }),
  }
})
jest.mock('../../components/LoadingOverlayProvider', () => {
  const {atom} = jest.requireActual('jotai')
  return {
    withLoadingOverlayAtom: atom(null, () => (effect: unknown) => effect),
  }
})
jest.mock('../../components/LoginFlow/api/initPhoneVerificationAtom', () => ({
  initPhoneVerificationAtom: null,
}))
jest.mock(
  '../../components/LoginFlow/api/verificationCodeErrorMessage',
  () => ({
    verificationCodeErrorMessage: (e: {_tag: string}) => e._tag,
  })
)
jest.mock('../../utils/localization/I18nProvider', () => {
  const {atom} = jest.requireActual('jotai')
  return {translationAtom: atom({t: (key: string) => key})}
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
import {
  addVerifiedPhoneNumberActionAtom,
  verifyPhoneNumberToAddActionAtom,
} from './addPhoneNumberActionAtoms'

const numberToAdd = {
  phoneNumber: Schema.decodeSync(E164PhoneNumber)('+420777777777'),
  hash: Schema.decodeSync(HashedPhoneNumber)('extra-hash'),
  token: Schema.decodeSync(ShortLivedTokenForAddingExtraPhoneNumber)('token'),
  hasExistingVexlAccount: false,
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
    token: numberToAdd.token,
  })
  expect(store.get(sessionDataOrDummyAtom).extraPhoneNumbers).toEqual([
    {phoneNumber: numberToAdd.phoneNumber, hash: numberToAdd.hash},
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

it('verifies the code and checks whether another account has the number', async () => {
  const store = createStore()
  mockVerifyExtraPhoneNumber.mockReturnValueOnce(
    Effect.succeed({hash: numberToAdd.hash, token: numberToAdd.token})
  )
  mockCheckExtraPhoneNumberExists.mockReturnValueOnce(
    Effect.succeed({exists: true})
  )
  const verificationId = Schema.decodeSync(PhoneNumberVerificationId)(1)

  const verified = await Effect.runPromise(
    store.set(verifyPhoneNumberToAddActionAtom, {
      phoneNumber: numberToAdd.phoneNumber,
      verificationId,
      code: '123456',
    })
  )

  expect(mockVerifyExtraPhoneNumber).toHaveBeenCalledWith({
    id: verificationId,
    code: '123456',
  })
  expect(mockCheckExtraPhoneNumberExists).toHaveBeenCalledWith({
    token: numberToAdd.token,
    notifyExistingUserAboutLogin: true,
  })
  expect(verified).toEqual({...numberToAdd, hasExistingVexlAccount: true})
  expect(store.get(sessionDataOrDummyAtom)).toBe(dummySession)
})
