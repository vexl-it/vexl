import {SqlClient, SqlResolver} from '@effect/sql'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {Effect, flow} from 'effect'
import {MessageRecordId} from '../domain'

export const createUpdateMessageAsPulledByMessageRecord = Effect.gen(
  function* () {
    const sql = yield* SqlClient.SqlClient

    const resolver = yield* SqlResolver.void('updateMessageAsPulledByInboxId', {
      Request: MessageRecordId,
      execute: (params) => sql`
        UPDATE message
        SET
          pulled = TRUE
        WHERE
          ${sql.in('id', params)}
      `,
    })

    return flow(
      resolver.execute,
      UnexpectedServerError.wrapErrors(
        'Error in updateMessageAsPulledByInboxId'
      ),
      Effect.withSpan('updateMessageAsPulledByInboxId find')
    )
  }
)
