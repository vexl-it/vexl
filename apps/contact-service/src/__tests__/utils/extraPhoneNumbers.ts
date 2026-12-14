import {SqlClient} from '@effect/sql'
import {type PublicKeyPemBase64} from '@vexl-next/cryptography/src/KeyHolder/brands'
import {type PublicKeyV2} from '@vexl-next/cryptography/src/KeyHolder/brandsV2'
import {generateKeyPair} from '@vexl-next/cryptography/src/operations/cryptobox'
import {generateLoginSessionId} from '@vexl-next/domain/src/general/LoginSessionId.brand'
import {type ServerHashedNumber} from '@vexl-next/domain/src/general/ServerHashedNumber'
import {type ShortLivedTokenForAddingExtraPhoneNumber} from '@vexl-next/domain/src/general/ShortLivedTokenForAddingExtraPhoneNumber'
import {unixMillisecondsNow} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {ecdsaSignE} from '@vexl-next/generic-utils/src/effect-helpers/crypto'
import {makeCommonAndSecurityHeaders} from '@vexl-next/rest-api/src/apiSecurity'
import {loginSessionProofMessage} from '@vexl-next/rest-api/src/services/contact/contracts'
import {type ServerCrypto} from '@vexl-next/server-utils/src/ServerCrypto'
import {createShortLivedTokenForAddingExtraPhoneNumber} from '@vexl-next/server-utils/src/shortLivedTokenForAddingExtraPhoneNumberUtils'
import {setAuthHeaders} from '@vexl-next/server-utils/src/tests/nodeTestingApp'
import {Array, Effect, Option, Order, pipe} from 'effect'
import {
  commonHeaders,
  createVexlAuthHeader,
  makeTestCommonAndSecurityHeaders,
  type DummyUser,
} from '../routes/contacts/utils'
import {
  clearEnqueuedNotifications,
  getEnqueuedNotifications,
} from './mockEnqueueUserNotification'
import {NodeTestingApp} from './NodeTestingApp'

export const generatePublicKeyV2 = Effect.promise(generateKeyPair).pipe(
  Effect.map(({publicKey}) => publicKey)
)

export const makeV2Headers = (
  user: DummyUser,
  publicKeyV2: PublicKeyV2
): Effect.Effect<
  ReturnType<typeof makeCommonAndSecurityHeaders>,
  unknown,
  ServerCrypto
> =>
  Effect.map(
    createVexlAuthHeader({hash: user.authHeaders.hash, publicKeyV2}),
    (vexlAuthHeader) =>
      makeCommonAndSecurityHeaders(
        () => ({
          publicKey: user.authHeaders['public-key'],
          hash: user.authHeaders.hash,
          signature: user.authHeaders.signature,
          vexlAuthHeader,
        }),
        commonHeaders
      )
  )

// `number` is any DummyUser: only its phone number is used
export const extraNumberToken = (
  number: DummyUser,
  publicKeyV2: PublicKeyV2
): Effect.Effect<
  ShortLivedTokenForAddingExtraPhoneNumber,
  unknown,
  ServerCrypto
> =>
  createShortLivedTokenForAddingExtraPhoneNumber({
    phoneNumberHash: number.hashedNumber,
    publicKeyV2,
  })

export const addExtraNumberWithToken = (
  owner: DummyUser,
  token: ShortLivedTokenForAddingExtraPhoneNumber,
  publicKeyV2: Option.Option<PublicKeyV2>
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* () {
    const app = yield* NodeTestingApp
    yield* setAuthHeaders(owner.authHeaders)
    return yield* app.User.addExtraPhoneNumber({
      payload: {token},
      headers: Option.isSome(publicKeyV2)
        ? yield* makeV2Headers(owner, publicKeyV2.value)
        : makeTestCommonAndSecurityHeaders(owner.authHeaders),
    })
  })

export const addExtraNumber = (
  owner: DummyUser,
  number: DummyUser
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* () {
    const publicKeyV2 = yield* generatePublicKeyV2
    const token = yield* extraNumberToken(number, publicKeyV2)
    return yield* addExtraNumberWithToken(
      owner,
      token,
      Option.some(publicKeyV2)
    )
  })

export const checkExtraNumberExists = (
  caller: DummyUser,
  number: DummyUser
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* () {
    const app = yield* NodeTestingApp
    const publicKeyV2 = yield* generatePublicKeyV2
    const token = yield* extraNumberToken(number, publicKeyV2)
    yield* setAuthHeaders(caller.authHeaders)
    return yield* app.User.checkExtraPhoneNumberExists({
      payload: {token, notifyExistingUserAboutLogin: true},
      headers: yield* makeV2Headers(caller, publicKeyV2),
    })
  })

export const removeExtraNumber = (
  owner: DummyUser,
  number: DummyUser
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* () {
    const app = yield* NodeTestingApp
    yield* setAuthHeaders(owner.authHeaders)
    return yield* app.User.removeExtraPhoneNumber({
      payload: {hash: number.hashedNumber},
      headers: makeTestCommonAndSecurityHeaders(owner.authHeaders),
    })
  })

export const restoreAccount = (
  owner: DummyUser
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* () {
    const app = yield* NodeTestingApp
    const loginSessionId = generateLoginSessionId()
    const signedAt = unixMillisecondsNow()
    const signature = yield* ecdsaSignE(owner.keys.privateKeyPemBase64)(
      loginSessionProofMessage({loginSessionId, signedAt})
    )
    yield* setAuthHeaders(owner.authHeaders)
    return yield* app.User.restoreUser({
      payload: {
        loginSessionId,
        loginSessionProof: {signedAt, signature},
        vexlNotificationToken: owner.vexlNotificationToken,
      },
      headers: makeTestCommonAndSecurityHeaders(owner.authHeaders),
    })
  })

export const checkExtraNumbers = (
  owner: DummyUser,
  numbers: readonly DummyUser[]
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* () {
    const app = yield* NodeTestingApp
    yield* setAuthHeaders(owner.authHeaders)
    const {attachedHashes} = yield* app.User.checkExtraPhoneNumbers({
      payload: {hashes: Array.map(numbers, (one) => one.hashedNumber)},
      headers: makeTestCommonAndSecurityHeaders(owner.authHeaders),
    })
    return attachedHashes
  })

export const findExtraNumbersInDb = (
  owner: DummyUser
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const rows = yield* sql`
      SELECT
        user_extra_number.hash
      FROM
        user_extra_number
        INNER JOIN users ON users.id = user_extra_number.user_id
      WHERE
        users.public_key = ${owner.keys.publicKeyPemBase64}
    `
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
  Effect.gen(function* () {
    const app = yield* NodeTestingApp
    yield* setAuthHeaders(user.authHeaders)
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

    return yield* fetchFrom(undefined, [])
  })

export const fetchCommonConnections = (
  user: DummyUser,
  others: readonly DummyUser[]
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* () {
    const app = yield* NodeTestingApp
    yield* setAuthHeaders(user.authHeaders)
    const {items} = yield* app.Contact.fetchCommonConnectionsPaginated({
      payload: {
        publicKeys: Array.map(others, (one) => one.keys.publicKeyPemBase64),
        limit: 100,
      },
      headers: makeTestCommonAndSecurityHeaders(user.authHeaders),
    })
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
  Effect.gen(function* () {
    yield* Effect.sleep(200)
    yield* clearEnqueuedNotifications
    yield* action
    yield* Effect.sleep(300)
    return pipe(
      yield* getEnqueuedNotifications,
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
