import {SqlClient} from '@effect/sql'
import {encapsulateRequest} from '@vexl-next/cryptography/src/operations/ohttp'
import {InvalidAnalyticsStateError} from '@vexl-next/rest-api/src/services/metrics/contracts'
import {expectErrorResponse} from '@vexl-next/server-utils/src/tests/expectErrorResponse'
import {Effect} from 'effect'
import {expireAnalyticsStatesTask} from '../../analyticsExpiryWorker'
import {testGatewayKeyConfig} from '../utils/analyticsStates'
import {NodeTestingApp} from '../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../utils/runPromiseInMockedEnvironment'

const report = {
  diagnostic: 1,
  platform: 'IOS',
  version: '26.12.3',
  os: '18.2',
  model: 'iPhone15,4',
  stack: {kind: 'handled', severity: 'error', frames: ['js:1:842']},
}
const seal = (value: unknown): ReturnType<typeof encapsulateRequest> =>
  encapsulateRequest({
    keyConfig: testGatewayKeyConfig,
    plaintext: new TextEncoder().encode(JSON.stringify(value).padEnd(4096)),
  })

it('accepts only reviewed diagnostic fields through either OHTTP path and expires counts independently', async () => {
  await runPromiseInMockedEnvironment(
    Effect.gen(function* (_) {
      const sql = yield* _(SqlClient.SqlClient)
      const client = yield* _(NodeTestingApp)
      yield* _(client.relayDiagnostic({payload: yield* _(seal(report))}))
      yield* _(client.relayAnalyticsState({payload: yield* _(seal(report))}))
      for (const bad of [
        {...report, installationId: 'test'},
        {...report, stack: {...report.stack, message: 'test'}},
        {...report, stack: {...report.stack, frames: ['https://example.test']}},
      ]) {
        const payload = yield* _(seal(bad))
        expectErrorResponse(InvalidAnalyticsStateError)(
          yield* _(Effect.either(client.relayDiagnostic({payload})))
        )
      }
      expect(
        yield* _(sql`
          SELECT
            report,
            occurrences::int
          FROM
            diagnostic_reports
        `)
      ).toEqual([{report, occurrences: 2}])
      expect(
        yield* _(sql`
          SELECT
            *
          FROM
            analytics_states
        `)
      ).toEqual([])
      yield* _(sql`
        UPDATE diagnostic_reports
        SET
          DAY = DAY -30
      `)
      yield* _(expireAnalyticsStatesTask)
      expect(
        yield* _(sql`
          SELECT
            *
          FROM
            diagnostic_reports
        `)
      ).toEqual([])
    })
  )
})
