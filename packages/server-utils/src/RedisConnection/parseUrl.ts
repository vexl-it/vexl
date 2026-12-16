import {Effect} from 'effect'
import {type RedisOptions} from 'ioredis'
import {SettingUpRedisConnectionError} from './domain'

export const parseUrl = (
  urlString: string
): Effect.Effect<RedisOptions, SettingUpRedisConnectionError> =>
  Effect.try({
    try: () => {
      const {protocol, hostname, port, username, password} = new URL(urlString)
      if (!hostname || (protocol !== 'redis:' && protocol !== 'rediss:')) {
        throw new Error('Expected a Redis URL')
      }

      return {
        host: hostname.replace(/^\[|\]$/g, ''),
        port: Number(port || 6379),
        username: decodeURIComponent(username) || undefined,
        password: decodeURIComponent(password) || undefined,
        ...(protocol === 'rediss:' && {tls: {}}),
      }
    },
    catch: () =>
      new SettingUpRedisConnectionError({
        message: 'Invalid Redis configuration',
        cause: 'Check REDIS_URL',
      }),
  })
