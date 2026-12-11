const { pathsToModuleNameMapper } = require('ts-jest');
const { compilerOptions } = require('./tsconfig');

// Deliberately set to not UTC.
process.env.TZ = 'Europe/Kiev';

const esmPatterns = [
  '.*\\.mjs$',
  'is-cidr',
  'ip-regex',
  'cidr-regex',
  'lodash-es',
  'marked',
  'internmap',
  'd3',
  'delaunator',
  'cheerio',
  'robust-predicates',
  '@angular',
  '@ngneat',
  '@ngrx',
  '@ngx-translate',
  'ng-mocks',
  'ngx-translate-messageformat-compiler',
  'uuid'
];

module.exports = {
  preset: 'jest-preset-angular',
  setupFilesAfterEnv: ['<rootDir>/src/setup-jest.ts'],
  collectCoverage: false,
  collectCoverageFrom: ["./src/**/*.ts"],
  coverageReporters: ['html', 'json'],
  coverageDirectory: 'coverage/webui',
  moduleDirectories: ['node_modules', 'src'],
  cacheDirectory: "<rootDir>/.jest/cache",
  extensionsToTreatAsEsm: ['.ts'],
  moduleNameMapper: {
    ...pathsToModuleNameMapper(compilerOptions.paths || {}, { prefix: '<rootDir>/' }),
  },
  testPathIgnorePatterns: [
    '<rootDir>/dist/',
    // Playwright's suite. Its specs are named `*.e2e.ts` precisely so the two
    // runners cannot collide, but this config sets no `testMatch`, so
    // jest-preset-angular's default sweeps the whole repository — worth being
    // explicit rather than relying on the suffix alone.
    '<rootDir>/e2e/',
  ],
  transformIgnorePatterns: [
    `node_modules/(?!.*(${esmPatterns.join('|')}))`
  ],
  reporters: [
    "default",
    [
      "jest-junit",
      {
        classNameTemplate: "{filepath}",
        outputDirectory: "<rootDir>/coverage/webui"
      },
    ]
  ],
  clearMocks: true,
  // A worker keeps what each spec file leaks (TestBed, coverage counters) until it exits, and on CI one
  // ran out of heap mid-suite ("Jest worker ran out of memory and crashed"). Past this size it is
  // restarted between files instead.
  workerIdleMemoryLimit: '2GB',
};
