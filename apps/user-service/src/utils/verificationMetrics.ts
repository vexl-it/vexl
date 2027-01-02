import {Effect, Metric, Schema} from 'effect'

const blockedReasons = Schema.Literal(
  'suspicious',
  'in_block_list',
  'repeated_attempts',
  'invalid_phone_line',
  'invalid_phone_number'
)

const providerOutcomes = Schema.Literal(
  ...blockedReasons.literals,
  'success',
  'retry',
  'blocked_other',
  'error'
)
export type ProviderOutcome = typeof providerOutcomes.Type

const outcomes = Schema.Literal(
  ...providerOutcomes.literals,
  'cooldown',
  'ip_cooldown',
  'guard_error'
)

export const providerOutcome = (result: {
  status: string
  reason?: string
}): ProviderOutcome => {
  if (result.status === 'success' || result.status === 'retry')
    return result.status
  if (result.status !== 'blocked') return 'error'
  return Schema.is(blockedReasons)(result.reason)
    ? result.reason
    : 'blocked_other'
}

const verificationCreates = Metric.counter('verification_create_total', {
  incremental: true,
  description: 'Phone verification starts by provider or local outcome',
})
const counter = (
  outcome: typeof outcomes.Type
): Metric.Metric.Counter<number> =>
  Metric.tagged(verificationCreates, 'outcome', outcome)

export const countVerificationOutcome = (
  outcome: typeof outcomes.Type
): Effect.Effect<void> => Metric.increment(counter(outcome))

// Give Prometheus a baseline for the first burst after a restart.
export const initializeVerificationMetrics = Effect.forEach(
  outcomes.literals,
  (outcome) => Metric.incrementBy(counter(outcome), 0),
  {discard: true}
)
