import {HttpApi, type HttpApiGroup} from '@effect/platform/index'
import {MaxExpectedDailyCall} from '@vexl-next/rest-api/src/MaxExpectedDailyCountAnnotation'
import {
  Array,
  Context,
  Effect,
  Option,
  Schedule,
  type Scope,
} from 'effect/index'
import {makeRateLimitMetrics, type EndpointLimit} from '../metrics'

export type RateLimitedApi<E> = HttpApi.HttpApi<
  string,
  HttpApiGroup.HttpApiGroup.Any,
  E,
  unknown
>

type Policy = EndpointLimit & {readonly bucket: string}

interface Route {
  readonly method: string
  readonly path: string
}

const routeKey = ({method, path}: Route): string => `${method} ${path}`

export const makeEndpointLimitLookup = <E>(
  spec: RateLimitedApi<E>,
  rateLimitPerIpMultiplier: number,
  service: string
): Effect.Effect<(route: Route) => Policy | undefined, never, Scope.Scope> => {
  const limits = new Map<string, Policy>()
  HttpApi.reflect(spec, {
    onGroup: () => {},
    onEndpoint: ({endpoint}) => {
      const count = Context.getOption(
        endpoint.annotations,
        MaxExpectedDailyCall
      )
      if (Option.isSome(count)) {
        const bucket = routeKey(endpoint)
        limits.set(bucket, {
          bucket,
          ...makeRateLimitMetrics({
            service,
            method: endpoint.method,
            path: endpoint.path,
            operation: endpoint.name,
            limit: count.value * rateLimitPerIpMultiplier,
          }),
        })
      }
    },
  })
  const endpoints = Array.fromIterable(limits.values())
  return Effect.gen(function* () {
    yield* Effect.forEach(endpoints, (endpoint) => endpoint.initialize, {
      discard: true,
    })
    yield* Effect.forEach(endpoints, (endpoint) => endpoint.publishPeak, {
      discard: true,
    }).pipe(Effect.schedule(Schedule.spaced('1 minute')), Effect.forkScoped)
    return (route: Route) => limits.get(routeKey(route))
  })
}
