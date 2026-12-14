import {HttpApiBuilder} from '@effect/platform/index'
import {OfferApiSpecification} from '@vexl-next/rest-api/src/services/offer/specification'
import {RedisService} from '@vexl-next/server-utils/src/RedisService'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {Array, Effect, Option, pipe} from 'effect'
import {
  RegionalOfferCounts,
  regionalOfferCountsKey,
} from '../utils/regionalOfferCounts'

export const getRegionalOfferCount = HttpApiBuilder.handler(
  OfferApiSpecification,
  'root',
  'getRegionalOfferCount',
  (req) =>
    Effect.gen(function* () {
      const redis = yield* RedisService
      const key = yield* regionalOfferCountsKey
      const counts = yield* pipe(
        redis.get(RegionalOfferCounts)(key),
        Effect.catchTag('NoSuchElementException', () => Effect.succeed([])),
        Effect.catchAll(() =>
          Effect.logWarning('Could not load regional offer counts').pipe(
            Effect.as([])
          )
        )
      )

      return pipe(
        req.headers.prefixOrNone,
        Option.flatMap((prefix) =>
          Array.findFirst(counts, ({countryPrefix}) => countryPrefix === prefix)
        ),
        Option.match({
          onNone: () => ({count: 0}),
          onSome: ({count}) => ({count}),
        })
      )
    }).pipe(makeEndpointEffect)
)
