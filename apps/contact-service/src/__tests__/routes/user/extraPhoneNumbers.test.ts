import {SqlClient} from '@effect/sql'
import {
  InvalidExtraPhoneNumberProofError,
  MAX_PHONE_NUMBERS_PER_ACCOUNT,
  PhoneNumberLimitReachedError,
  UserNotFoundError,
} from '@vexl-next/rest-api/src/services/contact/contracts'
import {createShortLivedTokenForErasingUser} from '@vexl-next/server-utils/src/shortLivedTokenForErasingUserUtils'
import {expectErrorResponse} from '@vexl-next/server-utils/src/tests/expectErrorResponse'
import {setAuthHeaders} from '@vexl-next/server-utils/src/tests/nodeTestingApp'
import {Array, Effect, Option} from 'effect'
import {
  addExtraNumber,
  checkExtraNumbers,
  extraNumberProof,
  fetchAllContacts,
  findExtraNumbersInDb,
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

  it('Rejects a signature issued for a different number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const app = yield* _(NodeTestingApp)
        const [me, extra, other] = yield* _(numbers('734101', 3))
        yield* _(createUserOnNetwork(me))

        const proofForOther = yield* _(extraNumberProof(me, other))
        yield* _(setAuthHeaders(me.authHeaders))
        const result = yield* _(
          app.User.addExtraPhoneNumber({
            payload: {
              hash: extra.hashedNumber,
              signature: proofForOther.signature,
            },
            headers: makeTestCommonAndSecurityHeaders(me.authHeaders),
          }),
          Effect.either
        )

        expectErrorResponse(InvalidExtraPhoneNumberProofError)(result)
        expect(yield* _(findExtraNumbersInDb(me))).toEqual([])
      })
    )
  })

  it('Rejects a signature issued for a different public key', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const app = yield* _(NodeTestingApp)
        const [me, extra, someoneElse] = yield* _(numbers('734102', 3))
        yield* _(createUserOnNetwork(me))

        const proofForSomeoneElse = yield* _(
          extraNumberProof(someoneElse, extra)
        )
        yield* _(setAuthHeaders(me.authHeaders))
        const result = yield* _(
          app.User.addExtraPhoneNumber({
            payload: proofForSomeoneElse,
            headers: makeTestCommonAndSecurityHeaders(me.authHeaders),
          }),
          Effect.either
        )

        expectErrorResponse(InvalidExtraPhoneNumberProofError)(result)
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
})
