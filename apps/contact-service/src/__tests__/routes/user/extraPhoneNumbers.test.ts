import {SqlClient} from '@effect/sql'
import {
  ShortLivedTokenForAddingExtraPhoneNumber,
  ShortLivedTokenForAddingExtraPhoneNumberEncodedPayload,
  type ShortLivedTokenForAddingExtraPhoneNumberPayload,
} from '@vexl-next/domain/src/general/ShortLivedTokenForAddingExtraPhoneNumber'
import {
  BadShortLivedTokenForErasingUserOnContactServiceError,
  ShortLivedTokenForErasingUserOnContactService,
} from '@vexl-next/domain/src/general/ShortLivedTokenForErasingUserOnContactService'
import {unixMillisecondsFromNow} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {
  InvalidExtraPhoneNumberProofError,
  MAX_PHONE_NUMBERS_PER_ACCOUNT,
  PhoneNumberLimitReachedError,
  UserNotFoundError,
} from '@vexl-next/rest-api/src/services/contact/contracts'
import {ServerCrypto} from '@vexl-next/server-utils/src/ServerCrypto'
import {createShortLivedTokenForErasingUser} from '@vexl-next/server-utils/src/shortLivedTokenForErasingUserUtils'
import {expectErrorResponse} from '@vexl-next/server-utils/src/tests/expectErrorResponse'
import {setAuthHeaders} from '@vexl-next/server-utils/src/tests/nodeTestingApp'
import {Array, Deferred, Effect, Fiber, Option, Schedule, Schema} from 'effect'
import {
  addExtraNumber,
  addExtraNumberWithToken,
  checkExtraNumberExists,
  checkExtraNumbers,
  extraNumberToken,
  fetchAllContacts,
  findExtraNumbersInDb,
  generatePublicKeyV2,
  makeV2Headers,
  removeExtraNumber,
  restoreAccount,
  serverHashesOf,
} from '../../utils/extraPhoneNumbers'
import {
  clearEnqueuedNotifications,
  getEnqueuedNotifications,
} from '../../utils/mockEnqueueUserNotification'
import {NodeTestingApp} from '../../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../../utils/runPromiseInMockedEnvironment'
import {
  createAndImportUsersFromNetwork,
  createUserOnNetwork,
  generateKeysAndHasheForNumber,
  makeTestCommonAndSecurityHeaders,
  type DummyUser,
} from '../contacts/utils'

