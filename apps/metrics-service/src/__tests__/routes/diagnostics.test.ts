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
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const client = yield* NodeTestingApp
      yield* client.relayDiagnostic({payload: yield* seal(report)})
      yield* client.relayAnalyticsState({payload: yield* seal(report)})
      for (const bad of [
        {...report, installationId: 'test'},
        {...report, stack: {...report.stack, message: 'test'}},
        {...report, stack: {...report.stack, frames: ['https://example.test']}},
      ]) {
        const payload = yield* seal(bad)
        expectErrorResponse(InvalidAnalyticsStateError)(
          yield* Effect.either(client.relayDiagnostic({payload}))
        )
      }
      expect(
        yield* sql`
          SELECT
            report,
            occurrences::int
          FROM
            diagnostic_reports
        `
      ).toEqual([{report, occurrences: 2}])
      expect(
        yield* sql`
          SELECT
            *
          FROM
            analytics_states
        `
      ).toEqual([])
      yield* sql`
        UPDATE diagnostic_reports
        SET
          DAY = DAY -30
      `
      yield* expireAnalyticsStatesTask
      expect(
        yield* sql`
          SELECT
            *
          FROM
            diagnostic_reports
        `
      ).toEqual([])
    })
  )
})
