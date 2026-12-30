import {
  ChatMessagePayload,
  MessageCypher,
  ServerMessage,
  type ChatMessage,
} from '@vexl-next/domain/src/general/messaging'
import {VersionString} from '@vexl-next/domain/src/utility/VersionString.brand'
import {Schema} from 'effect'
import * as E from 'fp-ts/Either'
import {parseChatMessage} from './parseChatMessage'

// Representative decrypted payloads. Keep the wire field names used by released apps.

const envelope = {
  uuid: '00000000-0000-4000-8000-000000000001',
  time: 1700000000000,
  text: 'hello',
  myVersion: '26.12.2',
  minimalRequiredVersion: '1.13.1',
  myFcmCypher: 'vexl_nt_fixture',
  recoveryProof: 'YWJj',
}
const imageAttachment = {
  id: '00000000-0000-4000-8000-000000000002',
  key: 'a2V5',
  width: 1,
  height: 2,
}
const tradeChecklistUpdate = {
  identity: {
    timestamp: 1700000000000,
    status: 'APPROVE_REVEAL',
    image: 'data:image/jpeg;base64,aW1hZ2U=',
    deanonymizedUser: {name: 'Satoshi', partialPhoneNumber: '+420 *** 456'},
  },
}
const contactUser = {name: 'Satoshi', fullPhoneNumber: '+420733333333'}

const sentPayloads = [
  {
    messageType: 'MESSAGE',
    imageAttachment,
    repliedTo: {text: 'earlier', messageAuthor: 'them', imageAttachment},
  },
  {
    messageType: 'REQUEST_MESSAGING',
    goldenAvatarType: 'BACKGROUND_AND_GLASSES',
    senderClubsUuids: ['00000000-0000-4000-8000-000000000003'],
    commonFriends: ['hash'],
    verifiedCommonFriends: ['hash'],
    friendLevel: ['FIRST_DEGREE'],
  },
  {messageType: 'APPROVE_MESSAGING'},
  {messageType: 'DISAPPROVE_MESSAGING'},
  {messageType: 'CANCEL_REQUEST_MESSAGING'},
  {messageType: 'DISAPPROVE_REVEAL'},
  {messageType: 'REQUEST_CONTACT_REVEAL', deanonymizedUser: contactUser},
  {messageType: 'APPROVE_CONTACT_REVEAL', deanonymizedUser: contactUser},
  {messageType: 'DISAPPROVE_CONTACT_REVEAL'},
  {messageType: 'DELETE_CHAT'},
  {messageType: 'BLOCK_CHAT'},
  {messageType: 'OFFER_DELETED'},
  {messageType: 'INBOX_DELETED'},
  {messageType: 'TRADE_CHECKLIST_UPDATE', tradeChecklistUpdate},
  {messageType: 'VERSION_UPDATE', lastReceivedVersion: '26.9.5'},
  {messageType: 'FCM_CYPHER_UPDATE'},
  {messageType: 'MESSAGE_READ'},
  {messageType: 'REACTION', reaction: {targetMessageId: envelope.uuid}},
  {
    messageType: 'REACTION',
    reaction: {targetMessageId: envelope.uuid, emoji: '❤️'},
  },
  {messageType: 'REQUEST_HISTORY'},
  {
    messageType: 'HISTORY',
    historyRecoveryProof: 'YWJj',
    history: [
      {
        messageType: 'MESSAGE',
        imageAttachment,
        repliedTo: {text: 'earlier', messageAuthor: 'me'},
      },
      {messageType: 'MESSAGE', imageUnavailable: true},
      {
        messageType: 'APPROVE_REVEAL',
        image: 'data:image/jpg;base64,aW1hZ2U=',
        deanonymizedUser: {name: 'Satoshi'},
      },
      {messageType: 'APPROVE_CONTACT_REVEAL', deanonymizedUser: contactUser},
      {messageType: 'TRADE_CHECKLIST_UPDATE', tradeChecklistUpdate},
      {messageType: 'REQUEST_MESSAGING'},
      {messageType: 'DISAPPROVE_REVEAL'},
    ].map((one) => ({
      uuid: envelope.uuid,
      time: envelope.time,
      text: 'hello',
      author: 'them',
      ...one,
    })),
  },
].map((content) => ({...envelope, ...content}))

function receive(payload: unknown): ChatMessage {
  const parsed = parseChatMessage({
    appVersion: Schema.decodeSync(VersionString)('26.12.3'),
    serverMessage: Schema.decodeSync(ServerMessage)({
      message: Schema.decodeSync(MessageCypher)('cypher'),
      senderPublicKey: 'peer',
    }),
  })(JSON.stringify(payload))
  if (!E.isRight(parsed))
    throw new Error(`Failed to parse message: ${parsed.left._tag}`)

  return parsed.right
}

it.each(sentPayloads)(
  'reads $messageType of released apps and sends it unchanged',
  (payload) => {
    const {myFcmCypher, ...sameFields} = payload
    const message = receive(payload)

    expect(message).toEqual({
      ...sameFields,
      myVexlToken: myFcmCypher,
      senderPublicKey: 'peer',
    })
    expect(Schema.encodeUnknownSync(ChatMessagePayload)(message)).toEqual(
      payload
    )
  }
)

it('accepts empty connection lists from a 26.12.2 approval', () => {
  const message = receive({
    ...envelope,
    messageType: 'APPROVE_MESSAGING',
    senderClubsUuids: [],
    commonFriends: [],
    friendLevel: [],
  })

  expect(Schema.encodeUnknownSync(ChatMessagePayload)(message)).toEqual({
    ...envelope,
    messageType: 'APPROVE_MESSAGING',
  })
})

it.each(['REQUEST_REVEAL', 'APPROVE_REVEAL'])(
  'reads %s with the photo inside of the revealed user',
  (messageType) => {
    const revealedUser = {name: 'Satoshi', partialPhoneNumber: '+420 *** 456'}
    const receiveWithPhoto = (imageBase64?: string): ChatMessage =>
      receive({
        ...envelope,
        messageType,
        deanonymizedUser: {...revealedUser, imageBase64},
      })

    expect(receiveWithPhoto('aW1hZ2U=')).toMatchObject({
      messageType,
      image: 'data:image/jpg;base64,aW1hZ2U=',
      deanonymizedUser: revealedUser,
    })
    expect(receiveWithPhoto('aW1hZ2U=')).not.toHaveProperty(
      'deanonymizedUser.imageBase64'
    )
    expect(receiveWithPhoto()).toMatchObject({deanonymizedUser: revealedUser})
  }
)

it('reads a message with only the fields every version sends', () => {
  const {uuid, time} = envelope

  expect(receive({uuid, time, messageType: 'MESSAGE'})).toEqual({
    uuid,
    time,
    messageType: 'MESSAGE',
    text: '-',
    senderPublicKey: 'peer',
  })
})

it('reads a trade checklist update without the update', () => {
  expect(
    receive({...envelope, messageType: 'TRADE_CHECKLIST_UPDATE'})
  ).toMatchObject({tradeChecklistUpdate: {}})
})
