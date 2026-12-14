import {SqlClient} from '@effect/sql'
import {generatePrivateKey} from '@vexl-next/cryptography/src/KeyHolder'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {HashedPhoneNumber} from '@vexl-next/domain/src/general/HashedPhoneNumber.brand'
import {
  generateLoginSessionId,
  type LoginSessionId,
} from '@vexl-next/domain/src/general/LoginSessionId.brand'
import {VexlNotificationToken} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {
  UnixMilliseconds,
  unixMillisecondsNow,
} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {
  ecdsaSignE,
  type CryptoError,
} from '@vexl-next/generic-utils/src/effect-helpers/crypto'
import {
  InvalidLoginSessionProofError,
  LoggedInOnAnotherDeviceError,
  loginSessionProofMessage,
  UserNotFoundError,
  type LoginSessionProof,
} from '@vexl-next/rest-api/src/services/contact/contracts'
import {hashPhoneNumber} from '@vexl-next/server-utils/src/generateUserAuthData'
import {
  RedisError,
  RedisService,
} from '@vexl-next/server-utils/src/RedisService'
import {createDummyAuthHeadersForUser} from '@vexl-next/server-utils/src/tests/createDummyAuthHeaders'
import {expectErrorResponse} from '@vexl-next/server-utils/src/tests/expectErrorResponse'
import {mockedReportMetric} from '@vexl-next/server-utils/src/tests/mockedMetricsClientService'
import {setAuthHeaders} from '@vexl-next/server-utils/src/tests/nodeTestingApp'
import {Effect, Either, Option, pipe, Schema} from 'effect'
import {useUpLoginSessionProof} from '../../../routes/user/utils/ensureLoginSessionProof'
import {serverHashPhoneNumber} from '../../../utils/serverHashContact'
import {
  clearEnqueuedNotifications,
  getEnqueuedNotifications,
} from '../../utils/mockEnqueueUserNotification'
import {NodeTestingApp} from '../../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../../utils/runPromiseInMockedEnvironment'
import {makeTestCommonAndSecurityHeaders} from '../contacts/utils'

type KeyPair = ReturnType<typeof generatePrivateKey>

const phoneNumber = Schema.decodeSync(E164PhoneNumber)('+420733333399')
const oldDeviceToken = Schema.decodeSync(VexlNotificationToken)('vexl_nt_old')
const newDeviceToken = Schema.decodeSync(VexlNotificationToken)('vexl_nt_new')

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
const loginAs = (keys: KeyPair) =>
  Effect.gen(function* () {
    const authHeaders = yield* createDummyAuthHeadersForUser({
      phoneNumber,
      publicKey: keys.publicKeyPemBase64,
    })
    yield* setAuthHeaders(authHeaders)
    return makeTestCommonAndSecurityHeaders(authHeaders)
  })

type ProofOf = (
  loginSessionId: LoginSessionId
) => Effect.Effect<LoginSessionProof | undefined, CryptoError>

const signedBy =
  (keys: KeyPair, signedAt = unixMillisecondsNow()): ProofOf =>
  (loginSessionId) =>
    ecdsaSignE(keys.privateKeyPemBase64)(
      loginSessionProofMessage({loginSessionId, signedAt})
    ).pipe(Effect.map((signature) => ({signedAt, signature})))

const proofFor = (
  loginSessionId: LoginSessionId | undefined,
  proofOf: ProofOf
): Effect.Effect<LoginSessionProof | undefined, CryptoError> =>
  loginSessionId === undefined
    ? Effect.succeed(undefined)
    : proofOf(loginSessionId)

/* eslint-disable @typescript-eslint/explicit-function-return-type */
const createUserEither = (
  keys: KeyPair,
  loginSessionId?: LoginSessionId,
  proofOf: ProofOf = signedBy(keys)
) =>
  Effect.gen(function* () {
    const app = yield* NodeTestingApp
    const headers = yield* loginAs(keys)
    const loginSessionProof = yield* proofFor(loginSessionId, proofOf)
    return yield* pipe(
      app.User.createUser({
        payload: {
          vexlNotificationToken: Option.some(oldDeviceToken),
          publicKeyV2: Option.none(),
          loginSessionId,
          loginSessionProof,
        },
        headers,
      }),
      Effect.as(headers),
      Effect.either
    )
  })
