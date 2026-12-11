import {type VexlNotificationToken} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {type NotificationApi} from '@vexl-next/rest-api/src/services/notification'
import {Duration, Effect} from 'effect'
import reportErrorFromResourcesUtils from '../reportErrorFromResourcesUtils'

// Bounds the background notification request, so it cannot hang forever.
const NOTIFICATION_TIMEOUT = Duration.seconds(30)

interface NotificationArgs {
  notificationToken?: VexlNotificationToken | undefined
  notificationApi: Pick<NotificationApi, 'issueNotification'>
  sendSystemNotification: boolean
}

export function callWithNotificationService<A, E>(
  send: Effect.Effect<A, E>,
  {notificationApi, notificationToken, sendSystemNotification}: NotificationArgs
): Effect.Effect<A, E> {
  if (!notificationToken) return send

  // The message is already delivered, so the caller does not wait for
  // the best effort notification.
  return Effect.tap(send, () =>
    Effect.forkDaemon(
      notificationApi
        .issueNotification({
          notificationToken,
          sendNewChatMessageNotification: sendSystemNotification,
        })
        .pipe(
          Effect.timeout(NOTIFICATION_TIMEOUT),
          Effect.catchAll((e) =>
            Effect.sync(() => {
              reportErrorFromResourcesUtils(
                'warn',
                new Error('Error issuing notificiation'),
                {e}
              )
            })
          )
        )
    )
  )
}
