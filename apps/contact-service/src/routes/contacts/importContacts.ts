import {HttpApiBuilder} from '@effect/platform/index'
import {CurrentSecurity} from '@vexl-next/rest-api/src/apiSecurity'
import {ContactApiSpecification} from '@vexl-next/rest-api/src/services/contact/specification'
import {DashboardReportsService} from '@vexl-next/server-utils/src/DashboardReportsService'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {withDbTransaction} from '@vexl-next/server-utils/src/withDbTransaction'
import {Array, Effect, Option, pipe} from 'effect'
import {ContactDbService} from '../../db/ContactDbService'
import {UserDbService} from '../../db/UserDbService'
import {
  hashForClient,
  serverHashPhoneNumber,
} from '../../utils/serverHashContact'
import {withUserActionRedisLock} from '../../utils/withUserActionRedisLock'
import {ImportContactsQuotaService} from './importContactsQuotaService'
import {notifyOthersAboutNewUserForked} from './utils/notifyOthersAboutNewUser'

const hashConcurrency = 128
const insertBatchSize = 1000

export const importContacts = HttpApiBuilder.handler(
  ContactApiSpecification,
  'Contact',
  'importContacts',
  (req) =>
    CurrentSecurity.pipe(
      Effect.bind('userServerHash', (s) => serverHashPhoneNumber(s.hash)),
      Effect.flatMap((security) =>
        Effect.gen(function* () {
          const contactDb = yield* ContactDbService
          const userDb = yield* UserDbService
          const importContactsQuotaService = yield* ImportContactsQuotaService

          const userServerHash = security.userServerHash

          // The Redis lock can expire before a slow import commits.
          yield* contactDb.lockContactsByHashFrom(userServerHash)

          const contactsBefore = yield* pipe(
            contactDb.findContactsByHashFrom(userServerHash),
            Effect.map((rows) => new Set(Array.map(rows, (row) => row.hashTo)))
          )

          const ownExtraNumbers = yield* pipe(
            userDb.findUserByHash(userServerHash),
            Effect.flatMap(
              Option.match({
                onNone: () => Effect.succeed([]),
                onSome: (user) => userDb.findExtraNumbersOfUser(user.id),
              })
            )
          )

          const serverHashes = yield* Effect.forEach(
            req.payload.contacts,
            serverHashPhoneNumber,
            {
              concurrency: hashConcurrency,
            }
          )
          const contactsReceived = Array.filter(
            new Set(serverHashes),
            (hash) =>
              hash !== userServerHash && !Array.contains(ownExtraNumbers, hash)
          )
          const newContacts = Array.filter(
            contactsReceived,
            (hash) => !contactsBefore.has(hash)
          )

          const contactsToInsert = req.payload.replace
            ? contactsReceived
            : newContacts

          if (req.payload.replace)
            yield* contactDb.deleteContactsByHashFrom(userServerHash)

          for (const batch of Array.chunksOf(
            contactsToInsert,
            insertBatchSize
          )) {
            yield* Effect.forEach(
              batch,
              (hashTo) =>
                contactDb.insertContact({hashFrom: userServerHash, hashTo}),
              {batching: true, discard: true}
            )
          }

          yield* Effect.log('New contacts. Notifying', {
            count: newContacts.length,
          })

          yield* importContactsQuotaService.checkAndIncrementImportContactsQuota(
            userServerHash
          )(newContacts.length)

          yield* pipe(
            DashboardReportsService,
            Effect.flatMap((service) => service.reportContactsImported())
          )

          const clientHashes = yield* Effect.forEach(
            serverHashes,
            hashForClient,
            {
              concurrency: hashConcurrency,
            }
          )

          return {
            toReturn: {
              imported: true,
              message: 'ok',
              phoneNumberHashesToServerToClientHash: Array.zipWith(
                req.payload.contacts,
                clientHashes,
                (hashedNumber, serverToClientHash) => ({
                  hashedNumber,
                  serverToClientHash,
                })
              ),
            },
            newContacts,
          }
        }).pipe(
          Effect.withSpan('Import contacts'),
          withDbTransaction,
          withUserActionRedisLock(security.hash),
          Effect.tap(({newContacts}) =>
            // Need to do this after the DB transaction is committed
            notifyOthersAboutNewUserForked({
              importedHashes: newContacts,
              ownerHash: security.userServerHash,
            })
          ),
          Effect.map(({toReturn}) => toReturn)
        )
      ),
      makeEndpointEffect
    )
)
