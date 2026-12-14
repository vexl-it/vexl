import {Effect, pipe} from 'effect/index'
import {
  FIVE_MINUTES_MS,
  InAppLoadingTaskError,
  registerInAppLoadingTask,
} from '../../utils/inAppLoadingTasks'
import {afterRefreshUserUnlessAccountMoved} from '../refreshUserOnContactServiceInAppBackgroundTask'
import loadAndNormalizeContactsFromDeviceActionAtom from './atom/loadAndNormalizeContactsFromDeviceActionAtom'
import {removeContactsDeletedFromPhoneActionAtom} from './atom/removeContactsDeletedFromPhoneActionAtom'
import {areContactsPermissionsAlreadyGranted} from './utils'

export const loadContactsFromDeviceActionAtomInAppLoadingTaskId =
  registerInAppLoadingTask({
    name: 'loadContactsFromDevice',
    dependsOn: [afterRefreshUserUnlessAccountMoved],
    requirements: {
      requiresUserLoggedIn: true,
      runOn: 'resume',
      minTimeBetweenRunsMs: FIVE_MINUTES_MS,
    },
    task: (store) =>
      Effect.gen(function* () {
        const contactsPermissionsAlreadyGranted = yield* pipe(
          areContactsPermissionsAlreadyGranted(),
          Effect.catchAll(() => Effect.succeed(false))
        )

        if (!contactsPermissionsAlreadyGranted) return

        const contactsLoaded = yield* store
          .set(loadAndNormalizeContactsFromDeviceActionAtom)
          .pipe(
            Effect.catchAll((error) => {
              if (error._tag === 'UnknownContactsError') {
                return Effect.succeed(false)
              }

              return Effect.fail(
                new InAppLoadingTaskError({
                  message: 'Error while loading contacts from device',
                  cause: error,
                })
              )
            })
          )

        if (contactsLoaded)
          yield* store.set(removeContactsDeletedFromPhoneActionAtom)
      }),
  })
