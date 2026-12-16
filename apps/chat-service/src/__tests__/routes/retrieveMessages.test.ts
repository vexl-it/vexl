import {Effect, pipe, Schema} from 'effect'
import {runPromiseInMockedEnvironment} from '../utils/runPromiseInMockedEnvironment'

import {SqlClient} from '@effect/sql'
import {generatePrivateKey} from '@vexl-next/cryptography/src/KeyHolder'
import {
  MessageCypher,
  ServerVisibleMessageType,
} from '@vexl-next/domain/src/general/messaging'
import {CommonHeaders} from '@vexl-next/rest-api/src/commonHeaders'
import {type SendMessageRequest} from '@vexl-next/rest-api/src/services/chat/contracts'
import {InboxDoesNotExistError} from '@vexl-next/rest-api/src/services/contact/contracts'
import {expectErrorResponse} from '@vexl-next/server-utils/src/tests/expectErrorResponse'
import {setAuthHeaders} from '@vexl-next/server-utils/src/tests/nodeTestingApp'
import {hashPublicKey} from '../../db/domain'
import {addChallengeForKey} from '../utils/addChallengeForKey'
import {
  commonHeaders,
  createMockedUser,
  makeTestCommonAndSecurityHeaders,
  type MockedUser,
} from '../utils/createMockedUser'
import {NodeTestingApp} from '../utils/NodeTestingApp'

let user1: MockedUser
let user2: MockedUser

beforeAll(async () => {
  await runPromiseInMockedEnvironment(
    Effect.gen(function* () {
      user1 = yield* createMockedUser('+420733333330')
      user2 = yield* createMockedUser('+420733333331')
      const client = yield* NodeTestingApp

      yield* setAuthHeaders(user1.authHeaders)

      const commonAndSecurityHeaders = makeTestCommonAndSecurityHeaders(
        user1.authHeaders
      )

      yield* client.Inboxes.requestApproval({
        payload: {
          message: 'cancelMessage' as MessageCypher,
          publicKey: user2.inbox1.keyPair.publicKeyPemBase64,
        },
        headers: commonAndSecurityHeaders,
      })

      yield* setAuthHeaders(user2.authHeaders)
      yield* client.Inboxes.approveRequest({
        headers: commonHeaders,
        payload: yield* user2.inbox1.addChallenge({
          message: 'someMessage2' as MessageCypher,
          publicKeyToConfirm: user1.mainKeyPair.publicKeyPemBase64,
          approve: true,
        }),
      })
    })
  )
})

