import {
  VexlNotificationToken,
  VexlNotificationTokenSecret,
} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {createNotificationTrackingId} from '@vexl-next/domain/src/general/NotificationTrackingId.brand'
import {UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {VersionCode} from '@vexl-next/domain/src/utility/VersionCode.brand'
import {VersionString} from '@vexl-next/domain/src/utility/VersionString.brand'
import {
  AppSource,
  makeCommonHeaders,
} from '@vexl-next/rest-api/src/commonHeaders'
import {RedisService} from '@vexl-next/server-utils/src/RedisService'
import {Array, Effect, Option, pipe, Schema} from 'effect'
import {NewChatMessageNoticeSendTask} from '../services/NotificationSocketMessaging/domain'
import {OfflineNotificationBuffer} from '../services/OfflineNotificationBuffer'
import {NodeTestingApp} from './utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from './utils/runPromiseInMockedEnvironment'

// Read by OfflineNotificationBuffer.Live, which is constructed inside each test
process.env.NOTIFICATION_OFFLINE_BUFFER_MAX_COUNT = '3'

const validHeaders = makeCommonHeaders({
  platform: 'ANDROID',
  versionCode: Schema.decodeSync(VersionCode)(100),
  semver: Schema.decodeSync(VersionString)('1.0.0'),
  appSource: Schema.decodeSync(AppSource)('playStore'),
  language: 'en',
  isDeveloper: false,
  deviceModel: Option.none(),
  osVersion: Option.none(),
  prefix: Option.none(),
})

const createSecret = (
  backgroundSocketEnabled: boolean
): Effect.Effect<
  VexlNotificationTokenSecret,
  unknown,
  Effect.Effect.Context<typeof NodeTestingApp>
> =>
  Effect.gen(function* (_) {
    const app = yield* _(NodeTestingApp)
    const createResp = yield* _(
      app.NotificationTokenGroup.CreateNotificationSecret({
        payload: {},
        headers: validHeaders,
      })
    )
    yield* _(
      app.NotificationTokenGroup.updateNoficationInfo({
        payload: {
          secret: createResp.secret,
          backgroundSocketEnabled,
        },
        headers: validHeaders,
      })
    )
    return createResp.secret
  })

const makeTask = (
  notificationToken: VexlNotificationTokenSecret,
  sentAtMs: number
): NewChatMessageNoticeSendTask =>
  new NewChatMessageNoticeSendTask({
    notificationToken,
    targetToken: Schema.decodeSync(VexlNotificationToken)('vexl_nt_test'),
    sendNewChatMessageNotification: true,
    sentAt: Schema.decodeSync(UnixMilliseconds)(sentAtMs),
    trackingId: createNotificationTrackingId(),
  })

describe('OfflineNotificationBuffer', () => {
  it('Buffers tasks only for secrets with background socket enabled', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const buffer = yield* _(OfflineNotificationBuffer)

        const disabledSecret = yield* _(createSecret(false))
        yield* _(buffer.bufferTaskIfEnabled(makeTask(disabledSecret, 1000)))
        const disabledTasks = yield* _(
          buffer.getAndClearBufferedTasks(disabledSecret)
        )
        expect(disabledTasks).toHaveLength(0)

        const enabledSecret = yield* _(createSecret(true))
        const task = makeTask(enabledSecret, 1000)
        yield* _(buffer.bufferTaskIfEnabled(task))

        const bufferedTasks = yield* _(
          buffer.getAndClearBufferedTasks(enabledSecret)
        )
        expect(bufferedTasks).toHaveLength(1)
        expect(bufferedTasks[0]?.trackingId).toEqual(task.trackingId)

        // Draining clears the buffer
        const drainedAgain = yield* _(
          buffer.getAndClearBufferedTasks(enabledSecret)
        )
        expect(drainedAgain).toHaveLength(0)
      }).pipe(Effect.provide(OfflineNotificationBuffer.Live))
    )
  })

  it('Replays tasks oldest first and keeps only the newest up to the cap', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const buffer = yield* _(OfflineNotificationBuffer)
        const secret = yield* _(createSecret(true))

        const tasks = pipe(
          Array.range(1, 5),
          Array.map((i) => makeTask(secret, i * 1000))
        )
        yield* _(
          Effect.forEach(tasks, (task) => buffer.bufferTaskIfEnabled(task))
        )

        const bufferedTasks = yield* _(buffer.getAndClearBufferedTasks(secret))

        // NOTIFICATION_OFFLINE_BUFFER_MAX_COUNT is 3 for this test file
        expect(Array.map(bufferedTasks, (one) => one.sentAt)).toEqual([
          3000, 4000, 5000,
        ])
      }).pipe(Effect.provide(OfflineNotificationBuffer.Live))
    )
  })

  it('Clears the buffer without returning tasks', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const buffer = yield* _(OfflineNotificationBuffer)
        const secret = yield* _(createSecret(true))

        yield* _(buffer.bufferTaskIfEnabled(makeTask(secret, 1000)))
        yield* _(buffer.clearBufferedTasks(secret))

        const bufferedTasks = yield* _(buffer.getAndClearBufferedTasks(secret))
        expect(bufferedTasks).toHaveLength(0)
      }).pipe(Effect.provide(OfflineNotificationBuffer.Live))
    )
  })

  it('Removes a task once its processing is confirmed by trackingId', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const buffer = yield* _(OfflineNotificationBuffer)
        const secret = yield* _(createSecret(true))

        const processedTask = makeTask(secret, 1000)
        const unprocessedTask = makeTask(secret, 2000)
        yield* _(buffer.bufferTaskIfEnabled(processedTask))
        yield* _(buffer.bufferTaskIfEnabled(unprocessedTask))

        yield* _(
          buffer.removeBufferedTaskByTrackingId(processedTask.trackingId)
        )
        // Unknown trackingId is a no-op
        yield* _(
          buffer.removeBufferedTaskByTrackingId(createNotificationTrackingId())
        )

        const bufferedTasks = yield* _(buffer.getAndClearBufferedTasks(secret))
        expect(Array.map(bufferedTasks, (one) => one.trackingId)).toEqual([
          unprocessedTask.trackingId,
        ])
      }).pipe(Effect.provide(OfflineNotificationBuffer.Live))
    )
  })

  it('Skips buffered tasks whose type no longer exists', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const buffer = yield* _(OfflineNotificationBuffer)
        const redis = yield* _(RedisService)
        const secret = yield* _(createSecret(true))

        const task = makeTask(secret, 2000)
        yield* _(buffer.bufferTaskIfEnabled(task))
        yield* _(
          redis.addIntoSortedSet(Schema.Struct({_tag: Schema.String}))(
            `notification-service:offline-buffer:${secret}`,
            {_tag: 'RemovedNoticeSendTask'},
            1000
          )
        )

        const bufferedTasks = yield* _(buffer.getAndClearBufferedTasks(secret))
        expect(Array.map(bufferedTasks, (one) => one.trackingId)).toEqual([
          task.trackingId,
        ])
      }).pipe(Effect.provide(OfflineNotificationBuffer.Live))
    )
  })

  it('Ignores tasks for unknown secrets', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const buffer = yield* _(OfflineNotificationBuffer)
        const unknownSecret = Schema.decodeSync(VexlNotificationTokenSecret)(
          'vexl_nt_secret_00000000-0000-0000-0000-000000000000'
        )

        yield* _(buffer.bufferTaskIfEnabled(makeTask(unknownSecret, 1000)))
        const bufferedTasks = yield* _(
          buffer.getAndClearBufferedTasks(unknownSecret)
        )
        expect(bufferedTasks).toHaveLength(0)
      }).pipe(Effect.provide(OfflineNotificationBuffer.Live))
    )
  })
})
