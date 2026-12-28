import {RpcSerialization, RpcServer} from '@effect/rpc'
import {Rpcs} from '@vexl-next/rest-api/src/services/notification/Rpcs'
import {Array, Cause, Layer, Schema} from 'effect'

const isRequest = Schema.is(
  Schema.Struct({
    _tag: Schema.Literal('Request'),
    id: Schema.Union(Schema.String, Schema.Int),
  })
)
const isControl = Schema.is(
  Schema.Struct({
    _tag: Schema.Literal('Ack', 'Interrupt'),
    requestId: Schema.Int,
  })
)
const isChunk = Schema.is(
  Schema.Struct({
    _tag: Schema.Literal('Chunk'),
    requestId: Schema.String,
  })
)
const isV3Exit = Schema.is(
  Schema.Struct({
    _tag: Schema.Literal('Exit'),
    requestId: Schema.String,
    exit: Schema.encodedSchema(
      Schema.Exit({
        success: Schema.Void,
        failure: Schema.Unknown,
        defect: Schema.Unknown,
      })
    ),
  })
)

type V3Cause = Schema.CauseEncoded<unknown, unknown>
const V4Reason = Schema.Union(
  Schema.Struct({_tag: Schema.Literal('Fail'), error: Schema.Unknown}),
  Schema.Struct({_tag: Schema.Literal('Die'), defect: Schema.Unknown}),
  Schema.Struct({
    _tag: Schema.Literal('Interrupt'),
    fiberId: Schema.optional(Schema.NullOr(Schema.Number)),
  })
)
type V4Reason = typeof V4Reason.Type

const isV4Exit = Schema.is(
  Schema.Struct({
    _tag: Schema.Literal('Exit'),
    requestId: Schema.String,
    exit: Schema.Union(
      Schema.Struct({_tag: Schema.Literal('Success'), value: Schema.Null}),
      Schema.Struct({
        _tag: Schema.Literal('Failure'),
        cause: Schema.Array(V4Reason),
      })
    ),
  })
)

function legacyCause(reasons: readonly V4Reason[]): V3Cause {
  return Array.reduce(
    reasons,
    {_tag: 'Empty'},
    (left: V3Cause, reason): V3Cause => {
      const right: V3Cause =
        reason._tag !== 'Interrupt'
          ? reason
          : {
              _tag: 'Interrupt',
              fiberId:
                reason.fiberId == null
                  ? {_tag: 'None'}
                  : {_tag: 'Runtime', id: reason.fiberId, startTimeMillis: 0},
            }
      return left._tag === 'Empty' ? right : {_tag: 'Sequential', left, right}
    }
  )
}

// A v4 server must still send the original exit shape to installed apps.
function toLegacy(frame: unknown): unknown {
  if (!isV4Exit(frame)) return frame
  return {
    ...frame,
    exit:
      frame.exit._tag === 'Success'
        ? {_tag: 'Success'}
        : {_tag: 'Failure', cause: legacyCause(frame.exit.cause)},
  }
}

function reasons(cause: V3Cause): readonly V4Reason[] {
  switch (cause._tag) {
    case 'Empty':
      return []
    case 'Sequential':
    case 'Parallel':
      return [...reasons(cause.left), ...reasons(cause.right)]
    case 'Interrupt':
      return [
        {
          _tag: 'Interrupt',
          fiberId: cause.fiberId._tag === 'Runtime' ? cause.fiberId.id : null,
        },
      ]
    case 'Fail':
    case 'Die':
      return [cause]
  }
}

function toV4(frame: unknown): unknown {
  if (isChunk(frame)) return {...frame, requestId: Number(frame.requestId)}
  if (!isV3Exit(frame)) return frame
  return {
    ...frame,
    requestId: Number(frame.requestId),
    exit:
      frame.exit._tag === 'Success'
        ? {_tag: 'Success', value: null}
        : {_tag: 'Failure', cause: reasons(frame.exit.cause)},
  }
}

// Each socket has one client. Android and Effect v3 use string IDs, Effect v4
// uses numbers. Keep the v3 server's bigint conversion behind this boundary.
export function notificationParser(
  parser: RpcSerialization.Parser,
  server: 'v3' | 'v4'
): RpcSerialization.Parser {
  if (server === 'v4') {
    // v4 already preserves the original request ID, including on acknowledgements.
    return {
      decode: parser.decode,
      encode: (frame) => parser.encode(toLegacy(frame)),
    }
  }

  let numericIds: boolean | undefined
  return {
    decode: (data) =>
      Array.map(parser.decode(data), (frame) => {
        if (isRequest(frame)) {
          const numeric = typeof frame.id === 'number'
          numericIds ??= numeric
          if (numericIds !== numeric)
            throw new Cause.IllegalArgumentException('Mixed RPC ID types')
          return numeric ? {...frame, id: String(frame.id)} : frame
        }
        if (numericIds && isControl(frame))
          return {...frame, requestId: String(frame.requestId)}
        return frame
      }),
    encode: (frame) => parser.encode(numericIds ? toV4(frame) : frame),
  }
}

const notificationSerialization = RpcSerialization.RpcSerialization.of({
  ...RpcSerialization.ndjson,
  unsafeMake: () =>
    notificationParser(RpcSerialization.ndjson.unsafeMake(), 'v3'),
})

export const notificationRpcRouter = RpcServer.layerHttpRouter({
  group: Rpcs,
  path: '/rpc',
  protocol: 'websocket',
}).pipe(
  Layer.provide(
    Layer.succeed(RpcSerialization.RpcSerialization, notificationSerialization)
  )
)
