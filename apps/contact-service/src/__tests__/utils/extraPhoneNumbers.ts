import {SqlClient} from '@effect/sql'
import {type PublicKeyPemBase64} from '@vexl-next/cryptography/src/KeyHolder/brands'
import {generateLoginSessionId} from '@vexl-next/domain/src/general/LoginSessionId.brand'
import {type ServerHashedNumber} from '@vexl-next/domain/src/general/ServerHashedNumber'
import {unixMillisecondsNow} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {ecdsaSignE} from '@vexl-next/generic-utils/src/effect-helpers/crypto'
import {loginSessionProofMessage} from '@vexl-next/rest-api/src/services/contact/contracts'
import {createDummyAuthHeadersForUser} from '@vexl-next/server-utils/src/tests/createDummyAuthHeaders'
import {setAuthHeaders} from '@vexl-next/server-utils/src/tests/nodeTestingApp'
import {Array, Effect, Option, Order, pipe} from 'effect'
import {
  makeTestCommonAndSecurityHeaders,
  type DummyUser,
} from '../routes/contacts/utils'
import {
  clearEnqueuedNotifications,
  getEnqueuedNotifications,
} from './mockEnqueueUserNotification'
import {NodeTestingApp} from './NodeTestingApp'

// `number` is any DummyUser: only its phone number is used
export const extraNumberProof = (
  owner: DummyUser,
  number: DummyUser
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.map(
    createDummyAuthHeadersForUser({
      phoneNumber: number.phoneNumber,
      publicKey: owner.keys.publicKeyPemBase64,
    }),
    ({hash, signature}) => ({hash, signature})
  )

export const addExtraNumber = (
  owner: DummyUser,
  number: DummyUser
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* (_) {
    const app = yield* _(NodeTestingApp)
    const payload = yield* _(extraNumberProof(owner, number))
    yield* _(setAuthHeaders(owner.authHeaders))
    return yield* _(
      app.User.addExtraPhoneNumber({
        payload,
        headers: makeTestCommonAndSecurityHeaders(owner.authHeaders),
      })
    )
  })

export const removeExtraNumber = (
  owner: DummyUser,
  number: DummyUser
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* (_) {
    const app = yield* _(NodeTestingApp)
    yield* _(setAuthHeaders(owner.authHeaders))
    return yield* _(
      app.User.removeExtraPhoneNumber({
        payload: {hash: number.hashedNumber},
        headers: makeTestCommonAndSecurityHeaders(owner.authHeaders),
      })
    )
  })

export const restoreAccount = (
  owner: DummyUser
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* (_) {
    const app = yield* _(NodeTestingApp)
    const loginSessionId = generateLoginSessionId()
    const signedAt = unixMillisecondsNow()
    const signature = yield* _(
      ecdsaSignE(owner.keys.privateKeyPemBase64)(
        loginSessionProofMessage({loginSessionId, signedAt})
      )
    )
    yield* _(setAuthHeaders(owner.authHeaders))
    return yield* _(
      app.User.restoreUser({
        payload: {
          loginSessionId,
          loginSessionProof: {signedAt, signature},
          vexlNotificationToken: owner.vexlNotificationToken,
        },
        headers: makeTestCommonAndSecurityHeaders(owner.authHeaders),
      })
    )
  })

export const checkExtraNumbers = (
  owner: DummyUser,
  numbers: readonly DummyUser[]
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* (_) {
    const app = yield* _(NodeTestingApp)
    yield* _(setAuthHeaders(owner.authHeaders))
    const {attachedHashes} = yield* _(
      app.User.checkExtraPhoneNumbers({
        payload: {hashes: Array.map(numbers, (one) => one.hashedNumber)},
        headers: makeTestCommonAndSecurityHeaders(owner.authHeaders),
      })
    )
    return attachedHashes
  })

export const findExtraNumbersInDb = (
  owner: DummyUser
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* (_) {
    const sql = yield* _(SqlClient.SqlClient)
    const rows = yield* _(sql`
      SELECT
        user_extra_number.hash
      FROM
        user_extra_number
        INNER JOIN users ON users.id = user_extra_number.user_id
      WHERE
        users.public_key = ${owner.keys.publicKeyPemBase64}
    `)
    return pipe(
      rows,
      Array.map((row) => String(row.hash)),
      Array.sort(Order.string)
    )
  })

export const fetchAllContacts = (
  user: DummyUser,
  level: 'FIRST' | 'SECOND',
  limit = 100
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* (_) {
    const app = yield* _(NodeTestingApp)
    yield* _(setAuthHeaders(user.authHeaders))
    const headers = makeTestCommonAndSecurityHeaders(user.authHeaders)

    const fetchFrom = (
      nextPageToken: string | undefined,
      fetched: readonly string[]
    ): Effect.Effect<readonly string[], unknown> =>
      Effect.flatMap(
        app.Contact.fetchMyContactsPaginated({
          headers,
          urlParams: {level, limit, nextPageToken},
        }),
        (page) => {
          const all = Array.appendAll(fetched, page.items)
          return page.hasNext && page.nextPageToken
            ? fetchFrom(page.nextPageToken, all)
            : Effect.succeed(all)
        }
      )

    return yield* _(fetchFrom(undefined, []))
  })

export const fetchCommonConnections = (
  user: DummyUser,
  others: readonly DummyUser[]
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* (_) {
    const app = yield* _(NodeTestingApp)
    yield* _(setAuthHeaders(user.authHeaders))
    const {items} = yield* _(
      app.Contact.fetchCommonConnectionsPaginated({
        payload: {
          publicKeys: Array.map(others, (one) => one.keys.publicKeyPemBase64),
          limit: 100,
        },
        headers: makeTestCommonAndSecurityHeaders(user.authHeaders),
      })
    )
    return items
  })

export const commonWith = (
  items: Effect.Effect.Success<ReturnType<typeof fetchCommonConnections>>,
  other: DummyUser
): {hashes: readonly string[]; verifiedHashes: readonly string[]} => {
  const found = Array.findFirst(
    items,
    (one) => one.publicKey === other.keys.publicKeyPemBase64
  )
  return Option.match(found, {
    onNone: () => ({hashes: [], verifiedHashes: []}),
    onSome: ({common}) => ({
      hashes: sorted(common.hashes),
      verifiedHashes: sorted(common.verifiedHashes),
    }),
  })
}

export const keysOf = (users: readonly DummyUser[]): readonly string[] =>
  pipe(
    users,
    Array.map((one): PublicKeyPemBase64 => one.keys.publicKeyPemBase64),
    Array.sort(Order.string)
  )

export const sorted = (values: readonly string[]): readonly string[] =>
  Array.sort(values, Order.string)

export const serverHashesOf = (
  users: readonly DummyUser[]
): readonly ServerHashedNumber[] =>
  pipe(
    users,
    Array.map((one) => one.serverHashedNumber),
    Array.sort(Order.string)
  )

// Notifications are enqueued from a forked fiber after the request returns
export const collectNewUserNotificationTokens = <A, E, R>(
  action: Effect.Effect<A, E, R>
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* (_) {
    yield* _(Effect.sleep(200))
    yield* _(clearEnqueuedNotifications)
    yield* _(action)
    yield* _(Effect.sleep(300))
    return pipe(
      yield* _(getEnqueuedNotifications),
      Array.filterMap((one) =>
        one.task._tag === 'NewUserNotificationMqEntry'
          ? Option.some<string>(one.task.token)
          : Option.none()
      ),
      Array.sort(Order.string)
    )
  })

export const tokenOf = (user: DummyUser): string =>
  Option.getOrElse(user.vexlNotificationToken, () => '')
