import {HttpApiBuilder} from '@effect/platform/index'
import {OfferApiSpecification} from '@vexl-next/rest-api/src/services/offer/specification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {commonMetricAttributesFromHeaders} from '@vexl-next/server-utils/src/metrics/commonMetricAttributesFromHeaders'
import {withDbTransaction} from '@vexl-next/server-utils/src/withDbTransaction'
import {Effect} from 'effect'
import {OfferDbService} from '../db/OfferDbService'
import {reportOfferPublicPartDeleted} from '../metrics'
import {hashAdminId} from '../utils/hashAdminId'
import {withOfferAdminActionRedisLock} from '../utils/withOfferAdminRedisLock'

export const deleteOffer = HttpApiBuilder.handler(
  OfferApiSpecification,
  'root',
  'deleteOffer',
  (req) =>
    Effect.gen(function* () {
      const dbService = yield* OfferDbService
      const hashedAdminId = yield* Effect.forEach(
        req.urlParams.adminIds,
        hashAdminId
      )

      yield* Effect.forEach(
        hashedAdminId,
        dbService.deleteAllPrivatePartsForAdminId,
        {
          batching: true,
        }
      )
      yield* Effect.forEach(hashedAdminId, dbService.deletePublicPart, {
        batching: true,
      })

      yield* reportOfferPublicPartDeleted(
        commonMetricAttributesFromHeaders(req.headers)
      )

      return {}
    }).pipe(
      withDbTransaction,
      withOfferAdminActionRedisLock([...req.urlParams.adminIds]),
      makeEndpointEffect
    )
)
