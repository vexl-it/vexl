import {badRequest, requireSection} from '@/src/server/http'
import {loadRateLimits} from '@/src/server/rateLimits'
import {RangeHours} from '@/src/services/rateLimits'
import {Option, Schema} from 'effect'
import {NextResponse, type NextRequest} from 'next/server'

const headers = {'Cache-Control': 'private, no-store'}
const decodeScrapeSeconds = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, 59))
)

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await requireSection(request, 'rateLimits')
  if (denied) return denied
  const hours = Schema.decodeUnknownOption(RangeHours)(
    request.nextUrl.searchParams.get('hours')
  )
  if (Option.isNone(hours)) return badRequest('Invalid time range')
  const {PROMETHEUS_URL, PROMETHEUS_NAMESPACE} = process.env
  const scrapeSeconds = decodeScrapeSeconds(
    process.env.PROMETHEUS_SCRAPE_INTERVAL_SECONDS ?? '30'
  )
  if (
    !PROMETHEUS_URL ||
    !PROMETHEUS_NAMESPACE ||
    Option.isNone(scrapeSeconds)
  ) {
    return NextResponse.json(
      {error: 'Rate limit monitoring is not configured.'},
      {status: 503, headers}
    )
  }
  try {
    const snapshot = await loadRateLimits(
      PROMETHEUS_URL,
      PROMETHEUS_NAMESPACE,
      hours.value,
      scrapeSeconds.value
    )
    return NextResponse.json(snapshot, {headers})
  } catch {
    return NextResponse.json(
      {error: 'Could not load rate limit metrics.'},
      {status: 502, headers}
    )
  }
}
