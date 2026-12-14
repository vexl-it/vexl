import {HttpApiBuilder} from '@effect/platform/index'
import {ChatApiSpecification} from '@vexl-next/rest-api/src/services/chat/specification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {validateChallengeInBody} from '@vexl-next/server-utils/src/services/challenge/utils/validateChallengeInBody'
import {Effect} from 'effect'
import {findAndEnsureReceiverAndSenderInbox} from '../../utils/findAndEnsureReceiverAndSenderInbox'
import {withInboxActionLock} from '../../utils/withInboxActionLock'

export const blockInbox = HttpApiBuilder.handler(
  ChatApiSpecification,
  'Inboxes',
  'blockInbox',
  (req) =>
    Effect.gen(function* (_) {
      yield* _(validateChallengeInBody(req.payload))

      yield* _(
        findAndEnsureReceiverAndSenderInbox({
          receiver: req.payload.publicKey,
          sender: req.payload.publicKeyToBlock,
        })
      )

      return {}
    }).pipe(withInboxActionLock(req.payload.publicKey), makeEndpointEffect)
)
