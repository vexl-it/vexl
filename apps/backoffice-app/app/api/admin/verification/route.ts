import {runMetricsDb} from '@/src/server/db'
import {internalServerError, requireSection} from '@/src/server/http'
import {loadVerification} from '@/src/server/verification'
import {NextResponse, type NextRequest} from 'next/server'

export async function GET(request: NextRequest) {
  try {
    const denied = await requireSection(request, 'verification')
    if (denied) return denied
    return NextResponse.json(await runMetricsDb(loadVerification()), {
      headers: {'Cache-Control': 'private, no-store'},
    })
  } catch (error) {
    return internalServerError(error)
  }
}
