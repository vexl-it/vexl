import {SqlClient} from '@effect/sql'
import {addTestHeaders} from '@vexl-next/server-utils/src/tests/nodeTestingApp'
import {Array, Effect} from 'effect'
import {banNumbers} from '../../utils/bannedNumbers'
import {
  addExtraNumber,
  collectNewUserNotificationTokens,
  commonWith,
  fetchAllContacts,
  fetchCommonConnections,
  keysOf,
  removeExtraNumber,
  serverHashesOf,
  sorted,
  tokenOf,
} from '../../utils/extraPhoneNumbers'
import {NodeTestingApp} from '../../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../../utils/runPromiseInMockedEnvironment'
import {
  createAndImportUsersFromNetwork,
  createUserOnNetwork,
  generateKeysAndHasheForNumber,
  importUsersFromNetwork,
  makeTestCommonAndSecurityHeaders,
  withPublicImportCountThreshold,
  type DummyUser,
} from './utils'

const numbers = (
  prefix: string,
  count: number
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.all(
    Array.makeBy(count, (i) =>
      generateKeysAndHasheForNumber(
        `+420${prefix}${String(i).padStart(3, '0')}`
      )
    )
  )

describe('First level contacts with extra numbers', () => {
  it('Resolves a saved extra number to its account, once per account, across pages', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const [me, myExtra, savedOnlyExtra, savedBoth, ...others] =
          yield* numbers('735100', 9)
        yield* createUserOnNetwork(me)
        yield* addExtraNumber(me, myExtra)
        yield* Effect.forEach(others, createUserOnNetwork)

        yield* createAndImportUsersFromNetwork(savedOnlyExtra, [myExtra])
        yield* createAndImportUsersFromNetwork(savedBoth, [
          me,
          myExtra,
          ...others,
        ])

        expect(
          sorted(yield* fetchAllContacts(savedOnlyExtra, 'FIRST'))
        ).toEqual(keysOf([me]))
        expect(sorted(yield* fetchAllContacts(savedBoth, 'FIRST', 2))).toEqual(
          keysOf([me, ...others])
        )
      })
    )
  })

  it('Never returns my own account when I saved my extra number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const [me, myExtra, friend] = yield* numbers('735101', 3)
        yield* createUserOnNetwork(friend)
        yield* createUserOnNetwork(me)
        yield* addExtraNumber(me, myExtra)
        // A later import brings the number back into my contacts
        yield* importUsersFromNetwork(me, [myExtra, friend])

        expect(sorted(yield* fetchAllContacts(me, 'FIRST'))).toEqual(
          keysOf([friend])
        )
      })
    )
  })

  it('Stops resolving an extra number once it is removed', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const [owner, ownerExtra, savedOnlyExtra] = yield* numbers('735102', 3)
        yield* createUserOnNetwork(owner)
        yield* addExtraNumber(owner, ownerExtra)
        yield* createAndImportUsersFromNetwork(savedOnlyExtra, [ownerExtra])
        yield* importUsersFromNetwork(owner, [savedOnlyExtra])
        expect(yield* fetchAllContacts(savedOnlyExtra, 'FIRST')).toEqual(
          keysOf([owner])
        )

        yield* removeExtraNumber(owner, ownerExtra)

        expect(yield* fetchAllContacts(savedOnlyExtra, 'FIRST')).toEqual([])
        expect(yield* fetchAllContacts(savedOnlyExtra, 'SECOND')).toEqual([])
        // The owner saved the other number, so that direction stays
        expect(sorted(yield* fetchAllContacts(owner, 'FIRST'))).toEqual(
          keysOf([savedOnlyExtra])
        )
      })
    )
  })
})

const importContacts = (
  user: DummyUser,
  contacts: readonly DummyUser[],
  replace: boolean
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* () {
    const app = yield* NodeTestingApp
    yield* addTestHeaders(user.authHeaders)
    yield* app.Contact.importContacts({
      payload: {
        contacts: Array.map(contacts, (one) => one.hashedNumber),
        replace,
      },
      headers: makeTestCommonAndSecurityHeaders(user.authHeaders),
    })
  })

const storedContactsOf = (
  user: DummyUser
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const rows = yield* sql`
      SELECT
        hash_to
      FROM
        user_contact
      WHERE
        hash_from = ${user.serverHashedNumber}
    `
    return sorted(Array.map(rows, (row) => String(row.hashTo)))
  })

