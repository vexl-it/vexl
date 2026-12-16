import {HttpClient} from '@effect/platform'
import {SqlClient, type SqlError} from '@effect/sql'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {CommonAndSecurityHeaders} from '@vexl-next/rest-api/src/apiSecurity'
import {VexlAppMetaHeader} from '@vexl-next/rest-api/src/commonHeaders'
import {RedisService} from '@vexl-next/server-utils/src/RedisService'
import {Effect, Schema} from 'effect'
import {OfferDbService} from '../../db/OfferDbService'
import {refreshRegionalOfferCounts} from '../../offerStatsWorker'
import {regionalOfferCountsKey} from '../../utils/regionalOfferCounts'
import {
  createMockedUser,
  makeTestCommonAndSecurityHeaders,
} from '../utils/createMockedUser'
import {NodeTestingApp} from '../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../utils/runPromiseInMockedEnvironment'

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
      yield* _(insertActiveOffers(420, 29))
      yield* _(insertActiveOffers(421, 19))
      yield* _(insertActiveOffers(43, 20))
      yield* _(insertActiveOffers(49, 38))
      yield* _(insertActiveOffers(44, 105))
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

describe('Get regional offer count', () => {
  it('requires credentials', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const client = yield* _(HttpClient.HttpClient)
        const response = yield* _(client.get('/api/v1/offers/regional-count'))
        expect(yield* _(response.json)).toMatchObject({
          _tag: 'UnauthorizedError',
          status: 401,
        })
      })
    )
  })

  it('returns only the rounded count of the requested region', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const client = yield* _(NodeTestingApp)
        const user = yield* _(createMockedUser('+420733333330'))
        const headers = makeTestCommonAndSecurityHeaders(user.authHeaders)
        const getCount = (
          countryPrefix?: number
        ): Effect.Effect<number, unknown> =>
          client
            .getRegionalOfferCount({
              headers: new CommonAndSecurityHeaders({
                ...headers,
                'vexl-app-meta': Schema.decodeSync(VexlAppMetaHeader)({
                  platform: 'IOS',
                  versionCode: 260800100,
                  semver: '26.8.1',
                  appSource: 'TESTFLIGHT',
                  language: 'cs',
                  isDeveloper: false,
                  prefix: countryPrefix,
                }),
              }),
            })
            .pipe(Effect.map(({count}) => count))

        // Before the first job, even a populated region has no estimate.
        expect(yield* _(getCount(420))).toBe(0)
        yield* _(refreshRegionalOfferCounts)

        // The expired and flagged rows must not push 29 active offers up to 30.
        expect(yield* _(getCount(420))).toBe(20)
        expect(yield* _(getCount(421))).toBe(0)
        expect(yield* _(getCount(43))).toBe(20)
        expect(yield* _(getCount(49))).toBe(30)
        expect(yield* _(getCount(44))).toBe(100)
        expect(yield* _(getCount())).toBe(0)

        const sql = yield* _(SqlClient.SqlClient)
        yield* _(sql`
          UPDATE offer_public
          SET
            report = 1
          WHERE
            country_prefix = 420
        `)
        yield* _(insertActiveOffers(48, 30))
        expect(yield* _(getCount(48))).toBe(0)
        expect(yield* _(getCount(420))).toBe(20)

        const db = yield* _(OfferDbService)
        const failed = yield* _(
          refreshRegionalOfferCounts.pipe(
            Effect.provideService(OfferDbService, {
              ...db,
              queryActiveOffersPerCountry: () =>
                Effect.fail(UnexpectedServerError.blindError()),
            }),
            Effect.flip
          )
        )
        expect(failed._tag).toBe('UnexpectedServerError')
        expect(yield* _(getCount(420))).toBe(20)

        yield* _(refreshRegionalOfferCounts)
        expect(yield* _(getCount(420))).toBe(0)
        expect(yield* _(getCount(48))).toBe(30)

        const redis = yield* _(RedisService)
        const key = yield* _(regionalOfferCountsKey)
        yield* _(redis.set(Schema.String)(key, 'invalid'))
        expect(yield* _(getCount(48))).toBe(0)

        yield* _(refreshRegionalOfferCounts)
        expect(yield* _(getCount(48))).toBe(30)
      })
    )
  })

  it('leaves the offer sync response unchanged', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const app = yield* _(NodeTestingApp)
        const user = yield* _(createMockedUser('+420733333330'))
        expect(
          yield* _(
            app.getOffersForMeModifiedOrCreatedAfterPaginated({
              urlParams: {limit: 30},
              headers: makeTestCommonAndSecurityHeaders(user.authHeaders),
            })
          )
        ).toEqual({
          items: [],
          hasNext: false,
          limit: 30,
          nextPageToken: null,
        })
      })
    )
  })
})
