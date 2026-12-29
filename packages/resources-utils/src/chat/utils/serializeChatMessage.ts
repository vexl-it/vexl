import {
  ChatMessagePayload,
  type SendableChatMessage,
} from '@vexl-next/domain/src/general/messaging'
import {Schema, type Either, type ParseResult} from 'effect/index'

const encodePayload = Schema.encodeEither(Schema.parseJson(ChatMessagePayload))

// Encoding keeps only the fields listed in the payload, so local ones such as
// file uris are never sent.
export default function serializeChatMessage(
  message: SendableChatMessage
): Either.Either<string, ParseResult.ParseError> {
  return encodePayload(message)
}
