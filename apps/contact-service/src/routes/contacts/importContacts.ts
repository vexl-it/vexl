import {HttpApiBuilder} from '@effect/platform/index'
import {type ServerHashedNumber} from '@vexl-next/domain/src/general/ServerHashedNumber'
import {CurrentSecurity} from '@vexl-next/rest-api/src/apiSecurity'
import {ContactApiSpecification} from '@vexl-next/rest-api/src/services/contact/specification'
import {DashboardReportsService} from '@vexl-next/server-utils/src/DashboardReportsService'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {withDbTransaction} from '@vexl-next/server-utils/src/withDbTransaction'
import {Array, Effect, flow, Option, pipe} from 'effect'
import {ContactDbService} from '../../db/ContactDbService'
import {UserDbService} from '../../db/UserDbService'
import {
  hashForClient,
  serverHashPhoneNumber,
} from '../../utils/serverHashContact'
import {withUserActionRedisLock} from '../../utils/withUserActionRedisLock'
import {ImportContactsQuotaService} from './importContactsQuotaService'
import {notifyOthersAboutNewUserForked} from './utils/notifyOthersAboutNewUser'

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

          const contactsBefore = yield* pipe(
            contactDb.findContactsByHashFrom(userServerHash),
            Effect.map(
              Array.map((contact) => ({
                hashFrom: contact.hashFrom,
                hashTo: contact.hashTo,
              }))
            )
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

          const contactsReceived = yield* pipe(
            req.payload.contacts,
            // Do not allow importing myself
            Array.filter((a) => a !== security.hash),
            // Do not allow importing duplicates
            Array.dedupe,
            // convert to server-hashed contacts
            Array.map(
              flow(
                serverHashPhoneNumber,
                Effect.map((contact) => ({
                  hashFrom: userServerHash,
                  hashTo: contact,
                }))
              )
            ),
            Effect.allWith({concurrency: 'unbounded'}),
            // Do not allow importing my own extra numbers
            Effect.map(
              Array.filter(
                (contact) => !Array.contains(ownExtraNumbers, contact.hashTo)
              )
            )
          )

          const newContacts = Array.differenceWith<{
            hashFrom: ServerHashedNumber
            hashTo: ServerHashedNumber
          }>((a, b) => a.hashFrom === b.hashFrom && a.hashTo === b.hashTo)(
            contactsReceived,
            contactsBefore
          )

          const contactsToInsert = req.payload.replace
            ? contactsReceived
            : newContacts

          if (req.payload.replace)
            yield* contactDb.deleteContactsByHashFrom(userServerHash)

          yield* Effect.forEach(contactsToInsert, contactDb.insertContact, {
            batching: true,
          })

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

          const phoneNumberHashesToServerToClientHash = yield* pipe(
            req.payload.contacts,
            Array.map((hashedNumber) =>
              pipe(
                serverHashPhoneNumber(hashedNumber),
                Effect.flatMap(hashForClient),
                Effect.map((serverToClientHash) => ({
                  hashedNumber,
                  serverToClientHash,
                }))
              )
            ),
            Effect.allWith({concurrency: 'unbounded'})
          )

          return {
            toReturn: {
              imported: true as const,
              message: 'ok' as const,
              phoneNumberHashesToServerToClientHash,
            },
            newContacts: Array.map(newContacts, (o) => o.hashTo),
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
