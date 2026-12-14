import {HttpApiBuilder} from '@effect/platform/index'
import {LocationApiSpecification} from '@vexl-next/rest-api/src/services/location/specification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {Effect} from 'effect'
import {GeocodingService} from '../geocoding'
import {GoogleMapsService} from '../utils/googleMapsApi'

export const getGeocodedCoordinatesHandler = HttpApiBuilder.handler(
  LocationApiSpecification,
  'root',
  'getGeocodedCoordinates',
  (req) =>
    Effect.gen(function* () {
      const maps = yield* GoogleMapsService
      return yield* maps.queryGeocode(req.urlParams)
    }).pipe(
      Effect.withSpan('getGeocodedCoordinatesHandler'),
      makeEndpointEffect
    )
)

export const getLocationSuggestionHandler = HttpApiBuilder.handler(
  LocationApiSpecification,
  'root',
  'getLocationSuggestion',
  (req) =>
    Effect.gen(function* () {
      const maps = yield* GoogleMapsService
      return yield* maps.querySuggest(req.urlParams)
    }).pipe(Effect.withSpan('getLocationSuggestionHandler'), makeEndpointEffect)
)

export const getGeocodedCoordinatesV2Handler = HttpApiBuilder.handler(
  LocationApiSpecification,
  'root',
  'getGeocodedCoordinatesV2',
  (req) =>
    Effect.gen(function* () {
      const geocoding = yield* GeocodingService
      return yield* geocoding.queryGeocode(req.urlParams)
    }).pipe(
      Effect.withSpan('getGeocodedCoordinatesV2Handler'),
      makeEndpointEffect
    )
)

export const getLocationSuggestionV2Handler = HttpApiBuilder.handler(
  LocationApiSpecification,
  'root',
  'getLocationSuggestionV2',
  (req) =>
    Effect.gen(function* () {
      const geocoding = yield* GeocodingService
      return yield* geocoding.querySuggest(req.urlParams)
    }).pipe(
      Effect.withSpan('getLocationSuggestionV2Handler'),
      makeEndpointEffect
    )
)

export const getLocalizedAddressesHandler = HttpApiBuilder.handler(
  LocationApiSpecification,
  'root',
  'getLocalizedAddresses',
  (req) =>
    Effect.gen(function* () {
      const geocoding = yield* GeocodingService
      return yield* geocoding.queryLocalizedAddresses(req.urlParams)
    }).pipe(Effect.withSpan('getLocalizedAddressesHandler'), makeEndpointEffect)
)
