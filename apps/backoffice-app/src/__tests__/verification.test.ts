import {GET} from '@/app/api/admin/verification/route'
import {Schema} from 'effect'
import {type runDb} from '../server/db'
import {VerificationData} from '../services/verification'
import {makeBrowser, signedInBrowser} from './utils/browser'
import {runSql, setUpTestDatabase} from './utils/testDb'

jest.mock('../server/db', () => {
  const db = jest.requireActual<{runDb: typeof runDb}>('../server/db')
  return {...db, runMetricsDb: db.runDb}
})

setUpTestDatabase()

const path = '/api/admin/verification'

it('requires the Verification section independently of Analytics', async () => {
  const analytics = await signedInBrowser(['analytics'])
  expect((await makeBrowser().send(GET, 'GET', path)).status).toBe(401)
  expect((await analytics.send(GET, 'GET', path)).status).toBe(403)
})

it('keeps fraud, local denials and guard errors separate and hides small hourly groups', async () => {
  await runSql(
    (sql) => sql`
      CREATE TABLE metrics (
        name text,
        timestamp timestamp,
        value int,
        attributes jsonb
      )
    `
  )
  await runSql(
    (sql) => sql`
      INSERT INTO
        metrics
      SELECT
        'VERIFICATION_CREATE',
        (now() AT TIME ZONE 'UTC') - age,
        1,
        jsonb_build_object('outcome', outcome)
      FROM
        (
          VALUES
            ('suspicious', interval '15 minutes', 19),
            ('suspicious', interval '90 minutes', 20),
            ('suspicious', interval '25 hours', 50),
            ('cooldown', interval '15 minutes', 21),
            ('in_flight', interval '15 minutes', 22),
            ('guard_error', interval '15 minutes', 23)
        ) AS events (outcome, age, amount),
        generate_series(1, amount)
    `
  )

  const viewer = await signedInBrowser(['verification'])
  const response = await viewer.send(GET, 'GET', path)
  expect(response.status).toBe(200)
  const {hourly, breakdown} = Schema.decodeUnknownSync(VerificationData)(
    await response.json()
  )

  expect(hourly).toHaveLength(24)
  expect(hourly[22].values.suspicious).toBe(20)
  expect(hourly[23].values).toEqual({
    success: null,
    suspicious: null,
    cooldown: 21,
    in_flight: 22,
  })
  expect(breakdown.rows).toContainEqual([
    'Suspected fraud',
    'Prelude',
    '<20',
    '39',
  ])
  expect(breakdown.rows).toContainEqual(['Guard error', 'Local', '23', '23'])
})
