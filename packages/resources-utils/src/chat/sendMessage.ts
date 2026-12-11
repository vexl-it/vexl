import {
  type PrivateKeyHolder,
  type PublicKeyPemBase64,
} from '@vexl-next/cryptography/src/KeyHolder'
import {
  toServerVisibleMessageType,
  type ChatMessage,
  type ChatRecoveryProof,
  type ServerMessage,
} from '@vexl-next/domain/src/general/messaging'
import {type VexlNotificationToken} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {type ChatApi} from '@vexl-next/rest-api/src/services/chat'
import {type NotificationApi} from '@vexl-next/rest-api/src/services/notification'
import {Effect, type ParseResult} from 'effect'
import {taskEitherToEffect} from '../effect-helpers/TaskEitherConverter'
import {callWithNotificationService} from '../notifications/callWithNotificationService'
import {type JsonStringifyError} from '../utils/parsing'
import {type ErrorEncryptingMessage} from './utils/chatCrypto'
import {messageToNetwork} from './utils/messageIO'
import {messagePreviewToNetwork} from './utils/messagePreviewIO'

// Handled like this to get linter error when new type is added
type HANDLED_MESSAGE_TYPES =
  | 'APPROVE_CONTACT_REVEAL'
  | 'APPROVE_MESSAGING'
  | 'APPROVE_REVEAL'
  | 'BLOCK_CHAT'
  | 'CANCEL_REQUEST_MESSAGING'
  | 'DELETE_CHAT'
  | 'DISAPPROVE_CONTACT_REVEAL'
  | 'DISAPPROVE_MESSAGING'
  | 'DISAPPROVE_REVEAL'
  | 'INBOX_DELETED'
  | 'MESSAGE'
  | 'OFFER_DELETED'
  | 'REQUEST_CONTACT_REVEAL'
  | 'REQUEST_MESSAGING'
  | 'REQUEST_REVEAL'
  | 'TRADE_CHECKLIST_UPDATE'
  | 'FCM_CYPHER_UPDATE'
  | 'VERSION_UPDATE'
  | 'MESSAGE_READ'
  | 'REACTION'
  | 'REQUEST_HISTORY'
  | 'HISTORY'

const sendSystemNotification = ({
  messageType,
  reaction,
}: Pick<ChatMessage, 'reaction'> & {
  messageType: HANDLED_MESSAGE_TYPES
}): boolean => {
  if (
    messageType === 'FCM_CYPHER_UPDATE' ||
    messageType === 'VERSION_UPDATE' ||
    messageType === 'MESSAGE_READ' ||
    messageType === 'REQUEST_HISTORY' ||
    messageType === 'HISTORY'
  )
    return false

  // Removing a reaction is silent.
  if (messageType === 'REACTION') return reaction?.emoji !== undefined

  return true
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
  message: ChatMessage
  senderKeypair: PrivateKeyHolder
  theirNotificationToken?: VexlNotificationToken | undefined
  notificationApi: NotificationApi
  // Goes only over the wire, never into the stored message
  recoveryProof?: ChatRecoveryProof | undefined
}): Effect.Effect<
  ServerMessage,
  | ErrorEncryptingMessage
  | SendMessageApiErrors
  | JsonStringifyError
  | ParseResult.ParseError
> {
  return Effect.gen(function* (_) {
    // INACTIVITY_REMINDER is local-only and must never be sent. The guard also
    // narrows `message.messageType` to the sendable types below.
    if (message.messageType === 'INACTIVITY_REMINDER') {
      return yield* _(
        Effect.die(
          new Error(
            'INACTIVITY_REMINDER is a local-only message and must never be sent'
          )
        )
      )
    }

    const encryptedMessage = yield* _(
      taskEitherToEffect(
        messageToNetwork(receiverPublicKey)({...message, recoveryProof})
      )
    )
    const encryptedPreview = yield* _(
      taskEitherToEffect(messagePreviewToNetwork(receiverPublicKey)(message))
    )

    const serverMessage = yield* _(
      callWithNotificationService(
        api.sendMessage({
          message: encryptedMessage,
          messagePreview: encryptedPreview,
          messageType: toServerVisibleMessageType(message.messageType),
          receiverPublicKey,
          senderPublicKey: senderKeypair.publicKeyPemBase64,
          keyPair: senderKeypair,
        }),
        {
          notificationToken: theirNotificationToken,
          notificationApi,
          sendSystemNotification: sendSystemNotification({
            messageType: message.messageType,
            reaction: message.reaction,
          }),
        }
      )
    )

    return {
      message: encryptedMessage,
      senderPublicKey: senderKeypair.publicKeyPemBase64,
      receivedByServerAt: serverMessage.receivedByServerAt,
    }
  })
}
