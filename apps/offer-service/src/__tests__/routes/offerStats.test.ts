import {SqlClient, type SqlError} from '@effect/sql'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {OfferStatsResponse} from '@vexl-next/rest-api/src/services/offer/offerStats'
import {Effect, Schema, TestClock, TestContext} from 'effect'
import {OfferDbService} from '../../db/OfferDbService'
import {OfferStatsService} from '../../utils/offerStats'
import {NodeTestingApp} from '../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../utils/runPromiseInMockedEnvironment'

const activeOfferStats = Schema.decodeUnknownSync(OfferStatsResponse)([
  {countryPrefix: 420, count: 50},
])

const insertActiveOffers = (
  countryPrefix: number,
  count: number
): Effect.Effect<void, SqlError.SqlError, SqlClient.SqlClient> =>
  Effect.gen(function* (_) {
    const sql = yield* _(SqlClient.SqlClient)
    yield* _(sql`
      INSERT INTO
        offer_public (
          admin_id,
          offer_id,
          created_at,
          modified_at,
          report,
          refreshed_at,
          country_prefix
        )
      SELECT
        concat(
          'admin-',
          ${countryPrefix}::integer,
          '-',
          i
        ),
        concat(
          'active-',
          ${countryPrefix}::integer,
          '-',
          i
        ),
        now(),
        now(),
        0,
        now(),
        ${countryPrefix}::integer
      FROM
        generate_series(1, ${count}::integer) AS i
    `)
  })

beforeAll(async () => {
  await runPromiseInMockedEnvironment(
    Effect.gen(function* (_) {
      const sql = yield* _(SqlClient.SqlClient)
      yield* _(insertActiveOffers(420, 50))
      yield* _(insertActiveOffers(421, 49))
      yield* _(sql`
        INSERT INTO
          offer_public (
            admin_id,
            offer_id,
            created_at,
            modified_at,
            report,
            refreshed_at,
            country_prefix
          )
        VALUES
          (
            'expired',
            'expired-420',
            now(),
            now(),
            0,
            now() - interval '30 days',
            420
          ),
          (
            'flagged',
            'flagged-420',
            now(),
            now(),
            1,
            now(),
            420
          ),
          (
            'no-prefix',
            'no-prefix',
            now(),
            now(),
            0,
            now(),
            NULL
          )
      `)
    })
  )
})

describe('Get offer stats', () => {
  it('counts only visible offers of countries with at least 50 offers and caches the result', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const client = yield* _(NodeTestingApp)

        expect(yield* _(client.getOfferStats())).toEqual(activeOfferStats)

        yield* _(insertActiveOffers(422, 50))

        expect(yield* _(client.getOfferStats())).toEqual(activeOfferStats)
      })
    )
  })
})

describe('OfferStatsService', () => {
  it('retries failed lookups after 10 seconds and refreshes stats after an hour', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const offerDb = yield* _(OfferDbService)
        let lookups = 0
        const offerStats = yield* _(
          OfferStatsService,
          Effect.provide(OfferStatsService.Live),
          Effect.provideService(OfferDbService, {
            ...offerDb,
            queryActiveOffersPerCountry: () =>
              Effect.suspend(() => {
                lookups++
                return lookups === 1
                  ? Effect.fail(UnexpectedServerError.blindError())
                  : Effect.succeed(activeOfferStats)
              }),
          })
        )
        const getStats = Effect.either(offerStats.getOfferStats)

        expect((yield* _(getStats))._tag).toBe('Left')
        expect((yield* _(getStats))._tag).toBe('Left')
        expect(lookups).toBe(1)

        yield* _(TestClock.adjust('11 seconds'))
        expect(yield* _(offerStats.getOfferStats)).toEqual(activeOfferStats)
        expect(lookups).toBe(2)

        yield* _(TestClock.adjust('59 minutes'))
        yield* _(offerStats.getOfferStats)
        expect(lookups).toBe(2)

        yield* _(TestClock.adjust('2 minutes'))
        yield* _(offerStats.getOfferStats)
        expect(lookups).toBe(3)
      }).pipe(Effect.provide(TestContext.TestContext))
    )
  })
})