const numbers = (
  prefix: string,
  count: number
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.all(
    Array.makeBy(count, (i) =>
      generateKeysAndHasheForNumber(
        `+420${prefix}${String(i).padStart(3, '0')}`
      )
    )
  )

const encryptTokenPayload = (
  payload: ShortLivedTokenForAddingExtraPhoneNumberPayload
): Effect.Effect<
  ShortLivedTokenForAddingExtraPhoneNumber,
  unknown,
  ServerCrypto
> =>
  Effect.gen(function* (_) {
    const crypto = yield* _(ServerCrypto)
    const encodedPayload = yield* _(
      Schema.encode(ShortLivedTokenForAddingExtraPhoneNumberEncodedPayload)(
        payload
      )
    )
    const signature = yield* _(crypto.cryptoBoxSign(encodedPayload))
    return yield* _(
      Schema.decode(ShortLivedTokenForAddingExtraPhoneNumber)(
        `${encodedPayload}.${signature}`
      )
    )
  })

const countRows = <E, R>(
  query: Effect.Effect<ReadonlyArray<{count: unknown}>, E, R>
): Effect.Effect<number, E, R> =>
  Effect.map(query, (rows) => Number(rows[0]?.count))

const findUserRows = (
  user: DummyUser
): Effect.Effect<number, unknown, SqlClient.SqlClient> =>
  Effect.flatMap(SqlClient.SqlClient, (sql) =>
    countRows(sql<{count: unknown}>`
      SELECT
        count(*) AS COUNT
      FROM
        users
      WHERE
        hash = ${user.serverHashedNumber}
    `)
  )

const countContactsFrom = (
  hashFrom: string
): Effect.Effect<number, unknown, SqlClient.SqlClient> =>
  Effect.flatMap(SqlClient.SqlClient, (sql) =>
    countRows(sql<{count: unknown}>`
      SELECT
        count(*) AS COUNT
      FROM
        user_contact
      WHERE
        hash_from = ${hashFrom}
    `)
  )

describe('Add extra phone number', () => {
  it('Attaches a verified number to the account', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, extra] = yield* _(numbers('734100', 2))
        yield* _(createUserOnNetwork(me))

        yield* _(addExtraNumber(me, extra))

        expect(yield* _(findExtraNumbersInDb(me))).toEqual(
          serverHashesOf([extra])
        )
        expect(yield* _(checkExtraNumbers(me, [extra]))).toEqual([
          extra.hashedNumber,
        ])
        // Never a second users row for the account
        expect(yield* _(findUserRows(extra))).toBe(0)
      })
    )
  })

  it('Rejects an expired token', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, extra] = yield* _(numbers('734101', 2))
        yield* _(createUserOnNetwork(me))

        const publicKeyV2 = yield* _(generatePublicKeyV2)
        const token = yield* _(
          encryptTokenPayload({
            purpose: 'addExtraPhoneNumber',
            phoneNumberHash: extra.hashedNumber,
            publicKeyV2,
            expiresAt: unixMillisecondsFromNow(-1000),
          })
        )

        expectErrorResponse(InvalidExtraPhoneNumberProofError)(
          yield* _(
            addExtraNumberWithToken(me, token, Option.some(publicKeyV2)),
            Effect.either
          )
        )
        expect(yield* _(findExtraNumbersInDb(me))).toEqual([])
      })
    )
  })

  it('Rejects a token issued for a different publicKeyV2', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, extra] = yield* _(numbers('734102', 2))
        yield* _(createUserOnNetwork(me))

        const token = yield* _(
          extraNumberToken(extra, yield* _(generatePublicKeyV2))
        )

        expectErrorResponse(InvalidExtraPhoneNumberProofError)(
          yield* _(
            addExtraNumberWithToken(
              me,
              token,
              Option.some(yield* _(generatePublicKeyV2))
            ),
            Effect.either
          )
        )
        expect(yield* _(findExtraNumbersInDb(me))).toEqual([])
      })
    )
  })

  it('Rejects a token for erasing a user', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, extra] = yield* _(numbers('734104', 2))
        yield* _(createUserOnNetwork(me))

        const eraseToken = yield* _(
          createShortLivedTokenForErasingUser(extra.hashedNumber)
        )

        expectErrorResponse(InvalidExtraPhoneNumberProofError)(
          yield* _(
            addExtraNumberWithToken(
              me,
              Schema.decodeSync(ShortLivedTokenForAddingExtraPhoneNumber)(
                eraseToken
              ),
              Option.some(yield* _(generatePublicKeyV2))
            ),
            Effect.either
          )
        )
        expect(yield* _(findExtraNumbersInDb(me))).toEqual([])
      })
    )
  })

  it('Rejects a caller without publicKeyV2', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, extra] = yield* _(numbers('734105', 2))
        yield* _(createUserOnNetwork(me))

        const token = yield* _(
          extraNumberToken(extra, yield* _(generatePublicKeyV2))
        )

        expectErrorResponse(InvalidExtraPhoneNumberProofError)(
          yield* _(
            addExtraNumberWithToken(me, token, Option.none()),
            Effect.either
          )
        )
        expect(yield* _(findExtraNumbersInDb(me))).toEqual([])
      })
    )
  })

  it('Limits the number of phone numbers per account', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, ...extras] = yield* _(
          numbers('734103', MAX_PHONE_NUMBERS_PER_ACCOUNT + 1)
        )
        const allowed = Array.take(extras, MAX_PHONE_NUMBERS_PER_ACCOUNT - 1)
        const overLimit = extras[MAX_PHONE_NUMBERS_PER_ACCOUNT - 1]
        yield* _(createUserOnNetwork(me))

        yield* _(Effect.forEach(allowed, (one) => addExtraNumber(me, one)))
        const result = yield* _(addExtraNumber(me, overLimit), Effect.either)

        expectErrorResponse(PhoneNumberLimitReachedError)(result)
        expect(yield* _(findExtraNumbersInDb(me))).toEqual(
          serverHashesOf(allowed)
        )
        // A number already attached can still be re-added at the limit
        yield* _(addExtraNumber(me, allowed[0]))
      })
    )
  })

  it('Succeeds without changes when re-adding an attached number or the main number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, extra] = yield* _(numbers('734104', 2))
        yield* _(createUserOnNetwork(me))

        yield* _(addExtraNumber(me, extra))
        yield* _(addExtraNumber(me, extra))
        yield* _(addExtraNumber(me, me))

        expect(yield* _(findExtraNumbersInDb(me))).toEqual(
          serverHashesOf([extra])
        )
        expect(yield* _(findUserRows(me))).toBe(1)
      })
    )
  })

  it('Removes the account that had the number as its main number, with its contacts', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, previousOwner, friend] = yield* _(numbers('734105', 3))
        yield* _(createUserOnNetwork(me))
        yield* _(createAndImportUsersFromNetwork(previousOwner, [me, friend]))
        expect(
          yield* _(countContactsFrom(previousOwner.serverHashedNumber))
        ).toBe(2)

        yield* _(addExtraNumber(me, previousOwner))

        expect(yield* _(findUserRows(previousOwner))).toBe(0)
        expect(
          yield* _(countContactsFrom(previousOwner.serverHashedNumber))
        ).toBe(0)
        expect(yield* _(findExtraNumbersInDb(me))).toEqual(
          serverHashesOf([previousOwner])
        )
      })
    )
  })

  it('Moves the number from the account that had it as an extra number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, previousOwner, extra] = yield* _(numbers('734106', 3))
        yield* _(createUserOnNetwork(me))
        yield* _(createUserOnNetwork(previousOwner))
        yield* _(addExtraNumber(previousOwner, extra))

        yield* _(addExtraNumber(me, extra))

        expect(yield* _(findExtraNumbersInDb(me))).toEqual(
          serverHashesOf([extra])
        )
        expect(yield* _(findExtraNumbersInDb(previousOwner))).toEqual([])
        expect(yield* _(checkExtraNumbers(previousOwner, [extra]))).toEqual([])
        expect(yield* _(findUserRows(previousOwner))).toBe(1)
      })
    )
  })

  it('Drops my own contact pointing at the new number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, extra, friend] = yield* _(numbers('734107', 3))
        yield* _(createAndImportUsersFromNetwork(me, [extra, friend]))
        expect(yield* _(countContactsFrom(me.serverHashedNumber))).toBe(2)

        yield* _(addExtraNumber(me, extra))

        expect(yield* _(countContactsFrom(me.serverHashedNumber))).toBe(1)
        expect(yield* _(fetchAllContacts(me, 'FIRST'))).toEqual([])
      })
    )
  })

  it('Fails when the caller has no account', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [notRegistered, extra] = yield* _(numbers('734108', 2))

        const result = yield* _(
          addExtraNumber(notRegistered, extra),
          Effect.either
        )

        expectErrorResponse(UserNotFoundError)(result)
        expect(yield* _(findExtraNumbersInDb(notRegistered))).toEqual([])
      })
    )
  })
})

