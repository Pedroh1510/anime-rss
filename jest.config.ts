import type { Config } from 'jest'

// parse5 8 (via cheerio) e o entities que ele usa são só ESM. O jest roda em
// CommonJS, então esses pacotes precisam ser transpilados nos testes.
const esmOnlyTransform: Config['transform'] = {
  '/node_modules/(parse5|entities)/.+\\.js$': ['ts-jest', { tsconfig: { allowJs: true, module: 'commonjs' } }],
}
const esmOnlyIgnorePatterns = ['/node_modules/(?!(parse5|entities)/)']

const config: Config = {
  projects: [
    {
      displayName: 'unit',
      preset: 'ts-jest',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/src/**/*.spec.ts'],
      transform: { '^.+\\.ts$': 'ts-jest', ...esmOnlyTransform },
      transformIgnorePatterns: esmOnlyIgnorePatterns,
      moduleFileExtensions: ['ts', 'js', 'json'],
      moduleNameMapper: {
        '^parse-torrent$': '<rootDir>/src/__mocks__/parse-torrent.js',
        '^@ctrl/qbittorrent$': '<rootDir>/src/__mocks__/@ctrl/qbittorrent.js',
      },
    },
    {
      displayName: 'integration',
      preset: 'ts-jest',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/tests/**/*.spec.ts'],
      testTimeout: 60000,
      transform: {
        '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.test.json' }],
        ...esmOnlyTransform,
      },
      transformIgnorePatterns: esmOnlyIgnorePatterns,
      moduleFileExtensions: ['ts', 'js', 'json'],
    },
  ],
  collectCoverageFrom: [
    'src/domain/**/*.service.ts',
    'src/domain/**/*.repository.ts',
    'src/utils/**/*.ts',
    '!src/**/*.spec.ts',
    '!src/**/index.ts',
    '!src/domain/extractor/erai.service.ts',
    '!src/domain/extractor/moe.service.ts',
    '!src/domain/extractor/n8n.service.ts',
    '!src/domain/extractor/nyaa.service.ts',
    '!src/domain/extractor/extractor.service.ts',
    '!src/domain/shared/download-img.service.ts',
  ],
  coverageThreshold: {
    global: { lines: 76, functions: 25, branches: 35, statements: 40 },
  },
}

export default config
