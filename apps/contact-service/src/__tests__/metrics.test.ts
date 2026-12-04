import {SqlClient} from '@effect/sql'
import {mockedReportMetric} from '@vexl-next/server-utils/src/tests/mockedMetricsClientService'
import {Effect} from 'effect'
import {
  queryAndReportNumberOfActiveUsers,
  queryAndReportNumberOfInactiveUsers,
} from '../metrics'
import {runPromiseInMockedEnvironment} from './utils/runPromiseInMockedEnvironment'

describe('Active and inactive user gauges', () => {
  it('Reports counts of active and inactive users and of users with analytics on', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const sql = yield* _(SqlClient.SqlClient)
        yield* _(sql`DELETE FROM user_contact`)
        yield* _(sql`DELETE FROM users`)
        // Active window is 30 days (default), inactivity threshold is 2 days
        // (.env.test). pk1, pk2 and pk5 are active; pk2, pk3 and pk4 are
        // inactive. pk1 and pk3 have analytics on, nobody in 48 has.
        yield* _(sql`
          INSERT INTO
            users (
              public_key,
              hash,
              refreshed_at,
              country_prefix,
              analytics_consent
            )
          VALUES
            ('pk1', 'h1', CURRENT_DATE, 420, TRUE),
            ('pk2', 'h2', CURRENT_DATE - 10, 420, FALSE),
            ('pk3', 'h3', CURRENT_DATE - 40, 421, TRUE),
            ('pk4', 'h4', NULL, NULL, FALSE),
            ('pk5', 'h5', CURRENT_DATE, 48, FALSE)
        `)

        mockedReportMetric.mockClear()
        yield* _(queryAndReportNumberOfActiveUsers)
        yield* _(queryAndReportNumberOfInactiveUsers)
        // reports are forked into the background
        yield* _(Effect.sleep(200))

        const expectReported = (
          name: string,
          value: number,
          countryPrefix?: number | 'none'
        ): void => {
          expect(mockedReportMetric).toHaveBeenCalledWith(
            expect.objectContaining({
              name,
              value,
              type: 'Total',
              ...(countryPrefix === undefined
                ? {}
                : {attributes: {countryPrefix}}),
            })
          )
        }
        expectReported('COUNT_OF_ACTIVE_USERS', 3)
        expectReported('COUNT_OF_INACTIVE_USERS', 3)
        // Countries without active users are left out
        expectReported('COUNT_OF_ACTIVE_USERS_BY_COUNTRY', 2, 420)
        expectReported('COUNT_OF_ACTIVE_USERS_BY_COUNTRY', 1, 48)
        // Every country is reported, zero included
        expectReported(
          'COUNT_OF_USERS_WITH_ANALYTICS_CONSENT_BY_COUNTRY',
          1,
          420
        )
        expectReported(
          'COUNT_OF_USERS_WITH_ANALYTICS_CONSENT_BY_COUNTRY',
          1,
          421
        )
        expectReported(
          'COUNT_OF_USERS_WITH_ANALYTICS_CONSENT_BY_COUNTRY',
          0,
          48
        )
        expectReported(
          'COUNT_OF_USERS_WITH_ANALYTICS_CONSENT_BY_COUNTRY',
          0,
          'none'
        )
        expectReported(
          'COUNT_OF_ACTIVE_USERS_WITH_ANALYTICS_CONSENT_BY_COUNTRY',
          1,
          420
        )
        expectReported(
          'COUNT_OF_ACTIVE_USERS_WITH_ANALYTICS_CONSENT_BY_COUNTRY',
          0,
          421
        )
        expectReported(
          'COUNT_OF_ACTIVE_USERS_WITH_ANALYTICS_CONSENT_BY_COUNTRY',
          0,
          48
        )
        expectReported(
          'COUNT_OF_ACTIVE_USERS_WITH_ANALYTICS_CONSENT_BY_COUNTRY',
          0,
          'none'
        )
        expect(mockedReportMetric).toHaveBeenCalledTimes(12)
      })
    )
  })
})