describe('Check whether an extra phone number exists', () => {
  const loginNotifications = Effect.map(getEnqueuedNotifications, (all) =>
    Array.filterMap(all, (one) =>
      one.task._tag === 'UserLoginOnDifferentDeviceNotificationMqEntry'
        ? Option.some(one.task.token)
        : Option.none()
    )
  )

  it('Reports and notifies the account with the number as its main number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, owner] = yield* _(numbers('734140', 2))
        yield* _(createUserOnNetwork(me))
        yield* _(createUserOnNetwork(owner))
        yield* _(clearEnqueuedNotifications)

        expect(yield* _(checkExtraNumberExists(me, owner))).toEqual({
          exists: true,
        })
        expect(yield* _(loginNotifications)).toEqual([
          Option.getOrThrow(owner.vexlNotificationToken),
        ])
      })
    )
  })

  it('Reports and notifies the account with the number as its extra number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, owner, extra] = yield* _(numbers('734141', 3))
        yield* _(createUserOnNetwork(me))
        yield* _(createUserOnNetwork(owner))
        yield* _(addExtraNumber(owner, extra))
        yield* _(clearEnqueuedNotifications)

        expect(yield* _(checkExtraNumberExists(me, extra))).toEqual({
          exists: true,
        })
        expect(yield* _(loginNotifications)).toEqual([
          Option.getOrThrow(owner.vexlNotificationToken),
        ])
      })
    )
  })

  it('Does not report a number of my own account', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, extra] = yield* _(numbers('734142', 2))
        yield* _(createUserOnNetwork(me))
        yield* _(addExtraNumber(me, extra))
        yield* _(clearEnqueuedNotifications)

        expect(yield* _(checkExtraNumberExists(me, extra))).toEqual({
          exists: false,
        })
        expect(yield* _(checkExtraNumberExists(me, me))).toEqual({
          exists: false,
        })
        expect(yield* _(loginNotifications)).toEqual([])
      })
    )
  })

  it('Does not report a free number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, free] = yield* _(numbers('734143', 2))
        yield* _(createUserOnNetwork(me))
        yield* _(clearEnqueuedNotifications)

        expect(yield* _(checkExtraNumberExists(me, free))).toEqual({
          exists: false,
        })
        expect(yield* _(loginNotifications)).toEqual([])
      })
    )
  })

  it('Rejects an invalid or expired token', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const app = yield* _(NodeTestingApp)
        const [me, owner] = yield* _(numbers('734144', 2))
        yield* _(createUserOnNetwork(me))
        yield* _(createUserOnNetwork(owner))

        const publicKeyV2 = yield* _(generatePublicKeyV2)
        const headers = yield* _(makeV2Headers(me, publicKeyV2))
        const expiredToken = yield* _(
          encryptTokenPayload({
            purpose: 'addExtraPhoneNumber',
            phoneNumberHash: owner.hashedNumber,
            publicKeyV2,
            expiresAt: unixMillisecondsFromNow(-1000),
          })
        )
        const otherKeyToken = yield* _(
          extraNumberToken(owner, yield* _(generatePublicKeyV2))
        )

        yield* _(setAuthHeaders(me.authHeaders))
        for (const token of [
          expiredToken,
          otherKeyToken,
          Schema.decodeSync(ShortLivedTokenForAddingExtraPhoneNumber)('bad'),
        ]) {
          expectErrorResponse(InvalidExtraPhoneNumberProofError)(
            yield* _(
              app.User.checkExtraPhoneNumberExists({
                payload: {token, notifyExistingUserAboutLogin: true},
                headers,
              }),
              Effect.either
            )
          )
        }
      })
    )
  })
})

