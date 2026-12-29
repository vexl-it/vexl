import {Schema} from 'effect'
import {Base64String} from '../utility/Base64String.brand'
import {UriString} from '../utility/UriString.brand'
import {DeanonymizedUser} from './DeanonymizedUser'

/**
 * Apps before 26.9.5 reveal identity with REQUEST_REVEAL and APPROVE_REVEAL
 * messages, which carry the photo inside of `deanonymizedUser`. Such messages,
 * as well as DISAPPROVE_REVEAL and contact reveals, are only received. Newer
 * apps reveal identity and contact in the trade checklist.
 *
 * Once those apps are no longer supported, remove this file and the reveal
 * from `ChatMessagePayload`. Stored reveals don't depend on it.
 */
export const LegacyRevealedUser = Schema.Struct({
  ...DeanonymizedUser.fields,
  imageBase64: Schema.optional(Base64String),
})
type LegacyRevealedUser = typeof LegacyRevealedUser.Type

export function separateRevealPhoto(user: LegacyRevealedUser | undefined): {
  deanonymizedUser?: DeanonymizedUser
  image?: UriString
} {
  if (!user) return {}

  const {imageBase64, ...deanonymizedUser} = user
  if (!imageBase64) return {deanonymizedUser}

  return {
    deanonymizedUser,
    image: Schema.decodeSync(UriString)(`data:image/jpg;base64,${imageBase64}`),
  }
}
