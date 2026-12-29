import {type ChatMessageWithState} from '../domain'

export function hasChatImage(
  message: ChatMessageWithState['message']
): boolean {
  return (
    message.messageType === 'MESSAGE' &&
    (message.image !== undefined ||
      message.imageAttachment !== undefined ||
      !!message.imageUnavailable)
  )
}

export function isImageOnlyMessage(
  message: ChatMessageWithState['message']
): boolean {
  return message.text.trim() === '' && hasChatImage(message)
}