/* eslint-enable @typescript-eslint/explicit-function-return-type */

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
const createUser = (keys: KeyPair, loginSessionId?: LoginSessionId) =>
  Effect.flatten(createUserEither(keys, loginSessionId))

/* eslint-disable @typescript-eslint/explicit-function-return-type */
const refreshUser = (
  keys: KeyPair,
  loginSessionId?: LoginSessionId,
  proofOf: ProofOf = signedBy(keys)
) =>
  Effect.gen(function* () {
    const app = yield* NodeTestingApp
    const loginSessionProof = yield* proofFor(loginSessionId, proofOf)
    return yield* pipe(
      app.User.refreshUser({
        payload: {
          offersAlive: true,
          analyticsConsent: false,
          vexlNotificationToken: Option.none(),
          loginSessionId,
          loginSessionProof,
        },
        headers: yield* loginAs(keys),
      }),
      Effect.either
    )
  })
/* eslint-enable @typescript-eslint/explicit-function-return-type */

/* eslint-disable @typescript-eslint/explicit-function-return-type */
const restoreUser = (
  keys: KeyPair,
  loginSessionId: LoginSessionId,
  proofOf: ProofOf = signedBy(keys)
) =>
  Effect.gen(function* () {
    const app = yield* NodeTestingApp
    const loginSessionProof = yield* proofOf(loginSessionId)
    if (!loginSessionProof)
      return yield* Effect.dieMessage('restoreUser needs a proof')
    return yield* pipe(
      app.User.restoreUser({
        payload: {
          loginSessionId,
          loginSessionProof,
          vexlNotificationToken: Option.some(newDeviceToken),
        },
        headers: yield* loginAs(keys),
      }),
      Effect.either
    )
  })
/* eslint-enable @typescript-eslint/explicit-function-return-type */

const findUserRow = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const serverHash = yield* pipe(
    hashPhoneNumber(phoneNumber),
    Effect.flatMap(serverHashPhoneNumber)
  )
  const rows = yield* sql`
    SELECT
      *
    FROM
      users
    WHERE
      hash = ${serverHash}
  `
  return {row: rows[0], serverHash}
})

