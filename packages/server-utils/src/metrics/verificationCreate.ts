import {Schema} from 'effect'

export const VERIFICATION_CREATE = 'VERIFICATION_CREATE'

const providerOutcomes = Schema.Literal(
  'success',
  'retry',
  'suspicious',
  'in_block_list',
  'invalid_number',
  'repeated_attempts',
  'other_block',
  'provider_error'
)
export type VerificationProviderOutcome = typeof providerOutcomes.Type

export const VerificationCreateOutcome = Schema.Literal(
  ...providerOutcomes.literals,
  'in_flight',
  'cooldown',
  'guard_error'
)
export type VerificationCreateOutcome = typeof VerificationCreateOutcome.Type