describe('Importing my own extra number', () => {
  it.each([false, true])(
    'Is skipped while the number is attached (replace: %s)',
    async (replace) => {
      await runPromiseInMockedEnvironment(
        Effect.gen(function* () {
          const [me, myExtra, savedMyExtra, friend] = yield* numbers(
            replace ? '735601' : '735600',
            4
          )
          yield* createUserOnNetwork(me)
          yield* addExtraNumber(me, myExtra)
          yield* createAndImportUsersFromNetwork(savedMyExtra, [myExtra])
          yield* createUserOnNetwork(friend)

          yield* importContacts(me, [myExtra, friend], replace)

          expect(yield* storedContactsOf(me)).toEqual(serverHashesOf([friend]))
          expect(yield* fetchAllContacts(me, 'SECOND')).toEqual([])
          expect(
            commonWith(
              yield* fetchCommonConnections(me, [savedMyExtra]),
              savedMyExtra
            ).hashes
          ).toEqual([])
        })
      )
    }
  )

  it('Is stored once the number is removed', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const [me, myExtra, friend] = yield* numbers('735602', 3)
        yield* createUserOnNetwork(me)
        yield* addExtraNumber(me, myExtra)
        yield* createUserOnNetwork(friend)
        yield* importContacts(me, [myExtra, friend], true)

        yield* removeExtraNumber(me, myExtra)
        yield* importContacts(me, [myExtra, friend], false)

        expect(yield* storedContactsOf(me)).toEqual(
          serverHashesOf([myExtra, friend])
        )
      })
    )
  })
})

describe('Second level contacts with extra numbers', () => {
  it('Are the same before and after adding an extra number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const network = yield* numbers('735200', 6)
        const [me, , , , , extra] = network
        const registered = Array.take(network, 5)
        yield* Effect.forEach(registered, (one) =>
          createAndImportUsersFromNetwork(one, network)
        )

        const fetchSecondLevelOfAll = Effect.forEach(registered, (one) =>
          Effect.map(fetchAllContacts(one, 'SECOND'), sorted)
        )
        const before = yield* fetchSecondLevelOfAll
        expect(before[1]).toEqual(
          keysOf(Array.filter(registered, (one) => one !== network[1]))
        )

        yield* addExtraNumber(me, extra)

        expect(yield* fetchSecondLevelOfAll).toEqual(before)
      })
    )
  })
})

describe('Common friends with extra numbers', () => {
  it('Verifies a common friend whose shared number is their extra number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const [requester, author, friend, friendExtra] = yield* numbers(
          '735300',
          4
        )
        yield* createUserOnNetwork(friend)
        yield* addExtraNumber(friend, friendExtra)
        yield* createAndImportUsersFromNetwork(requester, [friendExtra])
        yield* createAndImportUsersFromNetwork(author, [friendExtra])
        yield* importUsersFromNetwork(friend, [requester, author])

        expect(
          commonWith(yield* fetchCommonConnections(requester, [author]), author)
        ).toEqual({
          hashes: [friendExtra.serverHashedNumberForClient],
          verifiedHashes: [friendExtra.serverHashedNumberForClient],
        })
      })
    )
  })

  it('Verifies a common friend who saved the extra number of the requester', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const [requester, requesterExtra, author, friend] = yield* numbers(
          '735301',
          4
        )
        yield* createUserOnNetwork(requester)
        yield* addExtraNumber(requester, requesterExtra)
        yield* importUsersFromNetwork(requester, [friend])
        yield* createAndImportUsersFromNetwork(author, [friend])
        yield* createAndImportUsersFromNetwork(friend, [requesterExtra, author])

        expect(
          commonWith(yield* fetchCommonConnections(requester, [author]), author)
        ).toEqual({
          hashes: [friend.serverHashedNumberForClient],
          verifiedHashes: [friend.serverHashedNumberForClient],
        })
      })
    )
  })

  it('Verifies a common friend who saved the extra number of the other side', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const [requester, author, authorExtra, friend] = yield* numbers(
          '735302',
          4
        )
        yield* createUserOnNetwork(author)
        yield* addExtraNumber(author, authorExtra)
        yield* importUsersFromNetwork(author, [friend])
        yield* createAndImportUsersFromNetwork(requester, [friend])
        yield* createAndImportUsersFromNetwork(friend, [requester, authorExtra])

        expect(
          commonWith(yield* fetchCommonConnections(requester, [author]), author)
        ).toEqual({
          hashes: [friend.serverHashedNumberForClient],
          verifiedHashes: [friend.serverHashedNumberForClient],
        })
      })
    )
  })

  it('Does not verify a common friend who saved only one side', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const [requester, author, authorExtra, friend, unrelated] =
          yield* numbers('735303', 5)
        yield* createUserOnNetwork(author)
        yield* createUserOnNetwork(unrelated)
        yield* addExtraNumber(author, authorExtra)
        yield* importUsersFromNetwork(author, [friend])
        yield* createAndImportUsersFromNetwork(requester, [friend])
        yield* createAndImportUsersFromNetwork(friend, [requester, unrelated])

        expect(
          commonWith(yield* fetchCommonConnections(requester, [author]), author)
        ).toEqual({
          hashes: [friend.serverHashedNumberForClient],
          verifiedHashes: [],
        })
      })
    )
  })

  it('Gives the same results for accounts without extra numbers', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const network = yield* numbers('735304', 5)
        const [requester, author, , , unrelatedExtra] = network
        const registered = Array.take(network, 4)
        yield* Effect.forEach(registered, (one) =>
          createAndImportUsersFromNetwork(one, registered)
        )
        const [, , , unrelatedOwner] = registered

        const before = yield* fetchCommonConnections(requester, [author])
        yield* addExtraNumber(unrelatedOwner, unrelatedExtra)
        const after = yield* fetchCommonConnections(requester, [author])

        expect(commonWith(after, author)).toEqual(commonWith(before, author))
        expect(commonWith(after, author).verifiedHashes).toHaveLength(2)
      })
    )
  })
})

