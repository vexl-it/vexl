import {Effect, Option, Stream} from 'effect'
import Redis from 'ioredis'
import {redisConnectionChanges} from './redisConnectionChanges'

it('keeps AUTH arguments out of Redis connection logs', async () => {
  const redis = new Redis({lazyConnect: true})
  const error = Object.assign(new Error('Authentication failed'), {
    name: 'ReplyError',
    command: {name: 'auth', args: ['default', 'synthetic-password']},
  })

  redis.on('newListener', (event) => {
    if (event === 'error') {
      queueMicrotask(() => {
        redis.emit('error', error)
      })
    }
  })
  const next = await Effect.runPromise(
    Stream.runHead(redisConnectionChanges(redis))
  )

  expect(Option.getOrThrow(next)).toEqual({
    event: 'error',
    error: 'ReplyError',
  })
})
