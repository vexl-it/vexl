import {HttpApiBuilder} from '@effect/platform/index'
import {CurrentSecurity} from '@vexl-next/rest-api/src/apiSecurity'
import {ContactApiSpecification} from '@vexl-next/rest-api/src/services/contact/specification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {Effect} from 'effect'
import {UserDbService} from '../../db/UserDbService'
import {serverHashPhoneNumber} from '../../utils/serverHashContact'
import {findUserOrFail} from './utils/refreshUserRecord'

export const removeExtraPhoneNumber = HttpApiBuilder.handler(
  ContactApiSpecification,
  'User',
  'removeExtraPhoneNumber',
  (req) =>
    Effect.gen(function* (_) {
      const security = yield* _(
        CurrentSecurity,
        Effect.bind('serverHash', (s) => serverHashPhoneNumber(s.hash))
      )
      const account = yield* _(findUserOrFail(security))
      const userDb = yield* _(UserDbService)

      yield* _(
        userDb.deleteExtraNumberOfUser({
          hash: yield* _(serverHashPhoneNumber(req.payload.hash)),
          userId: account.id,
        })
      )
      return {}
    }).pipe(makeEndpointEffect)
)
