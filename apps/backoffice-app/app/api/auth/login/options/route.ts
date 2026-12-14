import {respondWithChallenge} from '@/src/server/access/ceremony'
import {assertSameOrigin} from '@/src/server/access/session'
import {makeAuthenticationOptions} from '@/src/server/access/webauthn'
import {handleAccessRequest} from '@/src/server/http'
import {Effect} from 'effect'
import {type NextRequest} from 'next/server'

export const runtime = 'nodejs'

export const POST = (request: NextRequest) =>
  handleAccessRequest(
    Effect.gen(function* () {
      yield* assertSameOrigin(request)
      const options = yield* makeAuthenticationOptions
      return yield* respondWithChallenge(options, {kind: 'login'})
    })
  )
