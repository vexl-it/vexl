import {HashedPhoneNumber} from '@vexl-next/domain/src/general/HashedPhoneNumber.brand'
import {ImportContactsQuotaReachedError} from '@vexl-next/rest-api/src/services/contact/contracts'
import {RedisService} from '@vexl-next/server-utils/src/RedisService'
import {setAuthHeaders} from '@vexl-next/server-utils/src/tests/nodeTestingApp'
import {Array, Effect, pipe, Schema} from 'effect'
import {ContactDbService} from '../../../db/ContactDbService'
import {
  createQuotaRecordKey,
  ImportContactsQuotaRecord,
} from '../../../routes/contacts/importContactsQuotaService'
import {
  collectNewUserNotificationTokens,
  tokenOf,
} from '../../utils/extraPhoneNumbers'
import {NodeTestingApp} from '../../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../../utils/runPromiseInMockedEnvironment'
import {
  createAndImportUsersFromNetwork,
  createUserOnNetwork,
  generateKeysAndHasheForNumber,
  makeTestCommonAndSecurityHeaders,
  withEnvVar,
} from './utils'

it('keeps a single selection when replacements overlap', async () => {
  const withQuota = async (run: () => Promise<void>): Promise<void> => {
    await withEnvVar(
      'INITIAL_IMPORT_CONTACTS_COUNT_QUOTA',
      '2000',
      async () => {
        await withEnvVar('IMPORT_CONTACTS_COUNT_QUOTA', '2000', run)
      }
    )
  }

  await withQuota(async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const me = yield* generateKeysAndHasheForNumber('+420735101004')
        yield* createUserOnNetwork(me)
        yield* setAuthHeaders(me.authHeaders)
        const app = yield* NodeTestingApp
        const db = yield* ContactDbService
        const selectionSize = 500
        const selections = Array.makeBy(2, (selection) =>
          Array.makeBy(selectionSize, (i) =>
            Schema.decodeSync(HashedPhoneNumber)(`overlap-${selection}-${i}`)
          )
        )

        yield* Effect.forEach(
          selections,
          (contacts) =>
            app.Contact.importContacts({
              headers: makeTestCommonAndSecurityHeaders(me.authHeaders),
              payload: {contacts, replace: true},
            }),
          {concurrency: 'unbounded'}
        )

        const stored = yield* db.findContactsByHashFrom(me.serverHashedNumber)
        expect(stored.length).toBe(selectionSize)
      })
    )
  })
})

it('rolls back a rejected large replace and only charges and notifies for additions on retry', async () => {
  await withEnvVar('INITIAL_IMPORT_CONTACTS_COUNT_QUOTA', '2000', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const [me, retained, added] = yield* Effect.all([
          generateKeysAndHasheForNumber('+420735101001'),
          generateKeysAndHasheForNumber('+420735101002'),
          generateKeysAndHasheForNumber('+420735101003'),
        ])
        yield* createUserOnNetwork(me)
        yield* createAndImportUsersFromNetwork(retained, [me])
        yield* createAndImportUsersFromNetwork(added, [me])
        yield* setAuthHeaders(me.authHeaders)
        const app = yield* NodeTestingApp
        const db = yield* ContactDbService
        const redis = yield* RedisService
        const quota = redis.get(ImportContactsQuotaRecord)(
          createQuotaRecordKey(me.serverHashedNumber)
        )
        const stored = db
          .findContactsByHashFrom(me.serverHashedNumber)
          .pipe(
            Effect.map((rows) => new Set(Array.map(rows, (row) => row.hashTo)))
          )
        const replace = (
          contacts: readonly HashedPhoneNumber[]
        ): ReturnType<typeof app.Contact.importContacts<false>> =>
          app.Contact.importContacts({
            headers: makeTestCommonAndSecurityHeaders(me.authHeaders),
            payload: {contacts, replace: true},
          })
        const hashes = Array.makeBy(1012, (i) =>
          Schema.decodeSync(HashedPhoneNumber)(`contact-${i}`)
        )
        const previous = [...Array.take(hashes, 1001), retained.hashedNumber]
        const response = yield* replace([
          ...previous,
          me.hashedNumber,
          retained.hashedNumber,
        ])
        expect(
          Array.takeRight(response.phoneNumberHashesToServerToClientHash, 3)
        ).toEqual(
          Array.map([retained, me, retained], (user) => ({
            hashedNumber: user.hashedNumber,
            serverToClientHash: user.serverHashedNumberForClient,
          }))
        )
        const before = yield* stored
        expect(before.size).toBe(1002)

        const failed = yield* pipe(
          replace([...hashes, added.hashedNumber]),
          Effect.flip
        )
        expect(failed).toBeInstanceOf(ImportContactsQuotaReachedError)
        expect(yield* stored).toEqual(before)
        expect(yield* quota).toBe(0)

        const next = [...Array.drop(previous, 1), added.hashedNumber]
        expect(yield* collectNewUserNotificationTokens(replace(next))).toEqual([
          tokenOf(added),
        ])
        const after = yield* stored
        expect(after.size).toBe(next.length)
        expect(after.has(retained.serverHashedNumber)).toBe(true)
        expect(after.has(added.serverHashedNumber)).toBe(true)
        expect(yield* collectNewUserNotificationTokens(replace(next))).toEqual(
          []
        )
        expect(yield* quota).toBe(1)
      })
    )
  })
})
