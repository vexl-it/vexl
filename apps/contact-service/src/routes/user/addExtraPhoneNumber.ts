import {HttpApiBuilder} from '@effect/platform/index'
import {CurrentSecurity} from '@vexl-next/rest-api/src/apiSecurity'
import {
  InvalidExtraPhoneNumberProofError,
  MAX_PHONE_NUMBERS_PER_ACCOUNT,
  PhoneNumberLimitReachedError,
} from '@vexl-next/rest-api/src/services/contact/contracts'
import {ContactApiSpecification} from '@vexl-next/rest-api/src/services/contact/specification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {verifyOldAuthHeaders} from '@vexl-next/server-utils/src/serverSecurity'
import {withDbTransaction} from '@vexl-next/server-utils/src/withDbTransaction'
import {Array, Effect} from 'effect'
import {ContactDbService} from '../../db/ContactDbService'
import {UserDbService} from '../../db/UserDbService'
import {serverHashPhoneNumber} from '../../utils/serverHashContact'
import {withUserActionRedisLock} from '../../utils/withUserActionRedisLock'
import {notifyOthersAboutNewUserForked} from '../contacts/utils/notifyOthersAboutNewUser'
import {findUserOrFail} from './utils/refreshUserRecord'
import {releasePhoneNumber} from './utils/releasePhoneNumber'

export const addExtraPhoneNumber = HttpApiBuilder.handler(
  ContactApiSpecification,
  'User',
  'addExtraPhoneNumber',
  (req) =>
    CurrentSecurity.pipe(
      Effect.bind('serverHash', (s) => serverHashPhoneNumber(s.hash)),
      Effect.flatMap((security) =>
        Effect.gen(function* (_) {
          const userDb = yield* _(UserDbService)
          const contactDb = yield* _(ContactDbService)

          const account = yield* _(findUserOrFail(security))
          yield* _(
            verifyOldAuthHeaders({
              publicKey: security.publicKey,
              hash: req.payload.hash,
              signature: req.payload.signature,
            }),
            Effect.catchTag('UnauthorizedError', () =>
              Effect.fail(new InvalidExtraPhoneNumberProofError())
            )
          )

          const extraNumberHash = yield* _(
            serverHashPhoneNumber(req.payload.hash)
          )
          const extraNumbers = yield* _(
            userDb.findExtraNumbersOfUser(account.id)
          )

          if (
            extraNumberHash === account.hash ||
            Array.contains(extraNumbers, extraNumberHash)
          )
            return {extraNumberHash, contactsToNotify: []}

          if (extraNumbers.length >= MAX_PHONE_NUMBERS_PER_ACCOUNT - 1)
            return yield* _(Effect.fail(new PhoneNumberLimitReachedError()))

          yield* _(releasePhoneNumber(extraNumberHash))
          yield* _(contactDb.deleteContactsByHashFrom(extraNumberHash))
          yield* _(
            contactDb.deleteContact({
              hashFrom: account.hash,
              hashTo: extraNumberHash,
            })
          )
          yield* _(
            userDb.insertExtraNumber({
              hash: extraNumberHash,
              userId: account.id,
            })
          )

          const contactsToNotify = yield* _(
            contactDb.findContactsByHashFrom(account.hash),
            Effect.map(Array.map((contact) => contact.hashTo))
          )
          return {extraNumberHash, contactsToNotify}
        }).pipe(
          withDbTransaction,
          withUserActionRedisLock(security.hash, req.payload.hash),
          Effect.tap(({extraNumberHash, contactsToNotify}) =>
            Array.isNonEmptyReadonlyArray(contactsToNotify)
              ? notifyOthersAboutNewUserForked({
                  importedHashes: contactsToNotify,
                  ownerHash: security.serverHash,
                  addedNumber: extraNumberHash,
                })
              : Effect.void
          )
        )
      ),
      Effect.as({}),
      makeEndpointEffect
    )
)
