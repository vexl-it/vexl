import {Array, Effect, type Option, pipe, Schema} from 'effect'
import {cacheSuccess} from './cache'

const Posting = Schema.Struct({
  id: Schema.UUID,
  title: Schema.Trim.pipe(Schema.nonEmptyString()),
  isListed: Schema.Boolean,
  location: Schema.String,
  secondaryLocations: Schema.optional(
    Schema.Array(Schema.Struct({location: Schema.String}))
  ),
  workplaceType: Schema.optional(Schema.NullOr(Schema.String)),
  employmentType: Schema.String,
  descriptionHtml: Schema.String,
  applyUrl: Schema.String.pipe(
    Schema.startsWith('https://jobs.ashbyhq.com/vexl/')
  ),
})

export type Job = typeof Posting.Type

export function jobSlug(job: Job): string {
  const title = job.title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return `${title || 'job'}-${job.id.slice(0, 8)}`
}

export function findJob(
  jobs: readonly Job[],
  slug: string
): Option.Option<Job> {
  return Array.findFirst(jobs, (job) => jobSlug(job) === slug)
}

export function listedJobs(response: unknown) {
  return pipe(
    Schema.decodeUnknown(Schema.Struct({jobs: Schema.Array(Posting)}))(
      response
    ),
    Effect.map(({jobs}) => Array.filter(jobs, (job) => job.isListed))
  )
}

const fetchJobs = Effect.gen(function* () {
  const response = yield* Effect.tryPromise(
    async () =>
      await fetch('https://api.ashbyhq.com/posting-api/job-board/vexl', {
        signal: AbortSignal.timeout(5000),
        cache: 'no-store',
      })
  )
  if (!response.ok) return yield* Effect.fail(response.status)
  const payload: unknown = yield* Effect.tryPromise(
    async () => await response.json()
  )
  return yield* listedJobs(payload)
})

const loadJobs = cacheSuccess(fetchJobs, '10 minutes')

/** An unavailable board is distinct from a successful response with no openings. */
export async function careersJobs(): Promise<readonly Job[] | undefined> {
  return await loadJobs().catch(() => {
    console.error('Unable to load Ashby job postings')
    return undefined
  })
}
