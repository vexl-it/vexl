import {Effect, flow, type Scope} from 'effect'
import IORedis, {type RedisOptions} from 'ioredis'
import {SettingUpRedisConnectionError} from './domain'
import {waitForRedisConnection} from './waitForRedisConnection'

export const createRedisAndConnect = (
  options: RedisOptions
): Effect.Effect<IORedis, SettingUpRedisConnectionError, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.try({
      try: () =>
        new IORedis({
          ...options,
          db: 0,
          maxRetriesPerRequest: null,
        }),
      catch: (e) =>
        new SettingUpRedisConnectionError({
          message: 'Error while setting up redis connection',
          cause: e,
        }),
    }).pipe(
      Effect.flatMap(
        flow(
          waitForRedisConnection('10 seconds'),
          Effect.catchAll(
            (e) =>
              new SettingUpRedisConnectionError({
                message:
                  'Error while connecting to redis - while waiting for connection to be ready',
                cause: e,
              })
          )
        )
      ),
      Effect.tap((connection) =>
        Effect.logInfo('Redis connection established', {
          status: connection.status,
        })
      )
    ),
    (redisConnection) =>
      Effect.zip(
        Effect.sync(async () => {
          redisConnection.disconnect(false)
        }).pipe(Effect.exit, Effect.ignore),
        Effect.log('Redis connection closed')
      )
  )
