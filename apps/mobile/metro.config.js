// Learn more https://docs.expo.dev/guides/monorepos
const {getDefaultConfig} = require('expo/metro-config')
const path = require('path')

// Find the project and workspace directories
const projectRoot = __dirname
// This can be replaced with a workspace-root resolver if Metro needs it.
// const workspaceRoot = path.resolve(projectRoot, '../..')

const config = getDefaultConfig(projectRoot, {
  // Expo computes this once per bundle, before serializing its source map.
  unstable_beforeAssetSerializationPlugins: [
    ({premodules, debugId}) => {
      if (!debugId) return premodules
      // This runs before React Native defines the global alias.
      const code = `globalThis.vexlBundleDebugId = "vexl-symbols-${debugId}";`
      return [
        ...premodules,
        {
          path: 'vexlBundleDebugId',
          getSource: () => Buffer.from(code),
          dependencies: new Map(),
          output: [
            {type: 'js/script/virtual', data: {code, lineCount: 1, map: []}},
          ],
        },
      ]
    },
  ],
})

config.resolver.unstable_enablePackageExports = false

// 1. Watch all files within the monorepo
// config.watchFolders = [workspaceRoot]
// 2. Let Metro know where to resolve packages and in what order
// config.resolver.nodeModulesPaths = [
//   path.resolve(projectRoot, 'node_modules'),
//   path.resolve(workspaceRoot, 'node_modules'),
// ]
// 3. Force Metro to resolve (sub)dependencies only from the `nodeModulesPaths`
// config.resolver.disableHierarchicalLookup = true

config.resolver.resolveRequest = (context, moduleName, platform) => {
  // Alias libsodium-wrappers to react-native-libsodium for shared packages
  if (moduleName === 'libsodium-wrappers') {
    return context.resolveRequest(context, 'react-native-libsodium', platform)
  }

  if (moduleName === 'crypto' || moduleName === 'node:crypto') {
    // return require.resolve(path.resolve(projectRoot, 'merged-crypto'))

    return {
      filePath: path.resolve(projectRoot, 'merged-crypto.js'),
      type: 'sourceFile',
    }
    // return require.resolve(path.resolve(projectRoot, 'merged-crypto'))
  }

  if (moduleName === 'stream') {
    return context.resolveRequest(context, 'stream-browserify', platform)
  }

  if (moduleName === 'bunshi/react') {
    return context.resolveRequest(context, 'bunshi/dist/react', platform)
  }

  // React Native's own packages resolve only through their `exports`.
  // Exports stay off for the rest, otherwise libraries like effect get bundled
  // twice (ESM and CJS).
  if (/^@?react-native\//.test(moduleName)) {
    return context.resolveRequest(
      {...context, unstable_enablePackageExports: true},
      moduleName,
      platform
    )
  }

  // if (moduleName === 'buffer' || moduleName === 'node:buffer') {
  //   return context.resolveRequest(
  //     context,
  //     '@craftzdog/react-native-buffer',
  //     platform
  //   )
  // }

  // if (moduleName === 'brorand') {
  //   return context.resolveRequest(
  //     context,
  //     '@vexl-next/fix-brorand-for-expo',
  //     platform
  //   )
  // }
  return context.resolveRequest(context, moduleName, platform)
}

module.exports = config
