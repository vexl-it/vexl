import {SqlClient} from '@effect/sql'
import {generateUuid} from '@vexl-next/domain/src/utility/Uuid.brand'
import {Array, Effect} from 'effect'
import {readFileSync} from 'node:fs'
import {MetricsDbService} from '../db/MetricsDbService'
import {runPromiseInMockedEnvironment} from './utils/runPromiseInMockedEnvironment'

const rule = readFileSync('alerts/verification-fraud.sql', 'utf8')

it('alerts once for 20 provider fraud decisions inside a rolling minute and ignores old spikes', async () => {
  await runPromiseInMockedEnvironment(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const {insertMetricRecord} = yield* MetricsDbService
      const firing = sql.unsafe(rule)
      const now = Date.now()
      const insert = (
        ageMs: number,
        outcome = 'suspicious'
      ): ReturnType<typeof insertMetricRecord> =>
        insertMetricRecord({
          uuid: generateUuid(),
          name: 'VERIFICATION_CREATE',
          timestamp: new Date(now - ageMs),
          value: 1,
          type: 'Increment',
          attributes: {outcome},
        })

      yield* Effect.forEach(Array.range(1, 20), () => insert(610000))
      yield* Effect.forEach(Array.range(1, 19), () => insert(90000))
      yield* Effect.forEach(
        ['cooldown', 'in_flight', 'retry', 'in_block_list', 'provider_error'],
        (outcome) => insert(40000, outcome)
      )
      expect(yield* firing).toEqual([{firing: 0}])
      yield* insert(30000)
      expect(yield* firing).toEqual([{firing: 0}])
      yield* insert(30001)
      expect(yield* firing).toEqual([{firing: 1}])
      yield* Effect.forEach(Array.range(1, 20), () => insert(5000))
      expect(yield* firing).toEqual([{firing: 1}])
    })
  )
})
