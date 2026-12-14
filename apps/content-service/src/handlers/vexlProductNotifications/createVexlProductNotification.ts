import {HttpApiBuilder} from '@effect/platform/index'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {ContentInternalApiSpecification} from '@vexl-next/rest-api/src/services/content/internalSpecification'
import {EnqueueVexlProductNotification} from '@vexl-next/server-utils/src/ContentServiceVexlProductNotificationMq'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {withDbTransaction} from '@vexl-next/server-utils/src/withDbTransaction'
import {Effect, pipe} from 'effect'
import {VexlProductNotificationsDbService} from '../../db/VexlProductNotificationsDbService'

export const createVexlProductNotificationHandler = HttpApiBuilder.handler(
  ContentInternalApiSpecification,
  'VexlProductNotifications',
  'createVexlProductNotification',
  (req) =>
    Effect.gen(function* () {
      const db = yield* VexlProductNotificationsDbService
      const enqueueVexlProductNotification =
        yield* EnqueueVexlProductNotification
      const normalizedVexlProductNotification = {
        ...req.payload.vexlProductNotification,
        issuePushNotification: req.payload.issuePushNotification,
      }
      const vexlProductNotification = yield* Effect.gen(function* () {
        const inserted = yield* db.insertVexlProductNotification({
          vexlProductNotification: normalizedVexlProductNotification,
        })

        if (req.payload.issuePushNotification) {
          yield* pipe(
            enqueueVexlProductNotification(inserted),
            Effect.catchAll((e) =>
              Effect.zipRight(
                Effect.logError(
                  'Failed to enqueue Vexl product notification',
                  e
                ),
                Effect.fail(
                  new UnexpectedServerError({
                    status: 500,
                    cause: e,
                    message: 'Failed to enqueue Vexl product notification push',
                  })
                )
              )
            )
          )
        }

        return inserted
      }).pipe(withDbTransaction)

      return {vexlProductNotification}
    }).pipe(
      Effect.withSpan('createVexlProductNotificationHandler'),
      makeEndpointEffect
    )
)
