import {Array, Effect, type Option, pipe, Schema} from 'effect'
import {globalValue} from 'effect/GlobalValue'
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

// The proxy and the page are compiled separately but run in the same Node process.
const loadJobs = globalValue(Symbol.for('vexl.website.careersJobs'), () =>
  cacheSuccess(fetchJobs, '10 minutes')
)
export const careersUnavailableHeader = 'x-vexl-careers-unavailable'

/** An unavailable board is distinct from a successful response with no openings. */
export async function careersJobs(): Promise<readonly Job[] | undefined> {
  return await loadJobs().catch(() => {
    console.error('Unable to load Ashby job postings')
    return undefined
  })
}
