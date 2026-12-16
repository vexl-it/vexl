import {HttpApiBuilder} from '@effect/platform/index'
import {CurrentSecurity} from '@vexl-next/rest-api/src/apiSecurity'
import {
  MAX_PHONE_NUMBERS_PER_ACCOUNT,
  PhoneNumberLimitReachedError,
} from '@vexl-next/rest-api/src/services/contact/contracts'
import {ContactApiSpecification} from '@vexl-next/rest-api/src/services/contact/specification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {withDbTransaction} from '@vexl-next/server-utils/src/withDbTransaction'
import {Array, Effect, pipe} from 'effect'
import {ContactDbService} from '../../db/ContactDbService'
import {UserDbService} from '../../db/UserDbService'
import {serverHashPhoneNumber} from '../../utils/serverHashContact'
import {withUserActionRedisLock} from '../../utils/withUserActionRedisLock'
import {notifyOthersAboutNewUserForked} from '../contacts/utils/notifyOthersAboutNewUser'
import {findUserOrFail} from './utils/refreshUserRecord'
import {releasePhoneNumber} from './utils/releasePhoneNumber'
import {verifyExtraPhoneNumberToken} from './utils/verifyExtraPhoneNumberToken'

export const addExtraPhoneNumber = HttpApiBuilder.handler(
  ContactApiSpecification,
  'User',
  'addExtraPhoneNumber',
  (req) =>
    CurrentSecurity.pipe(
      Effect.bind('serverHash', (s) => serverHashPhoneNumber(s.hash)),
      Effect.bind('extraNumberClientHash', (s) =>
        verifyExtraPhoneNumberToken(s, req.payload.token)
      ),
      Effect.flatMap((security) =>
        Effect.gen(function* () {
          const userDb = yield* UserDbService
          const contactDb = yield* ContactDbService

          const account = yield* findUserOrFail(security)
          const extraNumberHash = yield* serverHashPhoneNumber(
            security.extraNumberClientHash
          )
          const extraNumbers = yield* userDb.findExtraNumbersOfUser(account.id)

          if (
            extraNumberHash === account.hash ||
            Array.contains(extraNumbers, extraNumberHash)
          )
            return {extraNumberHash, contactsToNotify: []}

          if (extraNumbers.length >= MAX_PHONE_NUMBERS_PER_ACCOUNT - 1)
            return yield* Effect.fail(new PhoneNumberLimitReachedError())

          yield* releasePhoneNumber(extraNumberHash)
          yield* contactDb.deleteContactsByHashFrom(extraNumberHash)
          yield* contactDb.deleteContact({
            hashFrom: account.hash,
            hashTo: extraNumberHash,
          })
          yield* userDb.insertExtraNumber({
            hash: extraNumberHash,
            userId: account.id,
          })

          const contactsToNotify = yield* pipe(
            contactDb.findContactsByHashFrom(account.hash),
            Effect.map(Array.map((contact) => contact.hashTo))
          )
          return {extraNumberHash, contactsToNotify}
        }).pipe(
          withDbTransaction,
          withUserActionRedisLock(
            security.hash,
            security.extraNumberClientHash
          ),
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
