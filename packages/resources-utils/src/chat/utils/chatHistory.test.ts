import {generatePrivateKey} from '@vexl-next/cryptography/src/KeyHolder'
import {
  ChatImageAttachment,
  ChatMessage,
  ChatRecoveryProof,
  MessageCypher,
  ServerMessage,
  generateChatMessageId,
  toServerVisibleMessageType,
  type SendableChatMessage,
} from '@vexl-next/domain/src/general/messaging'
import {VexlNotificationToken} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {UserName} from '@vexl-next/domain/src/general/UserName.brand'
import {now} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {UriString} from '@vexl-next/domain/src/utility/UriString.brand'
import {VersionString} from '@vexl-next/domain/src/utility/VersionString.brand'
import {Either, Schema} from 'effect'
import * as E from 'fp-ts/Either'
import {
  chatHistoryToMessages,
  createHistoryMessage,
  createRequestHistoryMessage,
  type ChatMessageWithDirection,
} from './chatHistory'
import {messagePreviewToNetwork} from './messagePreviewIO'
import {parseChatMessage} from './parseChatMessage'
import serializeChatMessage from './serializeChatMessage'

const historySender = generatePrivateKey()
const historyReceiver = generatePrivateKey()
const image = Schema.decodeSync(UriString)('data:image/jpg;base64,aGVsbG8=')
const imageAttachment = Schema.decodeSync(ChatImageAttachment)({
  id: '00000000-0000-4000-8000-000000000001',
  key: 'a2V5',
  width: 1,
  height: 1,
})
const appVersion = Schema.decodeSync(VersionString)('26.11.2')
const historyRecoveryProof = Schema.decodeSync(ChatRecoveryProof)(
  'P1ue9DFW6etINYILGhfXuAZiiwHjfj40ZGSNF7T/whY='
)

const chatMessage = (fields: object): ChatMessage =>
  Schema.decodeUnknownSync(ChatMessage)({
    uuid: generateChatMessageId(),
    text: 'hello',
    time: now(),
    senderPublicKey: historySender.publicKeyPemBase64,
    messageType: 'MESSAGE',
    ...fields,
  })

const sendAndReceive = (message: SendableChatMessage): ChatMessage => {
  const serialized = serializeChatMessage(message)
  if (!Either.isRight(serialized)) throw new Error('Failed to serialize')

  const parsed = parseChatMessage({
    appVersion,
    serverMessage: Schema.decodeSync(ServerMessage)({
      message: Schema.decodeSync(MessageCypher)('cypher'),
      senderPublicKey: historySender.publicKeyPemBase64,
    }),
  })(serialized.right)
  if (!E.isRight(parsed)) throw new Error('Failed to parse')

  return parsed.right
}

it('rebuilds chat history on the other side with flipped direction and images', () => {
  const sentByHistorySender = chatMessage({
    text: 'mine',
    imageAttachment,
    repliedTo: {text: 'earlier', messageAuthor: 'them', imageAttachment},
  })
  const receivedByHistorySender = chatMessage({
    text: 'theirs',
    senderPublicKey: historyReceiver.publicKeyPemBase64,
  })
  const identityReveal = chatMessage({
    messageType: 'TRADE_CHECKLIST_UPDATE',
    text: '',
    tradeChecklistUpdate: {
      identity: {timestamp: now(), status: 'APPROVE_REVEAL', image},
    },
  })
  const legacyIdentityReveal = chatMessage({
    messageType: 'APPROVE_REVEAL',
    text: '',
    image,
    deanonymizedUser: {name: Schema.decodeSync(UserName)('Satoshi')},
  })
  const imageOnly = chatMessage({text: '', imageAttachment})
  const legacyImageOnly = chatMessage({text: '', image})
  const restoredImageOnly = chatMessage({text: '', imageUnavailable: true})

  const messages: ChatMessageWithDirection[] = [
    {state: 'sent', message: sentByHistorySender},
    {state: 'received', message: receivedByHistorySender},
    {state: 'sent', message: identityReveal},
    {state: 'received', message: legacyIdentityReveal},
    {state: 'sent', message: imageOnly},
    {state: 'sent', message: legacyImageOnly},
    {state: 'sent', message: restoredImageOnly},
    {state: 'sent', message: chatMessage({text: ' '})},
    {state: 'sent', message: chatMessage({messageType: 'MESSAGE_READ'})},
  ]

  const received = sendAndReceive(
    createHistoryMessage({
      senderPublicKey: historySender.publicKeyPemBase64,
      myVersion: appVersion,
      messages,
      historyRecoveryProof,
    })
  )

  if (received.messageType !== 'HISTORY') throw new Error('Not a history')
  expect(received.minimalRequiredVersion).toBe('26.11.2')
  expect(received.historyRecoveryProof).toBe(historyRecoveryProof)

  const rebuilt = chatHistoryToMessages({
    history: received.history,
    myPublicKey: historyReceiver.publicKeyPemBase64,
    otherSidePublicKey: historySender.publicKeyPemBase64,
  })

  expect(rebuilt.map((one) => [one.state, one.message.uuid])).toEqual([
    ['received', sentByHistorySender.uuid],
    ['sent', receivedByHistorySender.uuid],
    ['received', identityReveal.uuid],
    ['sent', legacyIdentityReveal.uuid],
    ['received', imageOnly.uuid],
    ['received', legacyImageOnly.uuid],
    ['received', restoredImageOnly.uuid],
  ])
  expect(rebuilt[0]?.message).toMatchObject({
    senderPublicKey: historySender.publicKeyPemBase64,
    text: 'mine',
    imageAttachment,
    repliedTo: {text: 'earlier', messageAuthor: 'them', imageAttachment},
  })
  expect(rebuilt[1]?.message.senderPublicKey).toBe(
    historyReceiver.publicKeyPemBase64
  )
  expect(rebuilt[2]?.message).toMatchObject({
    tradeChecklistUpdate: {identity: {status: 'APPROVE_REVEAL', image}},
  })
  expect(rebuilt[3]?.message).toMatchObject({
    image,
    deanonymizedUser: {name: 'Satoshi'},
  })
  expect(rebuilt[4]?.message).toMatchObject({imageAttachment})
  expect(rebuilt[5]?.message).toMatchObject({imageUnavailable: true})
  expect(rebuilt[5]?.message).not.toHaveProperty('image')
  expect(rebuilt[6]?.message).toMatchObject({imageUnavailable: true})
})

