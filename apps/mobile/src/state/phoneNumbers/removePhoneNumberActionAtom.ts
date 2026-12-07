import {type E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {Array, Effect} from 'effect'
import {atom} from 'jotai'
import {apiAtom} from '../../api'
import {updateAndReencryptAllConnectionsActionAtom} from '../connections/atom/updateAndReencryptAllConnectionsActionAtom'
import {sessionDataOrDummyAtom} from '../session'
import {
  PhoneNumberNotInAccountError,
  removePhoneNumbersFromSession,
} from '../session/sessionPhoneNumbers'
import {dropPhoneNumbersFromSessionActionAtom} from './dropPhoneNumbersFromSessionActionAtom'

/**
 * Detaches an extra number from the account on contact-service and removes it
 * from the session.
 */
export const removePhoneNumberActionAtom = atom(
  null,
  (get, set, phoneNumber: E164PhoneNumber) =>
    Effect.gen(function* (_) {
      const session = get(sessionDataOrDummyAtom)
      // Fails before touching the server when the number can't be removed
      yield* _(removePhoneNumbersFromSession(session, [phoneNumber]))

      const toRemove = yield* _(
        Array.findFirst(
          session.extraPhoneNumbers ?? [],
          (one) => one.phoneNumber === phoneNumber
        ),
        Effect.mapError(() => new PhoneNumberNotInAccountError())
      )
      yield* _(
        get(apiAtom).contact.removeExtraPhoneNumber({
          hash: toRemove.sessionCredentials.hash,
        })
      )

      yield* _(set(dropPhoneNumbersFromSessionActionAtom, [phoneNumber]))

      yield* _(set(updateAndReencryptAllConnectionsActionAtom, {}))
    })
)
