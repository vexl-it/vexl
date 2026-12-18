const {runInNewContext} = require('node:vm')

jest.mock('expo/metro-config', () => ({
  getDefaultConfig: (_, options) => ({...options, resolver: {}}),
}))

it('installs the bundle ID before React Native defines global', () => {
  const {unstable_beforeAssetSerializationPlugins} = require('./metro.config')
  const [inject] = unstable_beforeAssetSerializationPlugins
  const debugId = '504de705-1082-4c62-9b87-70f877c340d4'
  const [script] = inject({premodules: [], debugId})
  const context = {}
  runInNewContext(script.getSource().toString(), context)
  expect(context.vexlBundleDebugId).toBe(`vexl-symbols-${debugId}`)
})
