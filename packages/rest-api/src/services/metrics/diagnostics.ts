import {Schema} from 'effect'

const frames = (pattern: RegExp): Schema.Schema<readonly string[]> =>
  Schema.Array(
    Schema.String.pipe(Schema.maxLength(160), Schema.pattern(pattern))
  ).pipe(Schema.minItems(1), Schema.maxItems(20))

export const DiagnosticStack = Schema.Union(
  Schema.Struct({
    kind: Schema.Literal('handled', 'javascript'),
    severity: Schema.Literal('info', 'warn', 'error', 'fatal'),
    bundle: Schema.optional(Schema.UUID),
    frames: frames(/^js:[1-9]\d{0,6}:\d{1,9}$/),
  }),
  Schema.Struct({
    kind: Schema.Literal('native'),
    frames: Schema.Union(
      frames(/^[0-9a-f]{16,64}:[0-9a-f]{1,16}$/),
      frames(/^jvm:[\w.$]+\.(?:[\w$-]+|<init>|<clinit>):\d{1,9}$/)
    ),
  })
)
export type DiagnosticStack = typeof DiagnosticStack.Type

export const DiagnosticReport = Schema.Struct({
  diagnostic: Schema.Literal(1),
  platform: Schema.Literal('IOS', 'ANDROID'),
  version: Schema.String.pipe(Schema.pattern(/^\d{1,3}\.\d{1,2}\.\d{1,3}$/)),
  os: Schema.optional(
    Schema.String.pipe(Schema.pattern(/^\d{1,3}(?:\.\d{1,3}){0,2}$/))
  ),
  model: Schema.optional(
    Schema.String.pipe(Schema.pattern(/^[a-zA-Z0-9][a-zA-Z0-9 ,.()_+-]{0,47}$/))
  ),
  prefix: Schema.optional(Schema.Int.pipe(Schema.between(1, 999))),
  stack: DiagnosticStack,
}).annotations({parseOptions: {onExcessProperty: 'error'}})
export type DiagnosticReport = typeof DiagnosticReport.Type

export const decodeReport = Schema.decodeUnknownOption(DiagnosticReport)
