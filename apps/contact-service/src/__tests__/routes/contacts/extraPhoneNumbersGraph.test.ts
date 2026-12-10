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
      Effect.gen(function* (_) {
        const [me, myExtra, savedOnlyExtra, savedBoth, ...others] = yield* _(
          numbers('735100', 9)
        )
        yield* _(createUserOnNetwork(me))
        yield* _(addExtraNumber(me, myExtra))
        yield* _(Effect.forEach(others, createUserOnNetwork))

        yield* _(createAndImportUsersFromNetwork(savedOnlyExtra, [myExtra]))
        yield* _(
          createAndImportUsersFromNetwork(savedBoth, [me, myExtra, ...others])
        )

        expect(
          sorted(yield* _(fetchAllContacts(savedOnlyExtra, 'FIRST')))
        ).toEqual(keysOf([me]))
        expect(
          sorted(yield* _(fetchAllContacts(savedBoth, 'FIRST', 2)))
        ).toEqual(keysOf([me, ...others]))
      })
    )
  })

  it('Never returns my own account when I saved my extra number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, myExtra, friend] = yield* _(numbers('735101', 3))
        yield* _(createUserOnNetwork(friend))
        yield* _(createUserOnNetwork(me))
        yield* _(addExtraNumber(me, myExtra))
        // A later import brings the number back into my contacts
        yield* _(importUsersFromNetwork(me, [myExtra, friend]))

        expect(sorted(yield* _(fetchAllContacts(me, 'FIRST')))).toEqual(
          keysOf([friend])
        )
      })
    )
  })

  it('Stops resolving an extra number once it is removed', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [owner, ownerExtra, savedOnlyExtra] = yield* _(
          numbers('735102', 3)
        )
        yield* _(createUserOnNetwork(owner))
        yield* _(addExtraNumber(owner, ownerExtra))
        yield* _(createAndImportUsersFromNetwork(savedOnlyExtra, [ownerExtra]))
        yield* _(importUsersFromNetwork(owner, [savedOnlyExtra]))
        expect(yield* _(fetchAllContacts(savedOnlyExtra, 'FIRST'))).toEqual(
          keysOf([owner])
        )

        yield* _(removeExtraNumber(owner, ownerExtra))

        expect(yield* _(fetchAllContacts(savedOnlyExtra, 'FIRST'))).toEqual([])
        expect(yield* _(fetchAllContacts(savedOnlyExtra, 'SECOND'))).toEqual([])
        // The owner saved the other number, so that direction stays
        expect(sorted(yield* _(fetchAllContacts(owner, 'FIRST')))).toEqual(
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
  Effect.gen(function* (_) {
    const app = yield* _(NodeTestingApp)
    yield* _(addTestHeaders(user.authHeaders))
    yield* _(
      app.Contact.importContacts({
        payload: {
          contacts: Array.map(contacts, (one) => one.hashedNumber),
          replace,
        },
        headers: makeTestCommonAndSecurityHeaders(user.authHeaders),
      })
    )
  })

const storedContactsOf = (
  user: DummyUser
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
) =>
  Effect.gen(function* (_) {
    const sql = yield* _(SqlClient.SqlClient)
    const rows = yield* _(sql`
      SELECT
        hash_to
      FROM
        user_contact
      WHERE
        hash_from = ${user.serverHashedNumber}
    `)
    return sorted(Array.map(rows, (row) => String(row.hashTo)))
  })

describe('Importing my own extra number', () => {
  it.each([false, true])(
    'Is skipped while the number is attached (replace: %s)',
    async (replace) => {
      await runPromiseInMockedEnvironment(
        Effect.gen(function* (_) {
          const [me, myExtra, savedMyExtra, friend] = yield* _(
            numbers(replace ? '735601' : '735600', 4)
          )
          yield* _(createUserOnNetwork(me))
          yield* _(addExtraNumber(me, myExtra))
          yield* _(createAndImportUsersFromNetwork(savedMyExtra, [myExtra]))
          yield* _(createUserOnNetwork(friend))

          yield* _(importContacts(me, [myExtra, friend], replace))

          expect(yield* _(storedContactsOf(me))).toEqual(
            serverHashesOf([friend])
          )
          expect(yield* _(fetchAllContacts(me, 'SECOND'))).toEqual([])
          expect(
            commonWith(
              yield* _(fetchCommonConnections(me, [savedMyExtra])),
              savedMyExtra
            ).hashes
          ).toEqual([])
        })
      )
    }
  )

  it('Is stored once the number is removed', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, myExtra, friend] = yield* _(numbers('735602', 3))
        yield* _(createUserOnNetwork(me))
        yield* _(addExtraNumber(me, myExtra))
        yield* _(createUserOnNetwork(friend))
        yield* _(importContacts(me, [myExtra, friend], true))

        yield* _(removeExtraNumber(me, myExtra))
        yield* _(importContacts(me, [myExtra, friend], false))

        expect(yield* _(storedContactsOf(me))).toEqual(
          serverHashesOf([myExtra, friend])
        )
      })
    )
  })
})

