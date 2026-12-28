import {registerNode} from '../../instrumentation.node'
import {runBackofficeMigrations} from '../server/migrations'

jest.mock('../server/migrations', () => ({
  runBackofficeMigrations: jest.fn(),
}))

afterEach(() => {
  jest.restoreAllMocks()
  jest.clearAllMocks()
})

it.each([
  ['public', 0],
  ['admin', 1],
  [undefined, 1],
])(
  'starts with BACKOFFICE_MODE=%s and runs migrations %i times',
  async (mode, count) => {
    jest.replaceProperty(process, 'env', {...process.env})
    if (mode === undefined) delete process.env.BACKOFFICE_MODE
    else process.env.BACKOFFICE_MODE = mode

    await registerNode()

    expect(runBackofficeMigrations).toHaveBeenCalledTimes(count)
  }
)
