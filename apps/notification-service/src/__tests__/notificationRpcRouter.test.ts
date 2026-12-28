import {HttpLayerRouter, HttpServer} from '@effect/platform'
import {NodeHttpServer} from '@effect/platform-node'
import {RpcSerialization} from '@effect/rpc'
import {
  DebugMessage,
  KickedOutDueToAnotherConnectionToTheSameTokenError,
  Rpcs,
} from '@vexl-next/rest-api/src/services/notification/Rpcs'
import {Effect, Layer, ManagedRuntime, Schema, Stream} from 'effect'
import assert from 'node:assert/strict'
import {EventEmitter, once} from 'node:events'
import {createServer} from 'node:http'
import {
  notificationParser,
  notificationRpcRouter,
} from '../notificationRpcRouter'

const kicked = new KickedOutDueToAnotherConnectionToTheSameTokenError()
const releases = new EventEmitter()
const handlers = Rpcs.toLayer({
  listenToNotifications: ({connectionKind}) =>
    connectionKind === 'background'
      ? Stream.make(
          new DebugMessage({text: 'one'}),
          new DebugMessage({text: 'two'})
        ).pipe(
          Stream.rechunk(1),
          Stream.ensuring(
            Effect.sync(() => {
              releases.emit('closed')
            })
          )
        )
      : Stream.fail(kicked),
})
const runtime = ManagedRuntime.make(
  HttpLayerRouter.serve(
    notificationRpcRouter.pipe(Layer.provide(handlers))
  ).pipe(
    Layer.provideMerge(
      NodeHttpServer.layer(createServer, {host: '127.0.0.1', port: 0})
    )
  )
)
afterAll(async () => {
  await runtime.dispose()
})

async function connect(): Promise<WebSocket> {
  const {address} = await runtime.runPromise(HttpServer.HttpServer)
  assert(address._tag === 'TcpAddress')
  const socket = new WebSocket(`ws://127.0.0.1:${address.port}/rpc`)
  await once(socket, 'open')
  return socket
}

function request(id: number | string, background: boolean): object {
  return {
    _tag: 'Request',
    tag: 'listenToNotifications',
    id,
    headers: [],
    payload: {
      version: 260800100,
      platform: 'ANDROID',
      notificationToken: 'vexl_nt_secret_fixture',
      ...(background ? {connectionKind: 'background'} : {}),
    },
  }
}

async function exchange(socket: WebSocket, frame: object): Promise<unknown> {
  const response = once(socket, 'message', {signal: AbortSignal.timeout(3000)})
  socket.send(JSON.stringify(frame) + '\n')
  const [event]: readonly unknown[] = await response
  const {data} = Schema.decodeUnknownSync(Schema.Struct({data: Schema.String}))(
    event
  )
  expect(data.endsWith('\n')).toBe(true)
  return Schema.decodeUnknownSync(Schema.parseJson())(data)
}

it.each(['0', 0])(
  'delivers two acknowledged chunks and the matching exit for request %p',
  async (id) => {
    const socket = await connect()
    try {
      expect(await exchange(socket, {_tag: 'Ping'})).toEqual({_tag: 'Pong'})
      const ack = {_tag: 'Ack', requestId: id}
      const chunk = (text: string): object => ({
        _tag: 'Chunk',
        requestId: id,
        values: [{_tag: 'DebugMessage', text}],
      })
      expect(await exchange(socket, request(id, true))).toEqual(chunk('one'))
      expect(await exchange(socket, ack)).toEqual(chunk('two'))
      expect(await exchange(socket, ack)).toEqual({
        _tag: 'Exit',
        requestId: id,
        exit:
          typeof id === 'string'
            ? {_tag: 'Success'}
            : {_tag: 'Success', value: null},
      })
    } finally {
      socket.close()
    }
  }
)

it('keeps failure formats isolated between simultaneous legacy and v4 sockets', async () => {
  const legacy = await connect()
  const current = await connect()
  try {
    const reason = {_tag: 'Fail', error: {_tag: kicked._tag}}
    const failure = (requestId: string | number, cause: unknown): object => ({
      _tag: 'Exit',
      requestId,
      exit: {_tag: 'Failure', cause},
    })
    expect(await exchange(current, request(7, false))).toEqual(
      failure(7, [reason])
    )
    expect(await exchange(legacy, request('7', false))).toEqual(
      failure('7', reason)
    )
    expect(await exchange(current, request(8, false))).toEqual(
      failure(8, [reason])
    )
  } finally {
    legacy.close()
    current.close()
  }
})

it('releases a stalled Android subscription on disconnect and accepts the same ID after reconnect', async () => {
  for (const action of ['close', 'interrupt']) {
    const socket = await connect()
    try {
      expect(await exchange(socket, request('0', true))).toMatchObject({
        _tag: 'Chunk',
        requestId: '0',
      })
      const released = once(releases, 'closed', {
        signal: AbortSignal.timeout(3000),
      })
      if (action === 'close') socket.close()
      else
        socket.send(JSON.stringify({_tag: 'Interrupt', requestId: '0'}) + '\n')
      await released
    } finally {
      socket.close()
    }
  }
})

it('preserves v4 frames and restores legacy exits when the server upgrades', () => {
  const parser = notificationParser(RpcSerialization.ndjson.unsafeMake(), 'v4')
  const exit = (requestId: string | number, exit: object): object => ({
    _tag: 'Exit',
    requestId,
    exit,
  })
  const encode = (frame: object): unknown =>
    Schema.decodeUnknownSync(Schema.parseJson())(parser.encode(frame))
  const fail = {_tag: 'Fail', error: {_tag: kicked._tag}}
  const die = {_tag: 'Die', defect: 'fixture'}
  const success = {_tag: 'Success', value: null}
  const failure = {_tag: 'Failure', cause: [fail]}
  expect(encode(exit(0, success))).toEqual(exit(0, success))
  expect(encode(exit(0, failure))).toEqual(exit(0, failure))
  expect(encode(exit('0', success))).toEqual(exit('0', {_tag: 'Success'}))
  expect(encode(exit('0', failure))).toEqual(
    exit('0', {_tag: 'Failure', cause: fail})
  )
  expect(encode(exit('0', {_tag: 'Failure', cause: [fail, die]}))).toEqual(
    exit('0', {
      _tag: 'Failure',
      cause: {_tag: 'Sequential', left: fail, right: die},
    })
  )
})