describe('Remove and check extra phone numbers', () => {
  it('Removes an attached number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, extra, other] = yield* _(numbers('734110', 3))
        yield* _(createUserOnNetwork(me))
        yield* _(addExtraNumber(me, extra))
        yield* _(addExtraNumber(me, other))

        yield* _(removeExtraNumber(me, extra))
        // Idempotent
        yield* _(removeExtraNumber(me, extra))

        expect(yield* _(checkExtraNumbers(me, [extra, other]))).toEqual([
          other.hashedNumber,
        ])
      })
    )
  })

  it('Does not remove a number attached to another account', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, owner, extra] = yield* _(numbers('734111', 3))
        yield* _(createUserOnNetwork(me))
        yield* _(createUserOnNetwork(owner))
        yield* _(addExtraNumber(owner, extra))

        yield* _(removeExtraNumber(me, extra))

        expect(yield* _(checkExtraNumbers(owner, [extra]))).toEqual([
          extra.hashedNumber,
        ])
        expect(yield* _(checkExtraNumbers(me, [extra]))).toEqual([])
      })
    )
  })

  it('Stops listing a number someone logged in with', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, extra] = yield* _(numbers('734112', 2))
        yield* _(createUserOnNetwork(me))
        yield* _(addExtraNumber(me, extra))

        yield* _(createUserOnNetwork(extra))

        expect(yield* _(checkExtraNumbers(me, [extra]))).toEqual([])
        expect(yield* _(findExtraNumbersInDb(me))).toEqual([])
        expect(yield* _(findUserRows(extra))).toBe(1)
      })
    )
  })

  it('Fails for a caller without an account', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [notRegistered, extra] = yield* _(numbers('734113', 2))

        expectErrorResponse(UserNotFoundError)(
          yield* _(checkExtraNumbers(notRegistered, [extra]), Effect.either)
        )
        expectErrorResponse(UserNotFoundError)(
          yield* _(removeExtraNumber(notRegistered, extra), Effect.either)
        )
      })
    )
  })
})

