import {HttpRouter} from '@effect/platform/index'
import {
  RateLimitedError,
  UnexpectedServerError,
} from '@vexl-next/domain/src/general/commonErrors'
import {RateLimitingMiddleware} from '@vexl-next/rest-api/src/rateLimititing'
import {Effect, Layer, pipe, type ConfigError} from 'effect/index'
import {RateLimitingService} from '.'
import {
  enableRateLimitingInDevelopmentConfig,
  isRunningInProductionConfig,
  rateLimitPerIpMultiplierConfig,
} from '../commonConfigs'
import {getConnectingIp} from '../getConnectingIp'
import {makeMiddlewareEffect} from '../makeMiddlewareEffect'
import {reportRateLimit} from './metrics'
import {makeEndpointLimitLookup, type RateLimitedApi} from './utils'

export const rateLimitingMiddlewareLayer = <E>(
  spec: RateLimitedApi<E>
): Layer.Layer<
  RateLimitingMiddleware,
  UnexpectedServerError | ConfigError.ConfigError,
  RateLimitingService
> =>
  Layer.effect(
    RateLimitingMiddleware,
    Effect.gen(function* () {
      const disableRateLimitingInDev = yield* pipe(
        Effect.all([
          isRunningInProductionConfig,
          enableRateLimitingInDevelopmentConfig,
        ]),
        Effect.map(
          ([isRunningInProd, enableRLInDev]) =>
            !isRunningInProd && !enableRLInDev
        )
      )

      if (disableRateLimitingInDev) {
        yield* Effect.logInfo('Rate limiting is disabled in development mode')
        return Effect.void
      }

      const getLimit = makeEndpointLimitLookup(
        spec,
        yield* rateLimitPerIpMultiplierConfig
      )
      const rateLimiting = yield* RateLimitingService

      return Effect.gen(function* () {
        const connectingIp = yield* pipe(
          getConnectingIp,
          Effect.flatten,
          Effect.mapError(
            () =>
              new UnexpectedServerError({
                message: 'Could not determine connecting IP for rate limiting',
              })
          )
        )

        if (yield* rateLimiting.isIpWhitelisted(connectingIp)) {
          return
        }

        const {route} = yield* HttpRouter.RouteContext
        const policy = getLimit(route)
        if (policy === undefined) {
          return yield* new UnexpectedServerError({
            message: `Could not determine rate limit for endpoint ${route.method} ${route.path}`,
          })
        }

        const endpoint = {
          method: route.method,
          route: route.path,
          limit: policy.limit,
        }
        const rateLimitResult = yield* rateLimiting.incrementAndRateLimitIp({
          bucket: policy.bucket,
          limit: policy.limit,
          ip: connectingIp,
        })

        yield* reportRateLimit({...endpoint, allowed: rateLimitResult.allowed})

        if (!rateLimitResult.allowed) {
          yield* Effect.logInfo('Rate limiting request', endpoint)

          yield* new RateLimitedError({
            rateLimitResetAtMs: rateLimitResult.rateLimitResetAtMs,
            retryAfterMs: rateLimitResult.retryAfterMs,
          })
        }
      }).pipe(
        makeMiddlewareEffect(RateLimitedError),
        Effect.withSpan('RateLimitingMiddleware')
      )
    })
  )