describe('Login session and restore user', () => {
  afterEach(async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        yield* sql`DELETE FROM user_contact`
        yield* sql`DELETE FROM users`
      })
    )
  })

  it('Stores login session id on createUser', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const loginSessionId = generateLoginSessionId()
        yield* createUser(generatePrivateKey(), loginSessionId)

        const {row} = yield* findUserRow
        expect(row).toHaveProperty('loginSessionId', loginSessionId)
      })
    )
  })

  it('Fails refresh with LoggedInOnAnotherDeviceError when the login session differs', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const keys = generatePrivateKey()
        const loginSessionId = generateLoginSessionId()
        yield* createUser(keys, loginSessionId)

        const sameSession = yield* refreshUser(keys, loginSessionId)
        expect(sameSession._tag).toBe('Right')

        const withoutSession = yield* refreshUser(keys)
        expect(withoutSession._tag).toBe('Right')

        const otherSession = yield* refreshUser(keys, generateLoginSessionId())
        expectErrorResponse(LoggedInOnAnotherDeviceError)(otherSession)
      })
    )
  })

  it('Adopts the login session sent by a user created without one', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const keys = generatePrivateKey()
        const loginSessionId = generateLoginSessionId()
        yield* createUser(keys)

        const adopted = yield* refreshUser(keys, loginSessionId)
        expect(adopted._tag).toBe('Right')
        const {row} = yield* findUserRow
        expect(row).toHaveProperty('loginSessionId', loginSessionId)

        const otherSession = yield* refreshUser(keys, generateLoginSessionId())
        expectErrorResponse(LoggedInOnAnotherDeviceError)(otherSession)
      })
    )
  })

  it('Restores user without touching contacts and kicks out the old device', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const sql = yield* SqlClient.SqlClient
        const keys = generatePrivateKey()
        const oldDeviceSession = generateLoginSessionId()
        const headers = yield* createUser(keys, oldDeviceSession)
        yield* app.Contact.importContacts({
          payload: {
            contacts: [Schema.decodeSync(HashedPhoneNumber)('someHash')],
            replace: true,
          },
          headers,
        })

        const newDeviceSession = generateLoginSessionId()
        const restored = yield* restoreUser(keys, newDeviceSession)
        expect(restored._tag).toBe('Right')

        const {row, serverHash} = yield* findUserRow
        expect(row).toHaveProperty('publicKey', keys.publicKeyPemBase64)
        expect(row).toHaveProperty('loginSessionId', newDeviceSession)
        expect(row).toHaveProperty('vexlNotificationToken', newDeviceToken)

        const contacts = yield* sql`
          SELECT
            *
          FROM
            user_contact
          WHERE
            hash_from = ${serverHash}
        `
        expect(contacts).toHaveLength(1)

        const oldDeviceRefresh = yield* refreshUser(keys, oldDeviceSession)
        expectErrorResponse(LoggedInOnAnotherDeviceError)(oldDeviceRefresh)

        const newDeviceRefresh = yield* refreshUser(keys, newDeviceSession)
        expect(newDeviceRefresh._tag).toBe('Right')
      })
    )
  })

  it('Keeps the stored analytics consent on restore', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const keys = generatePrivateKey()
        yield* createUser(keys, generateLoginSessionId())
        const {serverHash} = yield* findUserRow
        yield* sql`
          UPDATE users
          SET
            analytics_consent = TRUE
          WHERE
            hash = ${serverHash}
        `

        const restored = yield* restoreUser(keys, generateLoginSessionId())
        expect(restored._tag).toBe('Right')

        const {row} = yield* findUserRow
        expect(row).toHaveProperty('analyticsConsent', true)
      })
    )
  })

  it('Notifies contacts when an inactive user restores', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const sql = yield* SqlClient.SqlClient
        const contactPhoneNumber =
          Schema.decodeSync(E164PhoneNumber)('+420733333398')
        const contactToken = Schema.decodeSync(VexlNotificationToken)(
          'vexl_nt_restore_contact'
        )
        const contactAuthHeaders = yield* createDummyAuthHeadersForUser({
          phoneNumber: contactPhoneNumber,
          publicKey: generatePrivateKey().publicKeyPemBase64,
        })
        const contactHeaders =
          makeTestCommonAndSecurityHeaders(contactAuthHeaders)
        yield* setAuthHeaders(contactAuthHeaders)
        yield* app.User.createUser({
          payload: {
            vexlNotificationToken: Option.some(contactToken),
            publicKeyV2: Option.none(),
          },
          headers: contactHeaders,
        })
        yield* app.Contact.importContacts({
          payload: {
            contacts: [yield* hashPhoneNumber(phoneNumber)],
            replace: true,
          },
          headers: contactHeaders,
        })

        const keys = generatePrivateKey()
        const headers = yield* createUser(keys, generateLoginSessionId())
        yield* app.Contact.importContacts({
          payload: {
            contacts: [yield* hashPhoneNumber(contactPhoneNumber)],
            replace: true,
          },
          headers,
        })
        yield* sql`
          UPDATE users
          SET
            refreshed_at = CURRENT_DATE - 180
          WHERE
            public_key = ${keys.publicKeyPemBase64}
        `

        yield* clearEnqueuedNotifications
        mockedReportMetric.mockClear()
        const restored = yield* restoreUser(keys, generateLoginSessionId())
        expect(restored._tag).toBe('Right')
        yield* Effect.sleep(200)

        expect(mockedReportMetric).toHaveBeenCalledWith(
          expect.objectContaining({name: 'USER_REACTIVATED'})
        )
        const notifications = yield* getEnqueuedNotifications
        expect(
          notifications.filter(
            (one) =>
              one.task._tag === 'NewUserNotificationMqEntry' &&
              one.task.token === contactToken
          )
        ).not.toHaveLength(0)
      })
    )
  })

  it('Fails restore with UserNotFoundError when the account was replaced by another login', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const backedUpKeys = generatePrivateKey()
        yield* createUser(backedUpKeys)
        yield* createUser(generatePrivateKey())

        const restored = yield* restoreUser(
          backedUpKeys,
          generateLoginSessionId()
        )
        expectErrorResponse(UserNotFoundError)(restored)
      })
    )
  })
})