describe('Removing the account removes its extra numbers', () => {
  it('On deleteUser', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const app = yield* _(NodeTestingApp)
        const [me, extra] = yield* _(numbers('734120', 2))
        yield* _(createUserOnNetwork(me))
        yield* _(addExtraNumber(me, extra))

        yield* _(setAuthHeaders(me.authHeaders))
        yield* _(
          app.User.deleteUser({
            headers: makeTestCommonAndSecurityHeaders(me.authHeaders),
          })
        )

        const sql = yield* _(SqlClient.SqlClient)
        expect(
          yield* _(
            countRows(sql<{count: unknown}>`
              SELECT
                count(*) AS COUNT
              FROM
                user_extra_number
              WHERE
                hash = ${extra.serverHashedNumber}
            `)
          )
        ).toBe(0)
      })
    )
  })

  it('On a login that takes over the main number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, extra] = yield* _(numbers('734121', 2))
        yield* _(createUserOnNetwork(me))
        yield* _(addExtraNumber(me, extra))

        const [newOwner] = yield* _(numbers('734121', 1))
        yield* _(createUserOnNetwork(newOwner))

        expect(yield* _(findExtraNumbersInDb(me))).toEqual([])
        expect(yield* _(findExtraNumbersInDb(newOwner))).toEqual([])
      })
    )
  })
})

