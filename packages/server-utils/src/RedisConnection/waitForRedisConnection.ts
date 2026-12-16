import {Effect} from 'effect'
import type Redis from 'ioredis'
import {redisErrorCode, SettingUpRedisConnectionError} from './domain'

export const waitForRedisConnection = (
  client: Redis
): Effect.Effect<Redis, SettingUpRedisConnectionError> =>
  Effect.async<Redis, SettingUpRedisConnectionError>((resume) => {
    const cleanup = (): void => {
      client.off('ready', onReady)
      client.off('error', onError)
    }
    const onReady = (): void => {
      cleanup()
      resume(Effect.succeed(client))
    }
    const onError = (error: Error): void => {
      cleanup()
      resume(
        Effect.fail(
          new SettingUpRedisConnectionError({
            message: 'Redis connection failed',
            cause: redisErrorCode(error),
          })
        )
      )
    }
    if (client.status === 'ready') {
      resume(Effect.succeed(client))
      return
    }
    client.on('ready', onReady)
    client.on('error', onError)
    return Effect.sync(cleanup)
  })