describe('Login session proof', () => {
  afterEach(async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        yield* sql`DELETE FROM user_contact`
        yield* sql`DELETE FROM users`
      })
    )
  })

  const hoursAgo = (hours: number): UnixMilliseconds =>
    Schema.decodeSync(UnixMilliseconds)(
      unixMillisecondsNow() - hours * 60 * 60 * 1000
    )
  const noProof: ProofOf = () => Effect.succeed(undefined)

  it.each([
    ['missing', (): ProofOf => noProof],
    ['by another key', (): ProofOf => signedBy(generatePrivateKey())],
    ['stale', (keys: KeyPair): ProofOf => signedBy(keys, hoursAgo(25))],
  ])(
    'Rejects a login session id with a %s proof on createUser and refreshUser',
    async (_, proofOf) => {
      await runPromiseInMockedEnvironment(
        Effect.gen(function* () {
          const keys = generatePrivateKey()
          const loginSessionId = generateLoginSessionId()

          const created = yield* createUserEither(
            keys,
            loginSessionId,
            proofOf(keys)
          )
          expectErrorResponse(InvalidLoginSessionProofError)(created)

          yield* createUser(keys)
          const refreshed = yield* refreshUser(
            keys,
            loginSessionId,
            proofOf(keys)
          )
          expectErrorResponse(InvalidLoginSessionProofError)(refreshed)
          const {row} = yield* findUserRow
          expect(row).toHaveProperty('loginSessionId', null)
        })
      )
    }
  )

  it.each([
    ['by another key', (): ProofOf => signedBy(generatePrivateKey())],
    ['stale', (keys: KeyPair): ProofOf => signedBy(keys, hoursAgo(25))],
  ])(
    'Rejects restoreUser with a proof %s and keeps the old login session',
    async (_, proofOf) => {
      await runPromiseInMockedEnvironment(
        Effect.gen(function* () {
          const keys = generatePrivateKey()
          const oldDeviceSession = generateLoginSessionId()
          yield* createUser(keys, oldDeviceSession)

          const restored = yield* restoreUser(
            keys,
            generateLoginSessionId(),
            proofOf(keys)
          )
          expectErrorResponse(InvalidLoginSessionProofError)(restored)
          const {row} = yield* findUserRow
          expect(row).toHaveProperty('loginSessionId', oldDeviceSession)
        })
      )
    }
  )

  const captured =
    (proof: LoginSessionProof): ProofOf =>
    () =>
      Effect.succeed(proof)
  const signNow = (
    keys: KeyPair,
    loginSessionId: LoginSessionId
  ): Effect.Effect<LoginSessionProof, CryptoError> =>
    signedBy(keys)(loginSessionId).pipe(
      Effect.flatMap(Effect.fromNullable),
      Effect.orDie
    )

  it('Rejects a proof replayed to restoreUser after another device restored', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const keys = generatePrivateKey()
        const deviceASession = generateLoginSessionId()
        yield* createUser(keys, deviceASession)
        const deviceAProof = yield* signNow(keys, deviceASession)
        const refreshed = yield* refreshUser(
          keys,
          deviceASession,
          captured(deviceAProof)
        )
        expect(refreshed._tag).toBe('Right')

        const deviceBSession = generateLoginSessionId()
        const restored = yield* restoreUser(keys, deviceBSession)
        expect(restored._tag).toBe('Right')

        const replayed = yield* restoreUser(
          keys,
          deviceASession,
          captured(deviceAProof)
        )
        expectErrorResponse(InvalidLoginSessionProofError)(replayed)
        const {row} = yield* findUserRow
        expect(row).toHaveProperty('loginSessionId', deviceBSession)
      })
    )
  })

  it('Rejects a proof from a refresh kicked out by another device', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const keys = generatePrivateKey()
        const deviceASession = generateLoginSessionId()
        yield* createUser(keys, deviceASession)

        const deviceBSession = generateLoginSessionId()
        const restored = yield* restoreUser(keys, deviceBSession)
        expect(restored._tag).toBe('Right')

        const deviceAProof = yield* signNow(keys, deviceASession)
        const kickedOut = yield* refreshUser(
          keys,
          deviceASession,
          captured(deviceAProof)
        )
        expectErrorResponse(LoggedInOnAnotherDeviceError)(kickedOut)

        const replayed = yield* restoreUser(
          keys,
          deviceASession,
          captured(deviceAProof)
        )
        expectErrorResponse(InvalidLoginSessionProofError)(replayed)
        const {row} = yield* findUserRow
        expect(row).toHaveProperty('loginSessionId', deviceBSession)
      })
    )
  })

  it('Fails a matching refresh when its proof cannot be used up', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const keys = generatePrivateKey()
        const session = generateLoginSessionId()
        const redis = yield* RedisService

        const result = yield* useUpLoginSessionProof({
          publicKey: keys.publicKeyPemBase64,
          loginSessionId: session,
          loginSessionProof: yield* signNow(keys, session),
        }).pipe(
          Effect.provideService(RedisService, {
            ...redis,
            setIfNotExists: () => () =>
              Effect.fail(new RedisError({cause: 'down'})),
          }),
          Effect.either
        )

        expect(result).toEqual(Either.left(expect.any(UnexpectedServerError)))
      })
    )
  })

  it('Accepts a proof only once on the same route', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const keys = generatePrivateKey()
        yield* createUser(keys, generateLoginSessionId())
        const restoredSession = generateLoginSessionId()
        const proof = yield* signNow(keys, restoredSession)

        const first = yield* restoreUser(keys, restoredSession, captured(proof))
        expect(first._tag).toBe('Right')
        const second = yield* restoreUser(
          keys,
          restoredSession,
          captured(proof)
        )
        expectErrorResponse(InvalidLoginSessionProofError)(second)
      })
    )
  })

  it('Rejects a replayed proof adopting a login session on a row without one', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const keys = generatePrivateKey()
        yield* createUser(keys)
        const loginSessionId = generateLoginSessionId()
        const proof = yield* signNow(keys, loginSessionId)
        const adopted = yield* refreshUser(
          keys,
          loginSessionId,
          captured(proof)
        )
        expect(adopted._tag).toBe('Right')
        // As after a later login of a client without login sessions
        yield* sql`
          UPDATE users
          SET
            login_session_id = NULL
        `

        const replayed = yield* refreshUser(
          keys,
          loginSessionId,
          captured(proof)
        )
        expectErrorResponse(InvalidLoginSessionProofError)(replayed)
        const {row} = yield* findUserRow
        expect(row).toHaveProperty('loginSessionId', null)
      })
    )
  })

  it('Accepts proofs from a phone whose clock is two hours off', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const keys = generatePrivateKey()
        const created = yield* createUserEither(
          keys,
          generateLoginSessionId(),
          signedBy(keys, hoursAgo(2))
        )
        expect(created._tag).toBe('Right')

        const restored = yield* restoreUser(
          keys,
          generateLoginSessionId(),
          signedBy(keys, hoursAgo(-2))
        )
        expect(restored._tag).toBe('Right')
      })
    )
  })

  it.each([
    ['stale', (keys: KeyPair): ProofOf => signedBy(keys, hoursAgo(25))],
    ['by another key', (): ProofOf => signedBy(generatePrivateKey())],
  ])(
    'Refreshes a user keeping its login session even with a %s proof',
    async (_, proofOf) => {
      await runPromiseInMockedEnvironment(
        Effect.gen(function* () {
          const keys = generatePrivateKey()
          const loginSessionId = generateLoginSessionId()
          yield* createUser(keys, loginSessionId)

          const refreshed = yield* refreshUser(
            keys,
            loginSessionId,
            proofOf(keys)
          )
          expect(refreshed._tag).toBe('Right')
          const {row} = yield* findUserRow
          expect(row).toHaveProperty('loginSessionId', loginSessionId)
        })
      )
    }
  )

  it('Keeps old clients without a login session id working without a proof', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const keys = generatePrivateKey()
        const created = yield* createUserEither(keys, undefined, noProof)
        expect(created._tag).toBe('Right')

        const refreshed = yield* refreshUser(keys, undefined, noProof)
        expect(refreshed._tag).toBe('Right')
      })
    )
  })
})
