import {HttpApiBuilder} from '@effect/platform/index'
import {CurrentSecurity} from '@vexl-next/rest-api/src/apiSecurity'
import {ContactApiSpecification} from '@vexl-next/rest-api/src/services/contact/specification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {Effect, Option, pipe} from 'effect'
import {UserDbService} from '../../db/UserDbService'
import {UserNotificationService} from '../../services/UserNotificationService'
import {serverHashPhoneNumber} from '../../utils/serverHashContact'
import {verifyExtraPhoneNumberToken} from './utils/verifyExtraPhoneNumberToken'

export const checkExtraPhoneNumberExists = HttpApiBuilder.handler(
  ContactApiSpecification,
  'User',
  'checkExtraPhoneNumberExists',
  (req) =>
    Effect.gen(function* () {
      const security = yield* pipe(
        CurrentSecurity,
        Effect.bind('serverHash', (s) => serverHashPhoneNumber(s.hash))
      )
      const extraNumberHash = yield* pipe(
        verifyExtraPhoneNumberToken(security, req.payload.token),
        Effect.flatMap(serverHashPhoneNumber)
      )
      const userDb = yield* UserDbService
      const otherAccount = yield* pipe(
        userDb.findUserByHash(extraNumberHash),
        Effect.flatMap((mainNumberUser) =>
          Option.isSome(mainNumberUser)
            ? Effect.succeed(mainNumberUser)
            : userDb.findUserByExtraNumber(extraNumberHash)
        ),
        Effect.map(
          Option.filter(
            (user) =>
              user.publicKey !== security.publicKey ||
              user.hash !== security.serverHash
          )
        )
      )

      if (req.payload.notifyExistingUserAboutLogin) {
        const token = Option.flatMap(
          otherAccount,
          (user) => user.vexlNotificationToken
        )
        if (Option.isSome(token))
          yield* pipe(
            UserNotificationService,
            Effect.flatMap((service) =>
              service.notifyUserAboutLoginOnDifferentDevice(token.value)
            )
          )
      }

      return {exists: Option.isSome(otherAccount)}
    }).pipe(makeEndpointEffect)
)
