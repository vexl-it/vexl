import {ANALYTICS_VIEWS} from '@/src/components/analytics/views'
import {redirect} from 'next/navigation'

export default function AnalyticsPage() {
  redirect(`/analytics/${ANALYTICS_VIEWS[0].slug}`)
}