describe('Retrieve messages', () => {
  it('Correctly receives messages in inbox', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const client = yield* NodeTestingApp

        const messageToSend = (yield* user2.inbox1.addChallenge({
          message: 'someMessage3' as MessageCypher,
          messageType: 'MESSAGE' as const,
          receiverPublicKey: user1.mainKeyPair.publicKeyPemBase64,
        })) satisfies SendMessageRequest

        yield* setAuthHeaders(user2.authHeaders)
        yield* client.Messages.sendMessage({
          headers: commonHeaders,
          payload: messageToSend,
        })

        yield* setAuthHeaders(user1.authHeaders)
        const messagesForUser1 = yield* client.Messages.retrieveMessages({
          payload: yield* user1.addChallengeForMainInbox({}),
          headers: Schema.decodeSync(CommonHeaders)({
            'user-agent': 'Vexl/1 (1.0.0) ANDROID',
          }),
        })
        expect(messagesForUser1.messages.map((one) => one.message)).toEqual([
          'someMessage2',
          'someMessage3',
        ])
        expect(
          messagesForUser1.messages.find(
            (one) => one.message === 'someMessage3'
          )?.receivedByServerAt
        ).toBeDefined()
      })
    )
  })

  it('Correctly updates inbox metadata', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const client = yield* NodeTestingApp

        const messageToSend = (yield* user2.inbox1.addChallenge({
          message: 'someMessage3' as MessageCypher,
          messageType: 'MESSAGE' as const,
          receiverPublicKey: user1.mainKeyPair.publicKeyPemBase64,
        })) satisfies SendMessageRequest

        yield* setAuthHeaders(user2.authHeaders)
        yield* client.Messages.sendMessage({
          headers: commonHeaders,
          payload: messageToSend,
        })

        yield* setAuthHeaders(user1.authHeaders)
        yield* client.Messages.retrieveMessages({
          payload: yield* user1.addChallengeForMainInbox({}),
          headers: Schema.decodeSync(CommonHeaders)({
            'user-agent': 'Vexl/2 (1.0.0) IOS',
          }),
        })

        const inboxHash = yield* hashPublicKey(
          user1.mainKeyPair.publicKeyPemBase64
        )
        const sql = yield* SqlClient.SqlClient
        const data = yield* sql`
          SELECT
            *
          FROM
            inbox
          WHERE
            public_key = ${inboxHash}
        `
        expect(data[0].platform).toBe('IOS')
        expect(data[0].clientVersion).toBe(2)
      })
    )
  })

  it('Does not mark messages as pulled when markAsPulled is false', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const client = yield* NodeTestingApp

        const messageToSend = (yield* user2.inbox1.addChallenge({
          message: Schema.decodeSync(MessageCypher)(
            'messageRetrievedWithoutPull'
          ),
          messageType: Schema.decodeSync(ServerVisibleMessageType)('MESSAGE'),
          receiverPublicKey: user1.mainKeyPair.publicKeyPemBase64,
        })) satisfies SendMessageRequest

        yield* setAuthHeaders(user2.authHeaders)
        yield* client.Messages.sendMessage({
          headers: commonHeaders,
          payload: messageToSend,
        })

        yield* setAuthHeaders(user1.authHeaders)
        const messagesWithoutPulling = yield* client.Messages.retrieveMessages({
          payload: yield* user1.addChallengeForMainInbox({markAsPulled: false}),
          headers: Schema.decodeSync(CommonHeaders)({
            'user-agent': 'Vexl/1 (1.0.0) ANDROID',
          }),
        })
        expect(
          messagesWithoutPulling.messages.map((one) => one.message)
        ).toContain('messageRetrievedWithoutPull')

        yield* client.Inboxes.deletePulledMessages({
          headers: commonHeaders,
          payload: yield* user1.addChallengeForMainInbox({}),
        })

        // Message was not marked as pulled so it must still be retrievable
        const messagesAfterDelete = yield* client.Messages.retrieveMessages({
          payload: yield* user1.addChallengeForMainInbox({}),
          headers: Schema.decodeSync(CommonHeaders)({
            'user-agent': 'Vexl/1 (1.0.0) ANDROID',
          }),
        })
        expect(
          messagesAfterDelete.messages.map((one) => one.message)
        ).toContain('messageRetrievedWithoutPull')

        // The previous retrieve marked it as pulled so now it gets deleted
        yield* client.Inboxes.deletePulledMessages({
          headers: commonHeaders,
          payload: yield* user1.addChallengeForMainInbox({}),
        })
        const messagesAfterSecondDelete =
          yield* client.Messages.retrieveMessages({
            payload: yield* user1.addChallengeForMainInbox({}),
            headers: Schema.decodeSync(CommonHeaders)({
              'user-agent': 'Vexl/1 (1.0.0) ANDROID',
            }),
          })
        expect(
          messagesAfterSecondDelete.messages.map((one) => one.message)
        ).not.toContain('messageRetrievedWithoutPull')
      })
    )
  })

  it('Read-only retrieve (markAsPulled false) works without a Vexl user-agent and does not touch inbox metadata', async () => {
    // Mirrors the iOS notification service extension: it sends no Vexl
    // user-agent and no client-version header (clientVersionOrNone resolves
    // to Option.none()), so the handler must not run updateInboxMetadata -
    // otherwise it would write NULL into the NOT NULL client_version column
    // and the whole request would fail with a 500.
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const client = yield* NodeTestingApp

        const messageToSend = (yield* user2.inbox1.addChallenge({
          message: Schema.decodeSync(MessageCypher)('messageRetrievedByNse'),
          messageType: Schema.decodeSync(ServerVisibleMessageType)('MESSAGE'),
          receiverPublicKey: user1.mainKeyPair.publicKeyPemBase64,
        })) satisfies SendMessageRequest

        yield* setAuthHeaders(user2.authHeaders)
        yield* client.Messages.sendMessage({
          headers: commonHeaders,
          payload: messageToSend,
        })

        const sql = yield* SqlClient.SqlClient
        const inboxHash = yield* hashPublicKey(
          user1.mainKeyPair.publicKeyPemBase64
        )

        // Snapshot the NOT NULL client_version before the read-only retrieve so
        // we can prove updateInboxMetadata did not run: it would overwrite this
        // value, and since the NSE sends no client-version header it would write
        // NULL and fail the request. Alias the column so the assertion does not
        // silently depend on the result-name transform config.
        const clientVersionBefore = (yield* sql`
          SELECT
            client_version AS "clientVersion"
          FROM
            inbox
          WHERE
            public_key = ${inboxHash}
        `)[0]?.clientVersion
        expect(typeof clientVersionBefore).toBe('number')

        yield* setAuthHeaders(user1.authHeaders)
        const messages = yield* client.Messages.retrieveMessages({
          payload: yield* user1.addChallengeForMainInbox({markAsPulled: false}),
          headers: Schema.decodeSync(CommonHeaders)({
            'user-agent': 'VexlNSE/1 CFNetwork/1494.0.7 Darwin/23.4.0',
          }),
        })
        expect(messages.messages.map((one) => one.message)).toContain(
          'messageRetrievedByNse'
        )

        // Message must not be marked as pulled by the read-only retrieve.
        const messageRows = yield* sql`
          SELECT
            pulled
          FROM
            message
          WHERE
            message = 'messageRetrievedByNse'
        `
        expect(messageRows[0]?.pulled).toBe(false)

        // Inbox metadata must stay untouched (NOT NULL column intact).
        const clientVersionAfter = (yield* sql`
          SELECT
            client_version AS "clientVersion"
          FROM
            inbox
          WHERE
            public_key = ${inboxHash}
        `)[0]?.clientVersion
        expect(clientVersionAfter).toBe(clientVersionBefore)
      })
    )
  })

  it('Retrieves messages from a legacy inbox without platform and fills the platform in', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const user = yield* createMockedUser('+420733333332')
        const inboxHash = yield* hashPublicKey(
          user.mainKeyPair.publicKeyPemBase64
        )
        const sql = yield* SqlClient.SqlClient
        const selectPlatform = sql`
          SELECT
            platform
          FROM
            inbox
          WHERE
            public_key = ${inboxHash}
        `
        yield* sql`
          UPDATE inbox
          SET
            platform = NULL
          WHERE
            public_key = ${inboxHash}
        `
        expect((yield* selectPlatform)[0]?.platform).toBeNull()

        const client = yield* NodeTestingApp
        yield* setAuthHeaders(user.authHeaders)
        yield* client.Messages.retrieveMessages({
          payload: yield* user.addChallengeForMainInbox({}),
          headers: Schema.decodeSync(CommonHeaders)({
            'user-agent': 'Vexl/2 (1.0.0) IOS',
          }),
        })

        expect((yield* selectPlatform)[0]?.platform).toBe('IOS')
      })
    )
  })

  it('Retruns an error when inbox does not exist', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const client = yield* NodeTestingApp
        yield* setAuthHeaders(user1.authHeaders)

        const errorResponse = yield* pipe(
          client.Messages.retrieveMessages({
            payload: yield* addChallengeForKey(
              generatePrivateKey(),
              user1.authHeaders
            )({}),
            headers: Schema.decodeSync(CommonHeaders)({
              'user-agent': 'Vexl/1 (1.0.0) ANDROID',
            }),
          }),
          Effect.either
        )

        expectErrorResponse(InboxDoesNotExistError)(errorResponse)
      })
    )
  })
})