describe('Second level contacts with extra numbers', () => {
  it('Are the same before and after adding an extra number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const network = yield* _(numbers('735200', 6))
        const [me, , , , , extra] = network
        const registered = Array.take(network, 5)
        yield* _(
          Effect.forEach(registered, (one) =>
            createAndImportUsersFromNetwork(one, network)
          )
        )

        const fetchSecondLevelOfAll = Effect.forEach(registered, (one) =>
          Effect.map(fetchAllContacts(one, 'SECOND'), sorted)
        )
        const before = yield* _(fetchSecondLevelOfAll)
        expect(before[1]).toEqual(
          keysOf(Array.filter(registered, (one) => one !== network[1]))
        )

        yield* _(addExtraNumber(me, extra))

        expect(yield* _(fetchSecondLevelOfAll)).toEqual(before)
      })
    )
  })
})

describe('Common friends with extra numbers', () => {
  it('Verifies a common friend whose shared number is their extra number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [requester, author, friend, friendExtra] = yield* _(
          numbers('735300', 4)
        )
        yield* _(createUserOnNetwork(friend))
        yield* _(addExtraNumber(friend, friendExtra))
        yield* _(createAndImportUsersFromNetwork(requester, [friendExtra]))
        yield* _(createAndImportUsersFromNetwork(author, [friendExtra]))
        yield* _(importUsersFromNetwork(friend, [requester, author]))

        expect(
          commonWith(
            yield* _(fetchCommonConnections(requester, [author])),
            author
          )
        ).toEqual({
          hashes: [friendExtra.serverHashedNumberForClient],
          verifiedHashes: [friendExtra.serverHashedNumberForClient],
        })
      })
    )
  })

  it('Verifies a common friend who saved the extra number of the requester', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [requester, requesterExtra, author, friend] = yield* _(
          numbers('735301', 4)
        )
        yield* _(createUserOnNetwork(requester))
        yield* _(addExtraNumber(requester, requesterExtra))
        yield* _(importUsersFromNetwork(requester, [friend]))
        yield* _(createAndImportUsersFromNetwork(author, [friend]))
        yield* _(
          createAndImportUsersFromNetwork(friend, [requesterExtra, author])
        )

        expect(
          commonWith(
            yield* _(fetchCommonConnections(requester, [author])),
            author
          )
        ).toEqual({
          hashes: [friend.serverHashedNumberForClient],
          verifiedHashes: [friend.serverHashedNumberForClient],
        })
      })
    )
  })

  it('Verifies a common friend who saved the extra number of the other side', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [requester, author, authorExtra, friend] = yield* _(
          numbers('735302', 4)
        )
        yield* _(createUserOnNetwork(author))
        yield* _(addExtraNumber(author, authorExtra))
        yield* _(importUsersFromNetwork(author, [friend]))
        yield* _(createAndImportUsersFromNetwork(requester, [friend]))
        yield* _(
          createAndImportUsersFromNetwork(friend, [requester, authorExtra])
        )

        expect(
          commonWith(
            yield* _(fetchCommonConnections(requester, [author])),
            author
          )
        ).toEqual({
          hashes: [friend.serverHashedNumberForClient],
          verifiedHashes: [friend.serverHashedNumberForClient],
        })
      })
    )
  })

  it('Does not verify a common friend who saved only one side', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [requester, author, authorExtra, friend, unrelated] = yield* _(
          numbers('735303', 5)
        )
        yield* _(createUserOnNetwork(author))
        yield* _(createUserOnNetwork(unrelated))
        yield* _(addExtraNumber(author, authorExtra))
        yield* _(importUsersFromNetwork(author, [friend]))
        yield* _(createAndImportUsersFromNetwork(requester, [friend]))
        yield* _(
          createAndImportUsersFromNetwork(friend, [requester, unrelated])
        )

        expect(
          commonWith(
            yield* _(fetchCommonConnections(requester, [author])),
            author
          )
        ).toEqual({
          hashes: [friend.serverHashedNumberForClient],
          verifiedHashes: [],
        })
      })
    )
  })

  it('Gives the same results for accounts without extra numbers', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const network = yield* _(numbers('735304', 5))
        const [requester, author, , , unrelatedExtra] = network
        const registered = Array.take(network, 4)
        yield* _(
          Effect.forEach(registered, (one) =>
            createAndImportUsersFromNetwork(one, registered)
          )
        )
        const [, , , unrelatedOwner] = registered

        const before = yield* _(fetchCommonConnections(requester, [author]))
        yield* _(addExtraNumber(unrelatedOwner, unrelatedExtra))
        const after = yield* _(fetchCommonConnections(requester, [author]))

        expect(commonWith(after, author)).toEqual(commonWith(before, author))
        expect(commonWith(after, author).verifiedHashes).toHaveLength(2)
      })
    )
  })
})

