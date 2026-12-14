import {Effect} from 'effect'
import {NodeTestingApp} from '../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../utils/runPromiseInMockedEnvironment'

describe('device config', () => {
  it('keeps trusted friends off when not configured', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const resp = yield* app.DeviceConfig.getDeviceConfig({})

        expect(resp).toEqual({trustedFriends: false})
      })
    )
  })
})
