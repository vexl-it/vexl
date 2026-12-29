import {generatePrivateKey} from '@vexl-next/cryptography/src/KeyHolder'
import {
  ChatImageAttachment,
  MessageCypher,
  ServerMessage,
  TextChatMessage,
  generateChatMessageId,
} from '@vexl-next/domain/src/general/messaging'
import {now} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {generateUuid} from '@vexl-next/domain/src/utility/Uuid.brand'
import {VersionString} from '@vexl-next/domain/src/utility/VersionString.brand'
import {Either, Schema} from 'effect'
import * as E from 'fp-ts/Either'
import {parseChatMessage} from './parseChatMessage'
import serializeChatMessage from './serializeChatMessage'

const senderKeyPair = generatePrivateKey()
const appVersion = Schema.decodeSync(VersionString)('26.11.0')
const imageAttachment = Schema.decodeSync(ChatImageAttachment)({
  id: generateUuid(),
  key: 'a2V5',
  width: 1920,
  height: 1080,
})

function serialize(message: Partial<typeof TextChatMessage.Encoded>): string {
  const serialized = serializeChatMessage(
    Schema.decodeSync(TextChatMessage)({
      uuid: generateChatMessageId(),
      text: '',
      time: now(),
      senderPublicKey: senderKeyPair.publicKeyPemBase64,
      messageType: 'MESSAGE',
      myVersion: appVersion,
      ...message,
    })
  )
  if (!Either.isRight(serialized))
    throw new Error(`Failed to serialize message: ${serialized.left._tag}`)

  return serialized.right
}

it('preserves the image attachment and the replied-to image attachment', () => {
  const message: Partial<typeof TextChatMessage.Encoded> = {
    imageAttachment,
    repliedTo: {text: 'hi', messageAuthor: 'them', imageAttachment},
  }
  const parsed = parseChatMessage({
    appVersion,
    serverMessage: Schema.decodeSync(ServerMessage)({
      message: Schema.decodeSync(MessageCypher)('image-message-cypher'),
      senderPublicKey: senderKeyPair.publicKeyPemBase64,
    }),
  })(serialize(message))
  if (!E.isRight(parsed))
    throw new Error(`Failed to parse message: ${parsed.left._tag}`)

  expect(parsed.right).toMatchObject(message)
})

it('never sends the local image uri of a chat message', () => {
  expect(serialize({image: 'file:///image.jpg'})).not.toContain('image.jpg')
})
