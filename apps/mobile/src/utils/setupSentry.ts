import * as Sentry from '@sentry/react-native'
import {commitHash, isProd, isStaging} from './environment'

const enableSentry = !__DEV__

console.debug(enableSentry ? 'Sentry enabled' : 'Sentry disabled')

// Untyped sentry-cocoa options, forwarded to native as is. Native NSURLSession
// breadcrumbs and spans would record chat image ids and presigned S3 URLs.
const disabledNativeIosTracking = {
  enableNetworkBreadcrumbs: false,
  enableNetworkTracking: false,
  enableFileIOTracing: false,
}

Sentry.init({
  ...disabledNativeIosTracking,
  dsn: enableSentry
    ? 'https://ce9886ea24e501f0b85a593e91cb6358@o4504456911585280.ingest.sentry.io/4506554312097792'
    : '',
  debug: enableSentry && !isProd, // If `true`, Sentry will try to print out useful debugging information if something goes wrong with sending the event. Set it to `false` in production
  environment: __DEV__ ? 'dev' : isStaging ? 'staging' : 'production',
  release: commitHash,
  tracesSampleRate: 0.2,
  // React Native defaults to propagating sentry-trace to every URL, which
  // would link anonymous requests to authenticated ones. Backends ignore it.
  tracePropagationTargets: [],
})