describe('Restoring the account from a backup', () => {
  // Backups hold only the main number
  it('Removes every extra number of the account', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const app = yield* _(NodeTestingApp)
        const [me, extra, otherExtra, friend] = yield* _(numbers('734140', 4))
        yield* _(createUserOnNetwork(me))
        yield* _(addExtraNumber(me, extra))
        yield* _(addExtraNumber(me, otherExtra))
        yield* _(createAndImportUsersFromNetwork(friend, [extra]))
        expect(yield* _(fetchAllContacts(friend, 'FIRST'))).toEqual([
          me.keys.publicKeyPemBase64,
        ])

        yield* _(restoreAccount(me))

        expect(yield* _(findExtraNumbersInDb(me))).toEqual([])
        expect(yield* _(checkExtraNumbers(me, [extra, otherExtra]))).toEqual([])
        yield* _(setAuthHeaders(extra.authHeaders))
        const {exists} = yield* _(
          app.User.checkUserExists({
            urlParams: {notifyExistingUserAboutLogin: false},
            headers: makeTestCommonAndSecurityHeaders(extra.authHeaders),
          })
        )
        expect(exists).toBe(false)
        expect(yield* _(fetchAllContacts(friend, 'FIRST'))).toEqual([])
      })
    )
  })

  it('Keeps extra numbers of other accounts, including one taken over', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, other, takenOver, othersExtra] = yield* _(
          numbers('734141', 4)
        )
        yield* _(createUserOnNetwork(me))
        yield* _(createUserOnNetwork(other))
        yield* _(addExtraNumber(me, takenOver))
        yield* _(addExtraNumber(other, takenOver))
        yield* _(addExtraNumber(other, othersExtra))

        yield* _(restoreAccount(me))

        expect(yield* _(findExtraNumbersInDb(other))).toEqual(
          serverHashesOf([takenOver, othersExtra])
        )
        expect(
          yield* _(checkExtraNumbers(other, [takenOver, othersExtra]))
        ).toEqual([takenOver.hashedNumber, othersExtra.hashedNumber])
      })
    )
  })

  it('Keeps the main number and contacts, and the number can be added again', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, extra, friend] = yield* _(numbers('734142', 3))
        yield* _(createUserOnNetwork(friend))
        yield* _(createAndImportUsersFromNetwork(me, [friend]))
        yield* _(addExtraNumber(me, extra))

        yield* _(restoreAccount(me))

        expect(yield* _(findUserRows(me))).toBe(1)
        expect(yield* _(countContactsFrom(me.serverHashedNumber))).toBe(1)
        expect(yield* _(fetchAllContacts(me, 'FIRST'))).toEqual([
          friend.keys.publicKeyPemBase64,
        ])

        yield* _(addExtraNumber(me, extra))

        expect(yield* _(findExtraNumbersInDb(me))).toEqual(
          serverHashesOf([extra])
        )
        expect(yield* _(checkExtraNumbers(me, [extra]))).toEqual([
          extra.hashedNumber,
        ])
      })
    )
  })
})

describe('Existing endpoints with an extra number', () => {
  it('checkUserExists reports the number and notifies the account', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const app = yield* _(NodeTestingApp)
        const [me, extra] = yield* _(numbers('734130', 2))
        yield* _(createUserOnNetwork(me))
        yield* _(addExtraNumber(me, extra))
        yield* _(clearEnqueuedNotifications)

        yield* _(setAuthHeaders(extra.authHeaders))
        const result = yield* _(
          app.User.checkUserExists({
            urlParams: {notifyExistingUserAboutLogin: true},
            headers: makeTestCommonAndSecurityHeaders(extra.authHeaders),
          })
        )

        expect(result.exists).toBe(true)
        const notifications = yield* _(getEnqueuedNotifications)
        expect(
          Array.map(notifications, (one) => [one.task._tag, one.task.token])
        ).toEqual([
          [
            'UserLoginOnDifferentDeviceNotificationMqEntry',
            Option.getOrThrow(me.vexlNotificationToken),
          ],
        ])
      })
    )
  })

  it('eraseUserFromNetwork detaches an extra number and keeps the account', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const app = yield* _(NodeTestingApp)
        const [me, extra, friend] = yield* _(numbers('734131', 3))
        yield* _(createAndImportUsersFromNetwork(me, [friend]))
        yield* _(addExtraNumber(me, extra))

        const token = yield* _(
          createShortLivedTokenForErasingUser(extra.hashedNumber)
        )
        yield* _(app.User.eraseUserFromNetwork({payload: {token}}))

        expect(yield* _(findExtraNumbersInDb(me))).toEqual([])
        expect(yield* _(findUserRows(me))).toBe(1)
        expect(yield* _(countContactsFrom(me.serverHashedNumber))).toBe(1)
      })
    )
  })

  it('eraseUserFromNetwork rejects a token for adding an extra phone number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const app = yield* _(NodeTestingApp)
        const [me, extra] = yield* _(numbers('734132', 2))
        yield* _(createUserOnNetwork(me))
        yield* _(addExtraNumber(me, extra))

        const addToken = yield* _(
          extraNumberToken(extra, yield* _(generatePublicKeyV2))
        )
        expectErrorResponse(
          BadShortLivedTokenForErasingUserOnContactServiceError
        )(
          yield* _(
            app.User.eraseUserFromNetwork({
              payload: {
                token: Schema.decodeSync(
                  ShortLivedTokenForErasingUserOnContactService
                )(addToken),
              },
            }),
            Effect.either
          )
        )

        expect(yield* _(findExtraNumbersInDb(me))).toEqual(
          serverHashesOf([extra])
        )
        expect(yield* _(findUserRows(me))).toBe(1)
      })
    )
  })
})

