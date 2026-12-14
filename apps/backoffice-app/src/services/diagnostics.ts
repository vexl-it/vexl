import {DiagnosticStack} from '@vexl-next/rest-api/src/services/metrics/diagnostics'
import {Schema} from 'effect'

export const DiagnosticGroups = Schema.Array(
  Schema.Struct({
    stack: DiagnosticStack,
    platform: Schema.String,
    version: Schema.String,
    lastDay: Schema.String,
    occurrences: Schema.Number,
    locations: Schema.NullOr(Schema.Array(Schema.String)),
  })
)