describe('New user notifications with extra numbers', () => {
  it('Adding a number notifies only the mutual contacts who saved that number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const [me, myExtra, mutual, notSavedByMe, savedMainNumber] =
          yield* numbers('735400', 5)
        yield* createAndImportUsersFromNetwork(mutual, [myExtra])
        yield* createAndImportUsersFromNetwork(notSavedByMe, [myExtra])
        yield* createAndImportUsersFromNetwork(savedMainNumber, [me])
        yield* createAndImportUsersFromNetwork(me, [mutual, savedMainNumber])

        const tokens = yield* collectNewUserNotificationTokens(
          addExtraNumber(me, myExtra)
        )

        expect(tokens).toEqual([tokenOf(mutual)])
      })
    )
  })

  it('Re-adding an attached number sends nothing', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const [me, myExtra, mutual] = yield* numbers('735401', 3)
        yield* createAndImportUsersFromNetwork(mutual, [myExtra])
        yield* createAndImportUsersFromNetwork(me, [mutual])
        yield* addExtraNumber(me, myExtra)

        const tokens = yield* collectNewUserNotificationTokens(
          addExtraNumber(me, myExtra)
        )

        expect(tokens).toEqual([])
      })
    )
  })

  it('Importing an extra number notifies the account it belongs to', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const [owner, ownerExtra, importer] = yield* numbers('735402', 3)
        yield* createUserOnNetwork(owner)
        yield* addExtraNumber(owner, ownerExtra)
        yield* importUsersFromNetwork(owner, [importer])
        yield* createUserOnNetwork(importer)

        const tokens = yield* collectNewUserNotificationTokens(
          importUsersFromNetwork(importer, [ownerExtra])
        )

        expect(tokens).toEqual([tokenOf(owner)])
      })
    )
  })

  it('Importing a contact who saved my extra number notifies them', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const [me, myExtra, friend] = yield* numbers('735403', 3)
        yield* createUserOnNetwork(me)
        yield* addExtraNumber(me, myExtra)
        yield* createAndImportUsersFromNetwork(friend, [myExtra])

        const tokens = yield* collectNewUserNotificationTokens(
          importUsersFromNetwork(me, [friend])
        )

        expect(tokens).toEqual([tokenOf(friend)])
      })
    )
  })
})

describe('Public and banned extra numbers', () => {
  const expectExtraNumberConnectsUntilRemoved = async ({
    prefix,
    banned,
  }: {
    prefix: string
    banned: boolean
  }): Promise<void> => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const [owner, ownerExtra, me, bob, carol, lateImporter] =
          yield* numbers(prefix, 6)
        yield* createUserOnNetwork(owner)
        yield* addExtraNumber(owner, ownerExtra)
        yield* createAndImportUsersFromNetwork(bob, [ownerExtra])
        yield* createAndImportUsersFromNetwork(carol, [ownerExtra])
        yield* createUserOnNetwork(me)
        if (banned) yield* banNumbers([ownerExtra.phoneNumber])

        expect(
          yield* collectNewUserNotificationTokens(
            importUsersFromNetwork(me, [ownerExtra])
          )
        ).toEqual(sorted(Array.map([bob, carol], tokenOf)))
        expect(sorted(yield* fetchAllContacts(me, 'SECOND'))).toEqual(
          keysOf([bob, carol])
        )
        expect(
          commonWith(yield* fetchCommonConnections(me, [bob]), bob).hashes
        ).toEqual([ownerExtra.serverHashedNumberForClient])

        yield* removeExtraNumber(owner, ownerExtra)

        expect(yield* fetchAllContacts(me, 'SECOND')).toEqual([])
        expect(
          commonWith(yield* fetchCommonConnections(me, [bob]), bob).hashes
        ).toEqual([])
        yield* createUserOnNetwork(lateImporter)
        expect(
          yield* collectNewUserNotificationTokens(
            importUsersFromNetwork(lateImporter, [ownerExtra])
          )
        ).toEqual([])
      })
    )
  }

  it('Connect through an extra number imported by more users than the public threshold until it is removed', async () => {
    // Three importers, including me, put the number above the threshold
    await withPublicImportCountThreshold(2, async () => {
      await expectExtraNumberConnectsUntilRemoved({
        prefix: '735500',
        banned: false,
      })
    })
  })

  it('Connect through a banned extra number until it is removed', async () => {
    await expectExtraNumberConnectsUntilRemoved({
      prefix: '735501',
      banned: true,
    })
  })
})
