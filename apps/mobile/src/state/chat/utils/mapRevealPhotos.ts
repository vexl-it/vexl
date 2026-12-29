import {
  type ChatHistoryMessage,
  type ChatMessage,
} from '@vexl-next/domain/src/general/messaging'
import {type IdentityRevealChatMessage} from '@vexl-next/domain/src/general/tradeChecklist'
import {type UriString} from '@vexl-next/domain/src/utility/UriString.brand'
import {Effect} from 'effect'

type MapPhoto = (photo: UriString) => Effect.Effect<UriString | undefined>

export function mapIdentityPhoto(
  identity: IdentityRevealChatMessage,
  mapPhoto: MapPhoto
): Effect.Effect<IdentityRevealChatMessage> {
  if (!identity.image) return Effect.succeed(identity)
  return Effect.map(mapPhoto(identity.image), (image) => ({...identity, image}))
}

/**
 * Replaces photos of revealed identities, also those inside of a HISTORY.
 * Chat images of a MESSAGE are not reveal photos and stay as they are.
 */
export function mapRevealPhotos(
  message: ChatHistoryMessage,
  mapPhoto: MapPhoto
): Effect.Effect<ChatHistoryMessage>
export function mapRevealPhotos(
  message: ChatMessage,
  mapPhoto: MapPhoto
): Effect.Effect<ChatMessage>
export function mapRevealPhotos(
  message: ChatMessage | ChatHistoryMessage,
  mapPhoto: MapPhoto
): Effect.Effect<ChatMessage | ChatHistoryMessage> {
  switch (message.messageType) {
    case 'REQUEST_REVEAL':
    case 'APPROVE_REVEAL':
      return message.image
        ? Effect.map(mapPhoto(message.image), (image) => ({...message, image}))
        : Effect.succeed(message)
    case 'TRADE_CHECKLIST_UPDATE': {
      const {identity} = message.tradeChecklistUpdate
      return identity
        ? Effect.map(mapIdentityPhoto(identity, mapPhoto), (identity) => ({
            ...message,
            tradeChecklistUpdate: {...message.tradeChecklistUpdate, identity},
          }))
        : Effect.succeed(message)
    }
    case 'HISTORY':
      return Effect.map(
        Effect.forEach(message.history, (one) =>
          mapRevealPhotos(one, mapPhoto)
        ),
        (history) => ({...message, history})
      )
    default:
      return Effect.succeed(message)
  }
}
