import {type ServerHashedNumber} from '@vexl-next/domain/src/general/ServerHashedNumber'
import {Array, Effect} from 'effect'
import {UserNotificationService} from '../../../services/UserNotificationService'

export const notifyOthersAboutNewUserForked = ({
  importedHashes,
  ownerHash,
  addedNumber,
}: {
  importedHashes: readonly ServerHashedNumber[]
  ownerHash: ServerHashedNumber
  // Notifies only the imported contacts who saved this number of the owner
  addedNumber?: ServerHashedNumber
}): Effect.Effect<void, never, UserNotificationService> =>
  Effect.gen(function* (_) {
    const userNotificationService = yield* _(UserNotificationService)

    yield* _(
      userNotificationService.notifyOthersAboutNewUser(
        importedHashes,
        ownerHash,
        addedNumber === undefined ? undefined : {addedNumber}
      )
    )

    yield* _(Effect.logInfo('Notified others about new user'))
  }).pipe(
    Effect.withSpan('Notify others about new user', {
      attributes: {
        hashesLength: Array.length(importedHashes),
        userHash: ownerHash,
      },
    }),
    Effect.forkDaemon,
    Effect.ignore
  )
