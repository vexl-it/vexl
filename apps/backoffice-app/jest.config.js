const nextJest = require('next/jest')
const path = require('node:path')

const createJestConfig = nextJest({dir: './'})

/** @type {import('jest').Config} */
const config = {
  testEnvironment: 'node',
  testMatch: ['**/*.test.ts'],
  setupFiles: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
    // marked's package entry is ESM only, which Jest cannot load.
    '^marked$': path.join(
      path.dirname(require.resolve('marked/package.json')),
      'lib/marked.umd.js'
    ),
  },
  testTimeout: 60_000,
}

module.exports = createJestConfig(config)
