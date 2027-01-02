import {GET} from '@/app/api/admin/rate-limits/route'
import {RateLimitSnapshot} from '@/src/services/rateLimits'
import {Schema} from 'effect'
import {signedInBrowser} from './utils/browser'
import {setUpTestDatabase} from './utils/testDb'

setUpTestDatabase()

const path = '/api/admin/rate-limits?hours=1'

afterEach(() => {
  jest.restoreAllMocks()
})

it('requires the rate limits section before requesting metrics', async () => {
  const browser = await signedInBrowser(['analytics'])
  const fetchMetrics = jest.spyOn(global, 'fetch')
  expect((await browser.send(GET, 'GET', path)).status).toBe(403)
  expect(fetchMetrics).not.toHaveBeenCalled()
})

it.each(['0', '60', '120'])(
  'rejects a %s-second scrape interval before querying Prometheus',
  async (interval) => {
    const browser = await signedInBrowser(['rateLimits'])
    jest.replaceProperty(process, 'env', {
      ...process.env,
      PROMETHEUS_URL: 'http://prometheus.test',
      PROMETHEUS_NAMESPACE: 'test',
      PROMETHEUS_SCRAPE_INTERVAL_SECONDS: interval,
    })
    const fetchMetrics = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(Response.json({}))
    expect((await browser.send(GET, 'GET', path)).status).toBe(503)
    expect(fetchMetrics).not.toHaveBeenCalled()
  }
)

it('returns only endpoint aggregates and distinguishes missing samples from zero traffic', async () => {
  const browser = await signedInBrowser(['rateLimits'])
  jest.replaceProperty(process, 'env', {
    ...process.env,
    PROMETHEUS_URL: 'http://prometheus.test',
    PROMETHEUS_NAMESPACE: 'test',
    PROMETHEUS_SCRAPE_INTERVAL_SECONDS: '59',
  })
  const end = Math.floor(Date.now() / 60000) * 60
  jest.spyOn(Date, 'now').mockReturnValue(end * 1000)
  const series = (decision: string, value: string) => ({
    metric: {
      rate_limit_service: 'User service - prod',
      operation: 'initVerification',
      method: 'POST',
      limit: '100',
      decision,
      instance: 'private-label',
    },
    values: [
      [end - 120, '0'],
      [end, value],
    ],
  })
  jest.spyOn(global, 'fetch').mockResolvedValue(
    Response.json({
      status: 'success',
      data: {
        resultType: 'matrix',
        result: [
          series('blocked', '3'),
          series('peak', '100'),
          series('allowed', '40'),
          series('near', '7'),
        ],
      },
    })
  )
  const response = await browser.send(GET, 'GET', path)
  expect(response.status).toBe(200)
  const body: unknown = await response.json()
  expect(JSON.stringify(body)).not.toContain('private-label')
  const {endpoints} = Schema.decodeUnknownSync(RateLimitSnapshot)(body)
  expect(endpoints).toHaveLength(1)
  expect(endpoints[0].peak).toBe(100)
  expect(endpoints[0].samples.slice(-3)).toEqual([
    null,
    {allowed: 0, near: 0, blocked: 0},
    {allowed: 40, near: 7, blocked: 3},
  ])
})
