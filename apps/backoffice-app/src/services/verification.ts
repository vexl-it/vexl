import {Schema} from 'effect'

export const VerificationData = Schema.Struct({
  asOf: Schema.String,
  hourly: Schema.Array(
    Schema.Struct({
      label: Schema.String,
      provisional: Schema.Boolean,
      values: Schema.Struct({
        success: Schema.NullOr(Schema.Int),
        suspicious: Schema.NullOr(Schema.Int),
        cooldown: Schema.NullOr(Schema.Int),
        in_flight: Schema.NullOr(Schema.Int),
      }),
    })
  ),
  breakdown: Schema.Struct({
    headers: Schema.Array(Schema.String),
    rows: Schema.Array(Schema.Array(Schema.String)),
  }),
})
export type VerificationData = typeof VerificationData.Type
