import {Effect, type Scope} from 'effect'
import Redis, {type RedisOptions} from 'ioredis'
import {SettingUpRedisConnectionError} from './domain'
import {waitForRedisConnection} from './waitForRedisConnection'

const connect = (
  create: () => Redis
): Effect.Effect<Redis, SettingUpRedisConnectionError, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.try({
      try: create,
      catch: () =>
        new SettingUpRedisConnectionError({
          message: 'Redis client setup failed',
          cause: 'Check REDIS_URL',
        }),
    }),
    (redis) =>
      Effect.sync(() => {
        redis.disconnect()
      })
  ).pipe(
    Effect.flatMap(waitForRedisConnection),
    Effect.timeoutFail({
      duration: '10 seconds',
      onTimeout: () =>
        new SettingUpRedisConnectionError({
          message: 'Redis connection timed out',
          cause: 'Client did not become ready in 10 seconds',
        }),
    })
  )

export const createRedisAndConnect = (
  options: RedisOptions
): Effect.Effect<Redis, SettingUpRedisConnectionError, Scope.Scope> =>
  connect(() => new Redis({...options, db: 0, maxRetriesPerRequest: null}))

export const duplicateRedisAndConnect = (
  client: Redis,
  options?: RedisOptions
): Effect.Effect<Redis, SettingUpRedisConnectionError, Scope.Scope> =>
  connect(() => client.duplicate(options))
