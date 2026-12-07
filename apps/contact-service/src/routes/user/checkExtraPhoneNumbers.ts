import {HttpApiBuilder} from '@effect/platform/index'
import {CurrentSecurity} from '@vexl-next/rest-api/src/apiSecurity'
import {ContactApiSpecification} from '@vexl-next/rest-api/src/services/contact/specification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {Array, Effect} from 'effect'
import {UserDbService} from '../../db/UserDbService'
import {serverHashPhoneNumber} from '../../utils/serverHashContact'
import {findUserOrFail} from './utils/refreshUserRecord'

export const checkExtraPhoneNumbers = HttpApiBuilder.handler(
  ContactApiSpecification,
  'User',
  'checkExtraPhoneNumbers',
  (req) =>
    Effect.gen(function* (_) {
      const security = yield* _(
        CurrentSecurity,
        Effect.bind('serverHash', (s) => serverHashPhoneNumber(s.hash))
      )
      const account = yield* _(findUserOrFail(security))
      const userDb = yield* _(UserDbService)
      const extraNumbers = yield* _(userDb.findExtraNumbersOfUser(account.id))

      const attachedHashes = yield* _(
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
