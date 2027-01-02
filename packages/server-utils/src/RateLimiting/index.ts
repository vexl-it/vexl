import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {Array, Context, Effect, Layer} from 'effect/index'
import {RedisConnectionService} from '../RedisConnection'
import {serviceNameConfig} from '../commonConfigs'
import {type ConnectingIp} from '../getConnectingIp'
import {makeServerHmac} from '../serverHmac'
import {
  callRateLimitingCommand,
  ensureRateLimitingCommand,
  type RateLimitResponse,
} from './utils/rateLimitingRedisUtils'

const WHITE_LISTED_IPS_KEY = 'rl:whitelisted_ips'

export interface RateLimitingOperations {
  clearRateLimitState: Effect.Effect<void, UnexpectedServerError>
  incrementAndRateLimitIp: (p: {
    ip: ConnectingIp
    bucket: string
    limit: number
  }) => Effect.Effect<RateLimitResponse, UnexpectedServerError>
  isIpWhitelisted: (
    ip: ConnectingIp
  ) => Effect.Effect<boolean, UnexpectedServerError>
  whitelistIp: (
    ip: ConnectingIp,
    whitelisted: boolean
  ) => Effect.Effect<void, UnexpectedServerError>
}

export class RateLimitingService extends Context.Tag('RateLimitingService')<
  RateLimitingService,
  RateLimitingOperations
>() {
  static readonly Live = Layer.effect(
    RateLimitingService,
    Effect.gen(function* () {
      const redis = yield* RedisConnectionService
      const serviceName = yield* serviceNameConfig

      const digest = yield* makeServerHmac('rate-limit/ip')
      yield* ensureRateLimitingCommand

      // Keep operator entries editable without sending each visitor IP to Redis.
      const [allowlist, invalidateAllowlist] = yield* Effect.tryPromise({
        try: async () => {
          const entries = await redis.smembers(WHITE_LISTED_IPS_KEY)
          return new Set(Array.map(entries, (ip) => digest('allowlist', ip)))
        },
        catch: () =>
          new UnexpectedServerError({
            message: 'Error reading the IP allowlist',
          }),
      }).pipe(Effect.cachedInvalidateWithTTL('1 second'))

      const clearRateLimitState = Effect.gen(function* () {
        let cursor = '0'

        do {
          const [newCursor, keys] = yield* Effect.tryPromise({
            try: async () =>
              await redis.scan(
                cursor,
                'MATCH',
                `${serviceName}:rl:ip:*`,
                'COUNT',
                1000
              ),
            catch: () =>
              new UnexpectedServerError({
                message:
                  'Error while scanning Redis keys for rate limiting cleanup',
              }),
          })
          cursor = newCursor

          if (!Array.isNonEmptyArray(keys)) continue
          yield* Effect.tryPromise({
            try: async () => await redis.del(...keys),
            catch: () =>
              new UnexpectedServerError({
                message:
                  'Error while deleting Redis keys for rate limiting cleanup',
              }),
          })
        } while (cursor !== '0')
      })

      return {
        clearRateLimitState,
        incrementAndRateLimitIp: ({ip, bucket, limit}) =>
          callRateLimitingCommand({
            key: `${serviceName}:rl:ip:v1:${digest(bucket, ip)}`,
            limit,
          }).pipe(Effect.provideService(RedisConnectionService, redis)),
        isIpWhitelisted: (ip) =>
          Effect.map(allowlist, (entries) =>
            entries.has(digest('allowlist', ip))
          ),
        whitelistIp: (ip: string, whitelisted: boolean) =>
          Effect.tryPromise({
            try: async () => {
              if (whitelisted) {
                await redis.sadd(WHITE_LISTED_IPS_KEY, ip)
              } else {
                await redis.srem(WHITE_LISTED_IPS_KEY, ip)
              }
            },
            catch: () =>
              new UnexpectedServerError({
                message: 'Error while updating whitelisted IPs',
              }),
          }).pipe(Effect.tap(() => invalidateAllowlist)),
      } satisfies RateLimitingOperations
    })
  )
}
