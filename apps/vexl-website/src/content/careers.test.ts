import {Effect, Option} from 'effect'
import {toHtml} from 'hast-util-to-html'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {findJob, jobSlug, listedJobs} from './careers'
import {sanitizeJobHtml} from './sanitizePostHtml'

const job = {
  id: 'bbff4422-f030-4bb1-bac7-e7c9212b581b',
  title: 'Vývojář / React Native',
  location: 'Prague',
  workplaceType: null,
  employmentType: 'FullTime',
  isListed: true,
  descriptionHtml: '<p>Join the team.</p>',
  applyUrl:
    'https://jobs.ashbyhq.com/vexl/bbff4422-f030-4bb1-bac7-e7c9212b581b/application',
}

describe('Ashby postings', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.resetModules()
  })

  it('shows listed roles across all Vexl departments', async () => {
    const other = {...job, id: 'a912e957-bca6-496b-b645-f423bddf49ef'}
    const response = {
      jobs: [
        {...job, department: 'Engineering'},
        {...other, department: 'Design'},
        {...job, isListed: false},
      ],
    }
    expect(await Effect.runPromise(listedJobs(response))).toEqual([job, other])
  })

  it('uses the title and ID to distinguish roles and reject removed listings', () => {
    const slug = jobSlug(job)
    expect(slug).toBe('vyvojar-react-native-bbff4422')
    expect(findJob([job], slug)).toEqual(Option.some(job))
    expect(findJob([], slug)).toEqual(Option.none())
    expect(findJob([job], 'vyvojar-react-native-11223344')).toEqual(
      Option.none()
    )
  })

  it('rejects invalid feeds and links outside the Vexl board', async () => {
    for (const response of [
      {},
      {jobs: [{...job, applyUrl: job.applyUrl.replace('/vexl/', '/other/')}]},
      {
        jobs: [
          {...job, applyUrl: 'https://jobs.ashbyhq.com.example.org/apply'},
        ],
      },
    ]) {
      expect(
        await Effect.runPromise(Effect.isFailure(listedJobs(response)))
      ).toBe(true)
    }
  })

  it('preserves formatting but strips scripts, tracking images and embeds', () => {
    const html =
      '<h2>Role</h2><p onclick="bad()">Hello</p><script>bad()</script><img src="https://resources.vexl.it/x"><iframe src="https://www.youtube.com/embed/test"></iframe>'
    expect(toHtml(sanitizeJobHtml(html))).toBe('<h2>Role</h2><p>Hello</p>')
  })

  it('treats a board with no published roles as a successful response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({jobs: []})))
    const {careersJobs} = await import('./careers')
    expect(await careersJobs()).toEqual([])
  })

  it('retries failed requests, then reuses a successful response', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const request = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, {status: 503}))
      .mockResolvedValueOnce(Response.json({jobs: [job]}))
    vi.stubGlobal('fetch', request)
    const {careersJobs} = await import('./careers')
    expect(await careersJobs()).toBeUndefined()
    expect(await careersJobs()).toEqual([job])
    expect(await careersJobs()).toEqual([job])
    expect(request).toHaveBeenCalledTimes(2)
    expect(request).toHaveBeenCalledWith(
      'https://api.ashbyhq.com/posting-api/job-board/vexl',
      expect.objectContaining({cache: 'no-store'})
    )
  })
})
