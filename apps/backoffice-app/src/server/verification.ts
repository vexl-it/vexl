import {formatValue} from '@/src/services/analytics/domain'
import {type VerificationData} from '@/src/services/verification'
import {PgClient} from '@effect/sql-pg'
import {
  VERIFICATION_CREATE,
  VerificationCreateOutcome,
} from '@vexl-next/server-utils/src/metrics/verificationCreate'
import {Array, Effect, Record, Schema} from 'effect'
import {type QueryResult} from './analytics/query'
import {countOrNull} from './analytics/stats'

const HOUR = 60 * 60 * 1000
const OUTCOMES: Record<
  VerificationCreateOutcome,
  readonly [string, 'Prelude' | 'Local']
> = {
  success: ['Success', 'Prelude'],
  retry: ['Retry', 'Prelude'],
  suspicious: ['Suspected fraud', 'Prelude'],
  in_block_list: ['Block list', 'Prelude'],
  invalid_number: ['Invalid number', 'Prelude'],
  repeated_attempts: ['Repeated attempts', 'Prelude'],
  other_block: ['Other block', 'Prelude'],
  provider_error: ['Provider error', 'Prelude'],
  cooldown: ['Cooldown', 'Local'],
  in_flight: ['Already in flight', 'Local'],
  guard_error: ['Guard error', 'Local'],
}

const Row = Schema.Struct({
  bucket: Schema.Int,
  outcome: VerificationCreateOutcome,
  count: Schema.Int,
})

export const loadVerification = (): QueryResult<VerificationData> =>
  Effect.gen(function* () {
    const sql = yield* PgClient.PgClient
    const end = Math.floor(Date.now() / 60000) * 60000
    const start = end - 24 * HOUR
    const from = new Date(start).toISOString()
    const to = new Date(end).toISOString()
    const rows = yield* sql`
      SELECT
        floor(
          extract(
            epoch
            FROM
              (
                "timestamp" - ${from}::timestamp
              )
          ) / 3600
        )::int AS bucket,
        attributes ->> 'outcome' AS outcome,
        sum(value)::int AS count
      FROM
        metrics
      WHERE
        name = ${VERIFICATION_CREATE}
        AND attributes ->> 'outcome' IN ${sql.in(
        VerificationCreateOutcome.literals
      )}
        AND "timestamp" >= ${from}::timestamp
        AND "timestamp" < ${to}::timestamp
      GROUP BY
        1,
        2
    `.pipe(Effect.flatMap(Schema.decodeUnknown(Schema.Array(Row))))

    const count = (
      outcome: VerificationCreateOutcome,
      bucket?: number
    ): number | null =>
      countOrNull(
        Array.reduce(rows, 0, (total, row) =>
          row.outcome === outcome &&
          (bucket === undefined || row.bucket === bucket)
            ? total + row.count
            : total
        )
      )

    return {
      asOf: to,
      hourly: Array.makeBy(24, (index) => ({
        label: new Date(start + index * HOUR).toISOString().slice(11, 16),
        provisional: false,
        values: {
          success: count('success', index),
          suspicious: count('suspicious', index),
          cooldown: count('cooldown', index),
          in_flight: count('in_flight', index),
        },
      })),
      breakdown: {
        headers: ['Outcome', 'Source', 'Last hour', 'Last 24 hours'],
        rows: Array.map(
          Record.toEntries(OUTCOMES),
          ([key, [label, source]]) => [
            label,
            source,
            formatValue.count(count(key, 23)),
            formatValue.count(count(key)),
          ]
        ),
      },
    }
  })