it('shows HISTORY as requiring a newer version on older clients', () => {
  const serialized = serializeChatMessage(
    createHistoryMessage({
      senderPublicKey: historySender.publicKeyPemBase64,
      myVersion: appVersion,
      messages: [],
      historyRecoveryProof,
    })
  )
  if (!Either.isRight(serialized)) throw new Error('Failed to serialize')

  const parsed = parseChatMessage({
    appVersion: Schema.decodeSync(VersionString)('26.9.0'),
    serverMessage: Schema.decodeSync(ServerMessage)({
      message: Schema.decodeSync(MessageCypher)('cypher'),
      senderPublicKey: historySender.publicKeyPemBase64,
    }),
  })(serialized.right)

  expect(E.isLeft(parsed) && parsed.left._tag).toBe(
    'ErrorChatMessageRequiresNewerVersion'
  )
})

it('delivers the history sender notification token with HISTORY', () => {
  const myVexlToken = Schema.decodeSync(VexlNotificationToken)(
    'vexl_nt_3J5j2mYQF3v8mS1kWq0dQgZk9t2yBcE4'
  )

  const received = sendAndReceive(
    createHistoryMessage({
      senderPublicKey: historySender.publicKeyPemBase64,
      myVersion: appVersion,
      messages: [],
      historyRecoveryProof,
      myVexlToken,
    })
  )

  if (received.messageType !== 'HISTORY') throw new Error('Not a history')
  expect(received.myVexlToken).toBe(myVexlToken)
})

it('sends REQUEST_HISTORY without a notification token', () => {
  const received = sendAndReceive(
    createRequestHistoryMessage({
      senderPublicKey: historySender.publicKeyPemBase64,
      myVersion: appVersion,
    })
  )

  expect(received.messageType).toBe('REQUEST_HISTORY')
  expect(received.myVexlToken).toBeUndefined()
})

it('hides history messages from the server behind the MESSAGE type', async () => {
  const history = createHistoryMessage({
    senderPublicKey: historySender.publicKeyPemBase64,
    myVersion: appVersion,
    messages: [],
    historyRecoveryProof,
  })
  const request = createRequestHistoryMessage({
    senderPublicKey: historySender.publicKeyPemBase64,
    myVersion: appVersion,
  })

  expect(toServerVisibleMessageType(history.messageType)).toBe('MESSAGE')
  expect(toServerVisibleMessageType(request.messageType)).toBe('MESSAGE')
  expect(toServerVisibleMessageType('APPROVE_MESSAGING')).toBe(
    'APPROVE_MESSAGING'
  )

  // Like every MESSAGE, they carry a preview
  const preview = await messagePreviewToNetwork(
    historyReceiver.publicKeyPemBase64
  )(history)()
  expect(E.isRight(preview) && typeof preview.right).toBe('string')
})

it('leaves claims about friends, clubs and avatars out of history', () => {
  const request = chatMessage({
    messageType: 'REQUEST_MESSAGING',
    goldenAvatarType: 'BACKGROUND_AND_GLASSES',
    commonFriends: [],
    verifiedCommonFriends: [],
    friendLevel: ['FIRST_DEGREE'],
    senderClubsUuids: [],
  })

  const [shared] = createHistoryMessage({
    senderPublicKey: historySender.publicKeyPemBase64,
    myVersion: appVersion,
    messages: [{state: 'sent', message: request}],
    historyRecoveryProof,
  }).history

  expect(shared).toBeDefined()
  expect(shared).not.toHaveProperty('goldenAvatarType')
  expect(shared).not.toHaveProperty('commonFriends')
  expect(shared).not.toHaveProperty('verifiedCommonFriends')
  expect(shared).not.toHaveProperty('friendLevel')
  expect(shared).not.toHaveProperty('senderClubsUuids')
})

it('delivers the sender recovery proof', () => {
  const message = createRequestHistoryMessage({
    senderPublicKey: historySender.publicKeyPemBase64,
    myVersion: appVersion,
  })
  const recoveryProof = historyRecoveryProof

  expect(sendAndReceive({...message, recoveryProof}).recoveryProof).toBe(
    recoveryProof
  )
  expect(sendAndReceive(message).recoveryProof).toBeUndefined()
})
