import {ExpoNotificationToken} from '@vexl-next/domain/src/utility/ExpoNotificationToken.brand'
import {VersionCode} from '@vexl-next/domain/src/utility/VersionCode.brand'
import {VersionString} from '@vexl-next/domain/src/utility/VersionString.brand'
import {
  AppSource,
  makeCommonHeaders,
} from '@vexl-next/rest-api/src/commonHeaders'
import {Effect, Option, pipe, Schema} from 'effect'
import {NotificationTokensDb} from '../../../services/NotificationTokensDb'
import {NodeTestingApp} from '../../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../../utils/runPromiseInMockedEnvironment'

const validVersionCode = Schema.decodeSync(VersionCode)(100)
const validSemver = Schema.decodeSync(VersionString)('1.0.0')
const validAppSource = Schema.decodeSync(AppSource)('playStore')
const validExpoToken = Schema.decodeSync(ExpoNotificationToken)(
  'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]'
)

const validHeaders = makeCommonHeaders({
  platform: 'ANDROID',
  versionCode: validVersionCode,
  semver: validSemver,
  appSource: validAppSource,
  language: 'en',
  isDeveloper: false,
  deviceModel: Option.none(),
  osVersion: Option.none(),
  prefix: Option.none(),
})

describe('InvalidateNotificationToken', () => {
  it('Should delete token successfully', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const db = yield* NotificationTokensDb

        // First create a secret
        const createResp = yield* pipe(
          app.NotificationTokenGroup.CreateNotificationSecret({
            payload: {
              expoNotificationToken: validExpoToken,
            },
            headers: validHeaders,
          }),
          Effect.either
        )

        expect(createResp._tag).toEqual('Right')
        if (createResp._tag !== 'Right') return

        // Then generate a token
        const generateResp = yield* pipe(
          app.NotificationTokenGroup.generateNotificationToken({
            payload: {
              secret: createResp.right.secret,
            },
          }),
          Effect.either
        )

        expect(generateResp._tag).toEqual('Right')
        if (generateResp._tag !== 'Right') return

        // Then invalidate the token
        const resp = yield* pipe(
          app.NotificationTokenGroup.invalidateNotificationToken({
            payload: {
              secret: createResp.right.secret,
              tokenToInvalidate: generateResp.right.token,
            },
          }),
          Effect.either
        )

        expect(resp._tag).toEqual('Right')
        const tokenOwner = yield* db.findSecretByNotificationToken(
          generateResp.right.token
        )
        expect(Option.isNone(tokenOwner)).toEqual(true)
      })
    )
  })

  it('Should keep token when invalidated with a different secret', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const db = yield* NotificationTokensDb

        const firstSecret = yield* pipe(
          app.NotificationTokenGroup.CreateNotificationSecret({
            payload: {
              expoNotificationToken: validExpoToken,
            },
            headers: validHeaders,
          }),
          Effect.either
        )

        expect(firstSecret._tag).toEqual('Right')
        if (firstSecret._tag !== 'Right') return

        const secondSecret = yield* pipe(
          app.NotificationTokenGroup.CreateNotificationSecret({
            payload: {
              expoNotificationToken: validExpoToken,
            },
            headers: validHeaders,
          }),
          Effect.either
        )

        expect(secondSecret._tag).toEqual('Right')
        if (secondSecret._tag !== 'Right') return

        const generateResp = yield* pipe(
          app.NotificationTokenGroup.generateNotificationToken({
            payload: {
              secret: firstSecret.right.secret,
            },
          }),
          Effect.either
        )

        expect(generateResp._tag).toEqual('Right')
        if (generateResp._tag !== 'Right') return

        const resp = yield* pipe(
          app.NotificationTokenGroup.invalidateNotificationToken({
            payload: {
              secret: secondSecret.right.secret,
              tokenToInvalidate: generateResp.right.token,
            },
          }),
          Effect.either
        )

        expect(resp._tag).toEqual('Right')
        const tokenOwner = yield* db.findSecretByNotificationToken(
          generateResp.right.token
        )
        expect(Option.isSome(tokenOwner)).toEqual(true)
        if (Option.isNone(tokenOwner)) return
        expect(tokenOwner.value.secret).toEqual(firstSecret.right.secret)
      })
    )
  })
})
