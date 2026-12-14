import {runMetricsDb} from '@/src/server/db'
import {badRequest, requireSection} from '@/src/server/http'
import {DiagnosticGroups} from '@/src/services/diagnostics'
import {PgClient} from '@effect/sql-pg'
import {Effect, Option, Schema, Stream} from 'effect'
import {NextResponse, type NextRequest} from 'next/server'

const filters = Schema.decodeUnknownOption(
  Schema.Struct({
    platform: Schema.optional(Schema.Literal('', 'IOS', 'ANDROID')),
    kind: Schema.optional(
      Schema.Literal('', 'native', 'javascript', 'handled')
    ),
    version: Schema.optional(
      Schema.String.pipe(Schema.pattern(/^[\d.]{0,10}$/))
    ),
    days: Schema.optional(Schema.Literal('1', '7', '30')),
    order: Schema.optional(Schema.Literal('recent', 'frequent')),
    download: Schema.optional(Schema.Literal('all', 'filtered')),
  }),
  {onExcessProperty: 'error'}
)

const headers = {'Cache-Control': 'private, no-store'}

export async function GET(request: NextRequest): Promise<Response> {
  try {
    const denied = await requireSection(request, 'diagnostics')
    if (denied) return denied
    const input = filters(Object.fromEntries(request.nextUrl.searchParams))
    if (Option.isNone(input)) return badRequest('Invalid diagnostics filters')
    const {download} = input.value
    const {platform, kind, version, days, order} =
      download === 'all' ? {} : input.value
    return await runMetricsDb(
      Effect.gen(function* (_) {
        const sql = yield* _(PgClient.PgClient)
        const where = sql.and([
          sql`
            DAY > (now() AT TIME ZONE 'UTC')::date - ${Number(days ?? 30)}::int
          `,
          ...(platform ? [sql`report ->> 'platform' = ${platform}`] : []),
          ...(kind ? [sql`report -> 'stack' ->> 'kind' = ${kind}`] : []),
          ...(version ? [sql`report ->> 'version' = ${version}`] : []),
        ])
        if (download) {
          const body = sql`
            SELECT
              DAY::text,
              report,
              occurrences::float8,
              locations
            FROM
              diagnostic_reports
            WHERE
              ${where}
            ORDER BY
              DAY DESC,
              digest
          `.stream.pipe(
            Stream.map((row) => JSON.stringify(row)),
            Stream.intersperseAffixes({start: '[', middle: ',\n', end: ']'}),
            Stream.encodeText,
            Stream.toReadableStream
          )
          return new Response(body, {
            headers: {
              ...headers,
              'Content-Type': 'application/json',
              'Content-Disposition':
                'attachment; filename="vexl-diagnostics.json"',
            },
          })
        }
        const sort =
          order === 'recent'
            ? sql`
                last_day DESC,
                occurrences DESC
              `
            : sql`
                occurrences DESC,
                last_day DESC
              `
        const rows = yield* _(sql`
          SELECT
            report -> 'stack' AS stack,
            report ->> 'version' AS version,
            report ->> 'platform' AS platform,
            max(DAY)::text AS last_day,
            sum(occurrences)::float8 AS occurrences,
            (
              jsonb_agg(DISTINCT locations) FILTER (
                WHERE
                  locations IS NOT NULL
              )
            ) -> 0 AS locations
          FROM
            diagnostic_reports
          WHERE
            ${where}
          GROUP BY
            1,
            2,
            3
          ORDER BY
            ${sort},
            stack
          LIMIT
            100
        `)
        const groups = yield* _(Schema.decodeUnknown(DiagnosticGroups)(rows))
        return NextResponse.json(groups, {headers})
      })
    )
  } catch {
    return NextResponse.json(
      {error: 'Could not load diagnostics'},
      {status: 500}
    )
  }
}