describe('Database keeps a number in either users or user_extra_number', () => {
  const insertUser = (
    hash: string
  ): Effect.Effect<number, unknown, SqlClient.SqlClient> =>
    Effect.flatMap(SqlClient.SqlClient, (sql) =>
      Effect.map(
        sql<{id: unknown}>`
          INSERT INTO
            users (public_key, hash)
          VALUES
            ('publicKey', ${hash})
          RETURNING
            id
        `,
        (rows) => Number(rows[0]?.id)
      )
    )

  const insertExtraNumber = (
    hash: string,
    userId: number
  ): Effect.Effect<unknown, unknown, SqlClient.SqlClient> =>
    Effect.flatMap(
      SqlClient.SqlClient,
      (sql) => sql`
        INSERT INTO
          user_extra_number (hash, user_id)
        VALUES
          (
            ${hash},
            ${userId}
          )
      `
    )

  const countHashIn = (
    table: 'users' | 'user_extra_number',
    hash: string
  ): Effect.Effect<number, unknown, SqlClient.SqlClient> =>
    Effect.flatMap(SqlClient.SqlClient, (sql) =>
      countRows(sql<{count: unknown}>`
        SELECT
          count(*) AS COUNT
        FROM
          ${sql(table)}
        WHERE
          hash = ${hash}
      `)
    )

  const expectUniqueViolation = <A, R>(
    effect: Effect.Effect<A, unknown, R>
  ): Effect.Effect<void, unknown, R> =>
    Effect.flip(effect).pipe(
      Effect.andThen((error) =>
        Effect.sync(() => {
          expect(error).toMatchObject({cause: {code: '23505'}})
        })
      )
    )

  const waitUntilAdvisoryLockIsAwaited = (
    pid: number
  ): Effect.Effect<number, unknown, SqlClient.SqlClient> =>
    Effect.flatMap(SqlClient.SqlClient, (sql) =>
      countRows(sql<{count: unknown}>`
        SELECT
          count(*) AS COUNT
        FROM
          pg_locks
        WHERE
          pid = ${pid}
          AND locktype = 'advisory'
          AND NOT granted
      `).pipe(
        Effect.filterOrFail((waiting) => waiting > 0),
        Effect.retry(
          Schedule.spaced('20 millis').pipe(Schedule.upTo('5 seconds'))
        )
      )
    )

  it('Rejects an extra number that is a main number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const ownerId = yield* _(insertUser('guard-owner-1'))
        yield* _(insertUser('guard-taken-1'))

        yield* _(
          expectUniqueViolation(insertExtraNumber('guard-taken-1', ownerId))
        )
        expect(
          yield* _(countHashIn('user_extra_number', 'guard-taken-1'))
        ).toBe(0)
      })
    )
  })

  it('Rejects a main number that is an extra number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const ownerId = yield* _(insertUser('guard-owner-2'))
        yield* _(insertExtraNumber('guard-taken-2', ownerId))

        yield* _(expectUniqueViolation(insertUser('guard-taken-2')))
        expect(yield* _(countHashIn('users', 'guard-taken-2'))).toBe(0)
      })
    )
  })

  it('Rejects updating a hash to one used in the other table', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const sql = yield* _(SqlClient.SqlClient)
        const ownerId = yield* _(insertUser('guard-owner-3'))
        yield* _(insertExtraNumber('guard-extra-3', ownerId))

        yield* _(
          expectUniqueViolation(sql`
            UPDATE users
            SET
              hash = 'guard-extra-3'
            WHERE
              id = ${ownerId}
          `)
        )
        yield* _(
          expectUniqueViolation(sql`
            UPDATE user_extra_number
            SET
              hash = 'guard-owner-3'
            WHERE
              hash = 'guard-extra-3'
          `)
        )
        // Rewriting the same hash is not a collision
        yield* _(sql`
          UPDATE users
          SET
            hash = hash
          WHERE
            id = ${ownerId}
        `)
      })
    )
  })

  const raceUserInsertWithExtraNumberInsert = (
    hash: string,
    firstTransactionEnd: 'commit' | 'rollback'
  ): Effect.Effect<void, unknown, SqlClient.SqlClient> =>
    Effect.gen(function* (_) {
      const sql = yield* _(SqlClient.SqlClient)
      const ownerId = yield* _(insertUser(`${hash}-owner`))
      const userInserted = yield* _(Deferred.make<undefined>())
      const finishFirst = yield* _(Deferred.make<undefined>())

      const first = yield* _(
        insertUser(hash).pipe(
          Effect.zipRight(Deferred.succeed(userInserted, undefined)),
          Effect.zipRight(Deferred.await(finishFirst)),
          Effect.zipRight(
            firstTransactionEnd === 'rollback'
              ? Effect.fail('rollback' as const)
              : Effect.void
          ),
          sql.withTransaction,
          Effect.either,
          Effect.fork
        )
      )
      yield* _(Deferred.await(userInserted))

      const secondPid = yield* _(Deferred.make<number>())
      const second = yield* _(
        sql<{pid: unknown}>`
          SELECT
            pg_backend_pid() AS pid
        `.pipe(
          Effect.flatMap((rows) =>
            Deferred.succeed(secondPid, Number(rows[0]?.pid))
          ),
          Effect.zipRight(insertExtraNumber(hash, ownerId)),
          sql.withTransaction,
          Effect.either,
          Effect.fork
        )
      )
      yield* _(
        waitUntilAdvisoryLockIsAwaited(yield* _(Deferred.await(secondPid)))
      )
      expect(Option.isNone(yield* _(Fiber.poll(second)))).toBe(true)

      yield* _(Deferred.succeed(finishFirst, undefined))
      yield* _(Fiber.join(first))
      const secondResult = yield* _(Fiber.join(second))

      const inUsers = yield* _(countHashIn('users', hash))
      const inExtraNumbers = yield* _(countHashIn('user_extra_number', hash))
      if (firstTransactionEnd === 'commit') {
        expect(secondResult).toMatchObject({left: {cause: {code: '23505'}}})
        expect([inUsers, inExtraNumbers]).toEqual([1, 0])
      } else {
        expect(secondResult._tag).toBe('Right')
        expect([inUsers, inExtraNumbers]).toEqual([0, 1])
      }
    })

  it('Rejects an extra number racing an uncommitted main number', async () => {
    await runPromiseInMockedEnvironment(
      raceUserInsertWithExtraNumberInsert('guard-race-commit', 'commit')
    )
  })

  it('Accepts an extra number when the racing main number rolls back', async () => {
    await runPromiseInMockedEnvironment(
      raceUserInsertWithExtraNumberInsert('guard-race-rollback', 'rollback')
    )
  })

  it('Rejects hash writes under REPEATABLE READ isolation', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const sql = yield* _(SqlClient.SqlClient)
        const ownerId = yield* _(insertUser('guard-rr-owner'))

        const userError = yield* _(
          sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ`.pipe(
            Effect.zipRight(insertUser('guard-rr-main')),
            sql.withTransaction,
            Effect.flip
          )
        )
        expect(userError).toMatchObject({cause: {code: '0A000'}})
        expect(yield* _(countHashIn('users', 'guard-rr-main'))).toBe(0)

        const extraError = yield* _(
          sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ`.pipe(
            Effect.zipRight(insertExtraNumber('guard-rr-extra', ownerId)),
            sql.withTransaction,
            Effect.flip
          )
        )
        expect(extraError).toMatchObject({cause: {code: '0A000'}})
        expect(
          yield* _(countHashIn('user_extra_number', 'guard-rr-extra'))
        ).toBe(0)
      })
    )
  })
})
