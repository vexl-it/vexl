import {type Config} from '@jest/types'

const config: Config.InitialOptions = {
  verbose: true,
  preset: 'jest-expo',
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|native-base|react-native-svg|msgpackr|hpke|@panva/hpke-noble|@noble)',
  ],
  setupFilesAfterEnv: ['./jest.setup.ts'],
  testTimeout: 60_000,
  moduleDirectories: ['node_modules', 'utils', 'src'],
}

export default config
