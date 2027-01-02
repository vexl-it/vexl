import {HttpApi, type HttpApiGroup} from '@effect/platform/index'
import {MaxExpectedDailyCall} from '@vexl-next/rest-api/src/MaxExpectedDailyCountAnnotation'
import {Array, Context, Option} from 'effect/index'

export type RateLimitedApi<E> = HttpApi.HttpApi<
  string,
  HttpApiGroup.HttpApiGroup.Any,
  E,
  unknown
>

type Policy = {readonly bucket: string; readonly limit: number}

interface Route {
  readonly method: string
  readonly path: string
}

const routeKey = ({method, path}: Route): string => `${method} ${path}`

export const makeEndpointLimitLookup = <E>(
  spec: RateLimitedApi<E>,
  rateLimitPerIpMultiplier: number
): ((route: Route) => Policy | undefined) => {
  const configured: Array<Route & {limit: number}> = []
  HttpApi.reflect(spec, {
    onGroup: () => {},
    onEndpoint: ({endpoint}) => {
      const count = Context.getOption(
        endpoint.annotations,
        MaxExpectedDailyCall
      )
      if (Option.isSome(count)) {
        configured.push({
          method: endpoint.method,
          path: endpoint.path,
          limit: count.value * rateLimitPerIpMultiplier,
        })
      }
    },
  })
  const limits = new Map<string, Policy>()
  for (const routes of Object.values(
    Array.groupBy(configured, (r) => r.path)
  )) {
    for (const route of routes) {
      const key = routeKey(route)
      limits.set(key, {
        // Preserve active windows where the path already identifies one endpoint.
        bucket: routes.length === 1 ? route.path : key,
        limit: route.limit,
      })
    }
  }
  return (route) => limits.get(routeKey(route))
}
