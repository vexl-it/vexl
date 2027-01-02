import {HttpApi, HttpApiEndpoint, HttpApiGroup} from '@effect/platform/index'
import {
  NotFoundError,
  UnexpectedServerError,
} from '@vexl-next/domain/src/general/commonErrors'
import {MaxExpectedDailyCall} from '../../MaxExpectedDailyCountAnnotation'
import {RateLimitingMiddleware} from '../../rateLimititing'
import {
  GetGeocodedCoordinatesRequest,
  GetGeocodedCoordinatesResponse,
  GetLocalizedAddressesRequest,
  GetLocalizedAddressesResponse,
  GetLocationSuggestionsRequest,
  GetLocationSuggestionsResponse,
  LocationNotFoundError,
} from './contracts'

export const GetLocationSuggestionEndpoint = HttpApiEndpoint.get(
  'getLocationSuggestion',
  '/suggest'
)
  .setUrlParams(GetLocationSuggestionsRequest)
  .addSuccess(GetLocationSuggestionsResponse)
  .addError(LocationNotFoundError, {status: 404})
  .annotate(MaxExpectedDailyCall, 50)

export const GetGeocodedCoordinatesEndpoint = HttpApiEndpoint.get(
  'getGeocodedCoordinates',
  '/geocode'
)
  .setUrlParams(GetGeocodedCoordinatesRequest)
  .addSuccess(GetGeocodedCoordinatesResponse)
  .addError(LocationNotFoundError, {status: 404})
  .annotate(MaxExpectedDailyCall, 50)

export const GetLocationSuggestionV2Endpoint = HttpApiEndpoint.get(
  'getLocationSuggestionV2',
  '/api/v2/suggest'
)
  .setUrlParams(GetLocationSuggestionsRequest)
  .addSuccess(GetLocationSuggestionsResponse)
  .addError(LocationNotFoundError, {status: 404})
  .annotate(MaxExpectedDailyCall, 50)

export const GetGeocodedCoordinatesV2Endpoint = HttpApiEndpoint.get(
  'getGeocodedCoordinatesV2',
  '/api/v2/geocode'
)
  .setUrlParams(GetGeocodedCoordinatesRequest)
  .addSuccess(GetGeocodedCoordinatesResponse)
  .addError(LocationNotFoundError, {status: 404})
  .annotate(MaxExpectedDailyCall, 50)

export const GetLocalizedAddressesEndpoint = HttpApiEndpoint.get(
  'getLocalizedAddresses',
  '/api/v2/localized-addresses'
)
  .setUrlParams(GetLocalizedAddressesRequest)
  .addSuccess(GetLocalizedAddressesResponse)
  .addError(LocationNotFoundError, {status: 404})
  .annotate(MaxExpectedDailyCall, 50)

const RootGroup = HttpApiGroup.make('root', {topLevel: true})
  .add(GetLocationSuggestionEndpoint)
  .add(GetGeocodedCoordinatesEndpoint)
  .add(GetLocationSuggestionV2Endpoint)
  .add(GetGeocodedCoordinatesV2Endpoint)
  .add(GetLocalizedAddressesEndpoint)

export const LocationApiSpecification = HttpApi.make('Location Service')
  .add(RootGroup.middlewareEndpoints(RateLimitingMiddleware))
  .addError(NotFoundError, {status: 404})
  .addError(UnexpectedServerError, {status: 500})
