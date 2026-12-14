import {HttpApiBuilder} from '@effect/platform/index'
import {
  EventId,
  type CmsEvent,
  type CmsStatus,
} from '@vexl-next/domain/src/general/cms'
import {
  type NotFoundError,
  type UnexpectedServerError,
} from '@vexl-next/domain/src/general/commonErrors'
import {generateUuid} from '@vexl-next/domain/src/utility/Uuid.brand'
import {ContentInternalApiSpecification} from '@vexl-next/rest-api/src/services/content/internalSpecification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {Effect, pipe, Schema} from 'effect'
import {EventsDbService} from '../../db/EventsDbService'
import {orNotFound} from './orNotFound'

export const listEventsHandler = HttpApiBuilder.handler(
  ContentInternalApiSpecification,
  'Cms',
  'listEvents',
  () =>
    Effect.gen(function* () {
      const events = yield* pipe(
        EventsDbService,
        Effect.flatMap((db) => db.listAllEvents)
      )
      return {events}
    }).pipe(Effect.withSpan('listEvents'), makeEndpointEffect)
)

export const createEventHandler = HttpApiBuilder.handler(
  ContentInternalApiSpecification,
  'Cms',
  'createEvent',
  (req) =>
    Effect.gen(function* () {
      const event: CmsEvent = {
        ...req.payload,
        id: Schema.decodeSync(EventId)(generateUuid()),
        status: 'draft',
      }
      yield* pipe(
        EventsDbService,
        Effect.flatMap((db) => db.insertEvent(event))
      )
      return event
    }).pipe(Effect.withSpan('createEvent'), makeEndpointEffect)
)

export const updateEventHandler = HttpApiBuilder.handler(
  ContentInternalApiSpecification,
  'Cms',
  'updateEvent',
  (req) =>
    Effect.gen(function* () {
      return yield* pipe(
        EventsDbService,
        Effect.flatMap((db) =>
          db.updateEvent({id: req.path.id, input: req.payload})
        ),
        orNotFound
      )
    }).pipe(Effect.withSpan('updateEvent'), makeEndpointEffect)
)

const setEventStatus = (
  id: EventId,
  status: CmsStatus
): Effect.Effect<
  CmsEvent,
  UnexpectedServerError | NotFoundError,
  EventsDbService
> =>
  Effect.gen(function* () {
    return yield* pipe(
      EventsDbService,
      Effect.flatMap((db) => db.setEventStatus({id, status})),
      orNotFound
    )
  }).pipe(Effect.withSpan('setEventStatus'), makeEndpointEffect)

export const publishEventHandler = HttpApiBuilder.handler(
  ContentInternalApiSpecification,
  'Cms',
  'publishEvent',
  (req) => setEventStatus(req.path.id, 'published')
)

export const unpublishEventHandler = HttpApiBuilder.handler(
  ContentInternalApiSpecification,
  'Cms',
  'unpublishEvent',
  (req) => setEventStatus(req.path.id, 'draft')
)

export const deleteEventHandler = HttpApiBuilder.handler(
  ContentInternalApiSpecification,
  'Cms',
  'deleteEvent',
  (req) =>
    Effect.gen(function* () {
      yield* pipe(
        EventsDbService,
        Effect.flatMap((db) => db.deleteEvent(req.path.id)),
        orNotFound
      )
      return {}
    }).pipe(Effect.withSpan('deleteEvent'), makeEndpointEffect)
)
