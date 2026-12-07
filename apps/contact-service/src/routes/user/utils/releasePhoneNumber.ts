import {type UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {type ServerHashedNumber} from '@vexl-next/domain/src/general/ServerHashedNumber'
import {Effect, Option} from 'effect'
import {ContactDbService} from '../../../db/ContactDbService'
import {UserDbService} from '../../../db/UserDbService'

/**
 * Frees a number before someone else takes it: removes the account registered
 * with it as the main number, or detaches it from the account that has it as
 * an extra number. Returns whether an account had it as the main number.
 */
export const releasePhoneNumber = (
  hash: ServerHashedNumber
): Effect.Effect<
  boolean,
  UnexpectedServerError,
  UserDbService | ContactDbService
> =>
  Effect.gen(function* (_) {
    const userDb = yield* _(UserDbService)
    const contactDb = yield* _(ContactDbService)

    yield* _(userDb.deleteExtraNumber(hash))

    const user = yield* _(userDb.findUserByHash(hash))
    if (Option.isNone(user)) {
      yield* _(Effect.logInfo('No existing user found. Db is clean.'))
      return false
    }

    yield* _(Effect.log('Removing existing user from database'))

    yield* _(contactDb.deleteContactsByHashFrom(user.value.hash))
    yield* _(
      userDb.deleteUserByPublicKeyAndHash({
        publicKey: user.value.publicKey,
        hash: user.value.hash,
      })
    )
    return true
  }).pipe(Effect.withSpan('Release phone number'))
