import {
  type PrivateKeyHolder,
  type PublicKeyPemBase64,
} from '@vexl-next/cryptography/src/KeyHolder'

import {
  generateChatMessageId,
  type ChatRecoveryProof,
  type SendableChatMessage,
} from '@vexl-next/domain/src/general/messaging'
import {type VexlNotificationToken} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {
  now,
  type UnixMilliseconds,
} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {type VersionString} from '@vexl-next/domain/src/utility/VersionString.brand'
import {type ChatApi} from '@vexl-next/rest-api/src/services/chat'
import {type NotificationApi} from '@vexl-next/rest-api/src/services/notification'
import {Effect, type ParseResult} from 'effect'
import sendMessage, {type SendMessageApiErrors} from './sendMessage'
import {type ErrorEncryptingMessage} from './utils/chatCrypto'

function createApproveChatMessage({
  text,
  senderPublicKey,
  approve,
  myVersion,
  myVexlToken,
}: {
  text: string
  senderPublicKey: PublicKeyPemBase64
  approve: boolean
  myVersion: VersionString
  myVexlToken?: VexlNotificationToken
}): SendableChatMessage {
  return {
    uuid: generateChatMessageId(),
    messageType: approve ? 'APPROVE_MESSAGING' : 'DISAPPROVE_MESSAGING',
    text,
    time: now(),
    myVersion,
    senderPublicKey,
    myVexlToken,
  }
}

export type ApiConfirmMessagingRequest = SendMessageApiErrors

export interface SentConfirmMessagingRequest {
  message: SendableChatMessage
  receivedByServerAt?: UnixMilliseconds
}

export default function confirmMessagingRequest({
  text,
  fromKeypair,
  toPublicKey,
  api,
  approve,
  myVersion,
  myVexlToken,
  theirNotificationToken,
  notificationApi,
  recoveryProof,
}: {
  text: string
  fromKeypair: PrivateKeyHolder
  toPublicKey: PublicKeyPemBase64
  api: ChatApi
  approve: boolean
  myVersion: VersionString
  myVexlToken?: VexlNotificationToken
  theirNotificationToken?: VexlNotificationToken | undefined
  notificationApi: NotificationApi
  recoveryProof?: ChatRecoveryProof | undefined
}): Effect.Effect<
  SentConfirmMessagingRequest,
  ApiConfirmMessagingRequest | ParseResult.ParseError | ErrorEncryptingMessage
> {
  return Effect.gen(function* () {
    const approvedMessage = createApproveChatMessage({
      text,
      myVersion,
      senderPublicKey: fromKeypair.publicKeyPemBase64,
      approve,
      myVexlToken,
    })

    const serverMessage = yield* sendMessage({
      api,
      receiverPublicKey: toPublicKey,
      message: approvedMessage,
      senderKeypair: fromKeypair,
      theirNotificationToken,
      notificationApi,
      recoveryProof,
    })

    return {
      message: approvedMessage,
      receivedByServerAt: serverMessage.receivedByServerAt,
    }
  })
}
