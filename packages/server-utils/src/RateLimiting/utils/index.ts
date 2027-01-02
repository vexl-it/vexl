import {HttpApi, type HttpApiGroup} from '@effect/platform/index'
import {MaxExpectedDailyCall} from '@vexl-next/rest-api/src/MaxExpectedDailyCountAnnotation'
import {Context, Option} from 'effect/index'

export type RateLimitedApi<E> = HttpApi.HttpApi<
  string,
  HttpApiGroup.HttpApiGroup.Any,
  E,
  unknown
>

interface Route {
  readonly method: string
  readonly path: string
}

const routeKey = ({method, path}: Route): string => `${method} ${path}`

export const makeEndpointLimitLookup = <E>(
  spec: RateLimitedApi<E>,
  rateLimitPerIpMultiplier: number
): ((route: Route) => number | undefined) => {
  const limits = new Map<string, number>()
  HttpApi.reflect(spec, {
    onGroup: () => {},
    onEndpoint: ({endpoint}) => {
      const count = Context.getOption(
        endpoint.annotations,
        MaxExpectedDailyCall
      )
      if (Option.isSome(count)) {
        limits.set(routeKey(endpoint), count.value * rateLimitPerIpMultiplier)
      }
    },
  })
  return (route) => limits.get(routeKey(route))
}
