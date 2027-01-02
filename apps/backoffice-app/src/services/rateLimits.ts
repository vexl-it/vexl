import {Schema} from 'effect'

export const RangeHours = Schema.Literal('1', '6', '24')
export type RangeHours = typeof RangeHours.Type

const Decisions = Schema.Struct({
  allowed: Schema.Number,
  near: Schema.Number,
  blocked: Schema.Number,
})
export type Decisions = typeof Decisions.Type

export const RateLimitSnapshot = Schema.Struct({
  times: Schema.Array(Schema.Number),
  stepMinutes: Schema.Number,
  endpoints: Schema.Array(
    Schema.Struct({
      service: Schema.String,
      operation: Schema.String,
      method: Schema.String,
      limit: Schema.Number,
      peak: Schema.NullOr(Schema.Number),
      samples: Schema.Array(Schema.NullOr(Decisions)),
    })
  ),
})
export type RateLimitSnapshot = typeof RateLimitSnapshot.Type
