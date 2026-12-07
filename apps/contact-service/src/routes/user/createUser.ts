import {HttpApiBuilder} from '@effect/platform/index'
import {type CountryPrefix} from '@vexl-next/domain/src/general/CountryPrefix.brand'
import {CurrentSecurity} from '@vexl-next/rest-api/src/apiSecurity'
import {ContactApiSpecification} from '@vexl-next/rest-api/src/services/contact/specification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {commonMetricAttributesFromHeaders} from '@vexl-next/server-utils/src/metrics/commonMetricAttributesFromHeaders'
import {withDbTransaction} from '@vexl-next/server-utils/src/withDbTransaction'
import {Effect, Option} from 'effect'
import {UserDbService} from '../../db/UserDbService'
import {reportUserLoggedIn} from '../../metrics'
import {serverHashPhoneNumber} from '../../utils/serverHashContact'
import {withUserActionRedisLock} from '../../utils/withUserActionRedisLock'
import {ensureLoginSessionProof} from './utils/ensureLoginSessionProof'
import {releasePhoneNumber} from './utils/releasePhoneNumber'

export const createUser = HttpApiBuilder.handler(
  ContactApiSpecification,
  'User',
  'createUser',
  (req) =>
    CurrentSecurity.pipe(
      Effect.bind('serverHash', (s) => serverHashPhoneNumber(s.hash)),
      Effect.flatMap((security) =>
        Effect.gen(function* (_) {
          yield* _(
            ensureLoginSessionProof({
              publicKey: security.publicKey,
              loginSessionId: req.payload.loginSessionId,
              loginSessionProof: req.payload.loginSessionProof,
            })
          )
          const userDb = yield* _(UserDbService)
          const numberExists = yield* _(releasePhoneNumber(security.serverHash))
          const vexlNotificationToken = req.payload.vexlNotificationToken

          yield* _(
            reportUserLoggedIn({
              countryPrefix: Option.getOrElse(
                req.headers.prefixOrNone,
                (): CountryPrefix | 'none' => 'none'
              ),
              numberExists,
              commonMetricAttributes: commonMetricAttributesFromHeaders(
                req.headers
              ),
            })
          )

          if (Option.isSome(vexlNotificationToken)) {
            yield* _(
              userDb.clearVexlNotificationTokenHeldByOtherUsers({
                publicKey: security.publicKey,
                hash: security.serverHash,
                token: vexlNotificationToken.value,
              })
            )
          }

          yield* _(
            userDb.insertUser({
              publicKey: security.publicKey,
              hash: security.serverHash,
              vexlNotificationToken,
              clientVersion: req.headers.clientVersionOrNone,
              platform: req.headers.clientPlatformOrNone,
              appSource: req.headers.appSourceOrNone,
              publicKeyV2: security.publicKeyV2,
              loginSessionId: Option.fromNullable(req.payload.loginSessionId),
            })
          )
          return {}
        }).pipe(withDbTransaction, withUserActionRedisLock(security.hash))
      ),
      makeEndpointEffect
    )
)
