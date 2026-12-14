import {HttpApiBuilder} from '@effect/platform/index'
import {ContactApiSpecification} from '@vexl-next/rest-api/src/services/contact/specification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {verifyAndDecodeShortLivedTokenForErasingUser} from '@vexl-next/server-utils/src/shortLivedTokenForErasingUserUtils'
import {Effect, pipe} from 'effect'
import {ContactDbService} from '../../db/ContactDbService'
import {UserDbService} from '../../db/UserDbService'
import {serverHashPhoneNumber} from '../../utils/serverHashContact'

export const eraseUserFromNetwork = HttpApiBuilder.handler(
  ContactApiSpecification,
  'User',
  'eraseUserFromNetwork',
  (req) =>
    Effect.gen(function* () {
      const {phoneNumberHash} =
        yield* verifyAndDecodeShortLivedTokenForErasingUser(req.payload.token)
      const serverHash = yield* serverHashPhoneNumber(phoneNumberHash)

      const userDb = yield* UserDbService
      const contactDb = yield* ContactDbService

      // An extra number never has contacts or a users row of its own, so
      // erasing it only detaches it and leaves the owning account intact
      yield* userDb.deleteExtraNumber(serverHash)
      yield* contactDb.deleteContactsByHashFrom(serverHash)
      yield* pipe(
        userDb.findUserByHash(serverHash),
        Effect.flatten,
        Effect.flatMap((user) =>
          userDb.deleteUserByPublicKeyAndHash({
            hash: serverHash,
            publicKey: user.publicKey,
          })
        ),
        Effect.catchTag('NoSuchElementException', (e) => Effect.void)
      )

      return {erased: 'ok' as const}
    }).pipe(makeEndpointEffect)
)
