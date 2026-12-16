import {type Duration, Effect} from 'effect'

/** Keep successful responses in memory, retry failures on the next request. */
export function cacheSuccess<A, E>(
  request: Effect.Effect<A, E>,
  ttl: Duration.DurationInput
): () => Promise<A> {
  const [cached, invalidate] = Effect.runSync(
    Effect.cachedInvalidateWithTTL(request, ttl)
  )
  return async () =>
    await Effect.runPromise(Effect.tapError(cached, () => invalidate))
}
