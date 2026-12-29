import {
  type PrivateKeyHolder,
  type PublicKeyPemBase64,
} from '@vexl-next/cryptography/src/KeyHolder'
import {
  toServerVisibleMessageType,
  type ChatRecoveryProof,
  type SendableChatMessage,
  type ServerMessage,
} from '@vexl-next/domain/src/general/messaging'
import {type VexlNotificationToken} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {type ChatApi} from '@vexl-next/rest-api/src/services/chat'
import {type NotificationApi} from '@vexl-next/rest-api/src/services/notification'
import {Effect, type ParseResult} from 'effect'
import {taskEitherToEffect} from '../effect-helpers/TaskEitherConverter'
import {callWithNotificationService} from '../notifications/callWithNotificationService'
import {type ErrorEncryptingMessage} from './utils/chatCrypto'
import {messageToNetwork} from './utils/messageIO'
import {messagePreviewToNetwork} from './utils/messagePreviewIO'

// Lists all types so that adding a new one fails the type check here.
const sendSystemNotification = (message: SendableChatMessage): boolean => {
  switch (message.messageType) {
    case 'FCM_CYPHER_UPDATE':
    case 'VERSION_UPDATE':
    case 'MESSAGE_READ':
    case 'REQUEST_HISTORY':
    case 'HISTORY':
      return false
    case 'REACTION':
      // Removing a reaction is silent.
      return message.reaction.emoji !== undefined
    case 'MESSAGE':
    case 'REQUEST_MESSAGING':
    case 'APPROVE_MESSAGING':
    case 'DISAPPROVE_MESSAGING':
    case 'CANCEL_REQUEST_MESSAGING':
    case 'DISAPPROVE_REVEAL':
    case 'REQUEST_CONTACT_REVEAL':
    case 'APPROVE_CONTACT_REVEAL':
    case 'DISAPPROVE_CONTACT_REVEAL':
    case 'TRADE_CHECKLIST_UPDATE':
    case 'DELETE_CHAT':
    case 'BLOCK_CHAT':
    case 'OFFER_DELETED':
    case 'INBOX_DELETED':
      return true
  }
}

export type SendMessageApiErrors = Effect.Effect.Error<
  ReturnType<ChatApi['sendMessage']>
>

export default function sendMessage({
  api,
  receiverPublicKey,
  message,
  senderKeypair,
  theirNotificationToken,
  notificationApi,
  recoveryProof,
}: {
  api: ChatApi
  receiverPublicKey: PublicKeyPemBase64
  message: SendableChatMessage
  senderKeypair: PrivateKeyHolder
  theirNotificationToken?: VexlNotificationToken | undefined
  notificationApi: NotificationApi
  // Goes only over the wire, never into the stored message
  recoveryProof?: ChatRecoveryProof | undefined
}): Effect.Effect<
  ServerMessage,
  ErrorEncryptingMessage | SendMessageApiErrors | ParseResult.ParseError
> {
  return Effect.gen(function* () {
    const encryptedMessage = yield* taskEitherToEffect(
      messageToNetwork(receiverPublicKey)({...message, recoveryProof})
    )
    const encryptedPreview = yield* taskEitherToEffect(
      messagePreviewToNetwork(receiverPublicKey)(message)
    )

    const serverMessage = yield* callWithNotificationService(api.sendMessage, {
      message: encryptedMessage,
      messagePreview: encryptedPreview,
      messageType: toServerVisibleMessageType(message.messageType),
      receiverPublicKey,
      senderPublicKey: senderKeypair.publicKeyPemBase64,
      keyPair: senderKeypair,
    })({
      notificationToken: theirNotificationToken,
      notificationApi,
      sendSystemNotification: sendSystemNotification(message),
    })

    return {
      message: encryptedMessage,
      senderPublicKey: senderKeypair.publicKeyPemBase64,
      receivedByServerAt: serverMessage.receivedByServerAt,
    }
  })
}
