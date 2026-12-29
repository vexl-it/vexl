import {type MessagingRequestChatMessage} from '@vexl-next/domain/src/general/messaging'
import {Option} from 'effect'
import {type ChatMessageWithState} from '../domain'

export default function receivedMessagingRequest({
  state,
  message,
}: ChatMessageWithState): Option.Option<MessagingRequestChatMessage> {
  return state === 'received' && message.messageType === 'REQUEST_MESSAGING'
    ? Option.some(message)
    : Option.none()
}
