import {HttpApiBuilder} from '@effect/platform/index'
import {UserApiSpecification} from '@vexl-next/rest-api/src/services/user/specification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {Effect} from 'effect'
import {generateChallengeForPublicKey} from './utils'

export const initUpgradeAuthHandler = HttpApiBuilder.handler(
  UserApiSpecification,
  'UpgradeAuth',
  'initUpgradeAuth',
  (req) =>
    makeEndpointEffect(
      Effect.gen(function* () {
        const challenge = yield* generateChallengeForPublicKey(
          req.payload.publicKeyV2
        )

        return {
          challenge,
        }
      })
    )
)
