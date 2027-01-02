import {type Effect, Metric} from 'effect'

const verificationOutcomes = Metric.counter('verification_create_total')

export const countVerificationOutcome = (
  outcome: string
): Effect.Effect<void> =>
  Metric.increment(Metric.tagged(verificationOutcomes, 'outcome', outcome))

// Gives Prometheus a baseline, so the alert sees the first burst after a restart.
export const initializeVerificationMetrics = Metric.incrementBy(
  Metric.tagged(verificationOutcomes, 'outcome', 'suspicious'),
  0
)
