import {Array, Effect} from 'effect'
import {atom} from 'jotai'
import {apiAtom} from '../../api'
import {sessionDataOrDummyAtom} from '../session'
import {sessionHasPhoneNumber} from '../session/sessionPhoneNumbers'
import {dropPhoneNumbersFromSessionActionAtom} from './dropPhoneNumbersFromSessionActionAtom'
import {findDetachedExtraPhoneNumbers} from './findDetachedExtraPhoneNumbers'
import {addLostPhoneNumbersToNoticeActionAtom} from './lostPhoneNumbersNotice'

/**
 * Drops the extra numbers someone else took over and tells the user. Any
 * error leaves the session as it is.
 */
export const dropDetachedExtraPhoneNumbersActionAtom = atom(
  null,
  (get, set): Effect.Effect<void> =>
    findDetachedExtraPhoneNumbers(
      get(apiAtom).contact,
      get(sessionDataOrDummyAtom)
    ).pipe(
      Effect.flatMap((detached) => {
        // Numbers removed while the check ran are no longer in the session
        const lost = Array.filter(detached, (one) =>
          sessionHasPhoneNumber(get(sessionDataOrDummyAtom), one)
        )
        if (!Array.isNonEmptyReadonlyArray(lost)) return Effect.void

        console.log('🦋 🚨 Some extra phone numbers were taken over. Dropping.')
        set(addLostPhoneNumbersToNoticeActionAtom, lost)
        return set(dropPhoneNumbersFromSessionActionAtom, lost)
      }),
      Effect.catchAll((e) =>
        Effect.sync(() => {
          console.warn('🦋 Checking extra phone numbers failed', e._tag)
        })
      )
    )
)
