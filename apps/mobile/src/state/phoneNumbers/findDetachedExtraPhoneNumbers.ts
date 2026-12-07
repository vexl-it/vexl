import {type E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {type ContactApi} from '@vexl-next/rest-api/src/services/contact'
import {Array, Effect, pipe} from 'effect'
import {type SessionV2} from '../../brands/Session.brand'

/**
 * Extra numbers of the session that contact-service no longer attaches to the
 * account, because someone else took them over. No request without extra
 * numbers.
 */
export const findDetachedExtraPhoneNumbers = (
  contactApi: ContactApi,
  session: SessionV2
): Effect.Effect<
  readonly E164PhoneNumber[],
  Effect.Effect.Error<ReturnType<ContactApi['checkExtraPhoneNumbers']>>
> => {
  const extraPhoneNumbers = session.extraPhoneNumbers ?? []
  if (!Array.isNonEmptyReadonlyArray(extraPhoneNumbers))
    return Effect.succeed([])

  return contactApi
    .checkExtraPhoneNumbers({
      hashes: Array.map(
        extraPhoneNumbers,
        (one) => one.sessionCredentials.hash
      ),
    })
    .pipe(
      Effect.map(({attachedHashes}) =>
        pipe(
          extraPhoneNumbers,
          Array.filter(
            (one) =>
              !Array.contains(attachedHashes, one.sessionCredentials.hash)
          ),
          Array.map((one) => one.phoneNumber)
        )
      )
    )
}