describe('New user notifications with extra numbers', () => {
  it('Adding a number notifies only the mutual contacts who saved that number', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, myExtra, mutual, notSavedByMe, savedMainNumber] = yield* _(
          numbers('735400', 5)
        )
        yield* _(createAndImportUsersFromNetwork(mutual, [myExtra]))
        yield* _(createAndImportUsersFromNetwork(notSavedByMe, [myExtra]))
        yield* _(createAndImportUsersFromNetwork(savedMainNumber, [me]))
        yield* _(createAndImportUsersFromNetwork(me, [mutual, savedMainNumber]))

        const tokens = yield* _(
          collectNewUserNotificationTokens(addExtraNumber(me, myExtra))
        )

        expect(tokens).toEqual([tokenOf(mutual)])
      })
    )
  })

  it('Re-adding an attached number sends nothing', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, myExtra, mutual] = yield* _(numbers('735401', 3))
        yield* _(createAndImportUsersFromNetwork(mutual, [myExtra]))
        yield* _(createAndImportUsersFromNetwork(me, [mutual]))
        yield* _(addExtraNumber(me, myExtra))

        const tokens = yield* _(
          collectNewUserNotificationTokens(addExtraNumber(me, myExtra))
        )

        expect(tokens).toEqual([])
      })
    )
  })

  it('Importing an extra number notifies the account it belongs to', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [owner, ownerExtra, importer] = yield* _(numbers('735402', 3))
        yield* _(createUserOnNetwork(owner))
        yield* _(addExtraNumber(owner, ownerExtra))
        yield* _(importUsersFromNetwork(owner, [importer]))
        yield* _(createUserOnNetwork(importer))

        const tokens = yield* _(
          collectNewUserNotificationTokens(
            importUsersFromNetwork(importer, [ownerExtra])
          )
        )

        expect(tokens).toEqual([tokenOf(owner)])
      })
    )
  })

  it('Importing a contact who saved my extra number notifies them', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const [me, myExtra, friend] = yield* _(numbers('735403', 3))
        yield* _(createUserOnNetwork(me))
        yield* _(addExtraNumber(me, myExtra))
        yield* _(createAndImportUsersFromNetwork(friend, [myExtra]))

        const tokens = yield* _(
          collectNewUserNotificationTokens(importUsersFromNetwork(me, [friend]))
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
      Effect.gen(function* (_) {
        const [owner, ownerExtra, me, bob, carol, lateImporter] = yield* _(
          numbers(prefix, 6)
        )
        yield* _(createUserOnNetwork(owner))
        yield* _(addExtraNumber(owner, ownerExtra))
        yield* _(createAndImportUsersFromNetwork(bob, [ownerExtra]))
        yield* _(createAndImportUsersFromNetwork(carol, [ownerExtra]))
        yield* _(createUserOnNetwork(me))
        if (banned) yield* _(banNumbers([ownerExtra.phoneNumber]))

        expect(
          yield* _(
            collectNewUserNotificationTokens(
              importUsersFromNetwork(me, [ownerExtra])
            )
          )
        ).toEqual(sorted(Array.map([bob, carol], tokenOf)))
        expect(sorted(yield* _(fetchAllContacts(me, 'SECOND')))).toEqual(
          keysOf([bob, carol])
        )
        expect(
          commonWith(yield* _(fetchCommonConnections(me, [bob])), bob).hashes
        ).toEqual([ownerExtra.serverHashedNumberForClient])

        yield* _(removeExtraNumber(owner, ownerExtra))

        expect(yield* _(fetchAllContacts(me, 'SECOND'))).toEqual([])
        expect(
          commonWith(yield* _(fetchCommonConnections(me, [bob])), bob).hashes
        ).toEqual([])
        yield* _(createUserOnNetwork(lateImporter))
        expect(
          yield* _(
            collectNewUserNotificationTokens(
              importUsersFromNetwork(lateImporter, [ownerExtra])
            )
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
