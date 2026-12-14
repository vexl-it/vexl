import {HttpApiBuilder} from '@effect/platform/index'
import {CurrentSecurity} from '@vexl-next/rest-api/src/apiSecurity'
import {ContactApiSpecification} from '@vexl-next/rest-api/src/services/contact/specification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {Array, Effect, pipe} from 'effect'
import {UserDbService} from '../../db/UserDbService'
import {serverHashPhoneNumber} from '../../utils/serverHashContact'
import {findUserOrFail} from './utils/refreshUserRecord'

export const checkExtraPhoneNumbers = HttpApiBuilder.handler(
  ContactApiSpecification,
  'User',
  'checkExtraPhoneNumbers',
  (req) =>
    Effect.gen(function* () {
      const security = yield* pipe(
        CurrentSecurity,
        Effect.bind('serverHash', (s) => serverHashPhoneNumber(s.hash))
      )
      const account = yield* findUserOrFail(security)
      const userDb = yield* UserDbService
      const extraNumbers = yield* userDb.findExtraNumbersOfUser(account.id)

      const attachedHashes = yield* pipe(
        req.payload.hashes,
        Effect.filter((hash) =>
          Effect.map(serverHashPhoneNumber(hash), (serverHash) =>
            Array.contains(extraNumbers, serverHash)
          )
        )
      )
      return {attachedHashes}
    }).pipe(makeEndpointEffect)
)
