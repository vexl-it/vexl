import {
  CLUB_CODE_ALPHABET,
  CLUB_CODE_LENGTH,
  ClubCode,
} from '@vexl-next/domain/src/general/clubs'
import {Array, Effect, Schema} from 'effect'
import {randomInt} from 'node:crypto'

export const generateRandomInviteCode = Effect.sync(() =>
  Schema.decodeSync(ClubCode)(
    Array.makeBy(CLUB_CODE_LENGTH, () =>
      CLUB_CODE_ALPHABET.charAt(randomInt(CLUB_CODE_ALPHABET.length))
    ).join('')
  )
)
