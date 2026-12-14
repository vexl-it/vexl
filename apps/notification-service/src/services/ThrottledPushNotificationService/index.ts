import {SqlClient} from '@effect/sql'
import {type VexlNotificationTokenSecret} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {
  UnixMilliseconds0,
  unixMillisecondsNow,
} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {type MqServiceError} from '@vexl-next/server-utils/src/mqService'
import {type RedisError} from '@vexl-next/server-utils/src/RedisService'
import {type TransactionError} from '@vexl-next/server-utils/src/withDbTransaction'
import {Array, Context, Effect, Layer} from 'effect/index'
import {type ParseError} from 'effect/ParseResult'
import {notificationThrottleTtlMinutesConfig} from '../../configs'
import {type SupportedPushNotificationTask} from '../../domain'
import {PushNotificationService} from '../PushNotificationService'
import {type ExpoSdkError} from '../PushNotificationService/services/ExpoClientService/utils'
import {LastTimeIssuedForNotificationTokenDb} from './services/LastTimeIssuedForNotificationTokenDb'
import {NotificationWaitingToBeIssuedForNotificationToken} from './services/NotificationWaitingToBeIssuedForNotificationToken'
import {
  EnqueueProcessNotifications,
  processThrottledNotificationsJobId,
  scheduleThrottledNotificationProducerLayer,
} from './services/ThrottledNotificationMq'
import {lockOnNotificationToken} from './utils'

export interface ThrottledPushNotificationServiceOperations {
  issuePushNotification: (
    task: SupportedPushNotificationTask
  ) => Effect.Effect<
    void,
    MqServiceError | ExpoSdkError | ParseError | RedisError | TransactionError
  >
  getPendingNotificationsAndCancelThrottleTimeout: (
    token: VexlNotificationTokenSecret
  ) => Effect.Effect<
    readonly SupportedPushNotificationTask[],
    RedisError | TransactionError
  >
}

export class ThrottledPushNotificationService extends Context.Tag(
  'ThrottledPushNotificationService'
)<
  ThrottledPushNotificationService,
  ThrottledPushNotificationServiceOperations
>() {
  static Live = Layer.effect(
    ThrottledPushNotificationService,
    Effect.gen(function* (_) {
      const pushNotificationService = yield* _(PushNotificationService)
      const lastTimeIssuedForNotificationTokenDb = yield* _(
        LastTimeIssuedForNotificationTokenDb
      )
      const notificationWaitingToBeIssuedForNotificationTokenDb = yield* _(
        NotificationWaitingToBeIssuedForNotificationToken
      )

      const sql = yield* _(SqlClient.SqlClient)

      const throttleTtlMinutes = yield* _(notificationThrottleTtlMinutesConfig)
      const throttleEnabled = throttleTtlMinutes !== -1
      const throttleTtlMs = throttleTtlMinutes * 60 * 1000

      const scheduleThrottleSend = yield* _(EnqueueProcessNotifications)

      return {
        issuePushNotification: (task: SupportedPushNotificationTask) =>
          Effect.gen(function* (_) {
            const lastTimeIssued = yield* _(
              lastTimeIssuedForNotificationTokenDb.getLastTimeIssuedForNotificationToken(
                task.notificationToken
              ),
              Effect.catchTag('NoSuchElementException', () =>
                Effect.succeed(UnixMilliseconds0)
              )
            )

            if (
              throttleEnabled &&
              // Notification was issued recently, so we throttle it
              lastTimeIssued + throttleTtlMs > Date.now()
            ) {
              yield* _(
                notificationWaitingToBeIssuedForNotificationTokenDb.addNotificationToWaitingList(
                  task
                )
              )
            } else {
              yield* _(
                notificationWaitingToBeIssuedForNotificationTokenDb.getAndClearWaitingListForToken(
                  task.notificationToken
                ),
                Effect.map(Array.append(task)),
                Effect.flatMap(
                  pushNotificationService.sendNotificationViaExpoNotification
                ),
                Effect.zipLeft(
                  lastTimeIssuedForNotificationTokenDb.setLastTimeIssuedForNotificationToken(
                    task.notificationToken,
                    unixMillisecondsNow()
                  )
                )
              )
            }

            if (throttleEnabled) {
              yield* _(
                scheduleThrottleSend(
                  {token: task.notificationToken},
                  {
                    delay: throttleTtlMs,
                    jobId: processThrottledNotificationsJobId(
                      task.notificationToken
                    ),
                  }
                )
              )
            }
          }).pipe(
            lockOnNotificationToken(task.notificationToken),
            Effect.provideService(SqlClient.SqlClient, sql)
          ),
        getPendingNotificationsAndCancelThrottleTimeout: (
          token: VexlNotificationTokenSecret
        ) =>
          Effect.gen(function* (_) {
            yield* _(
              lastTimeIssuedForNotificationTokenDb.deleteLastTimeIssuedForNotificationToken(
                token
              )
            )
            return yield* _(
              notificationWaitingToBeIssuedForNotificationTokenDb.getAndClearWaitingListForToken(
                token
              )
            )
          }).pipe(
            lockOnNotificationToken(token),
            Effect.provideService(SqlClient.SqlClient, sql)
          ),
      }
    })
  ).pipe(
    Layer.provideMerge(PushNotificationService.Live),
    Layer.provideMerge(LastTimeIssuedForNotificationTokenDb.Live),
    Layer.provideMerge(NotificationWaitingToBeIssuedForNotificationToken.Live),
    Layer.provide(scheduleThrottledNotificationProducerLayer)
  )
}
