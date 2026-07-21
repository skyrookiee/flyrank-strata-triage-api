const path = require('node:path');

const workspaceRoot = __dirname;

                                                                         
                                                                     
const collectCoverageFrom = ['src/**/*.ts', '!src/**/*.module.ts', '!src/main.ts', '!src/worker.ts'];

const coveragePathIgnorePatterns = ['/node_modules/', '[\\\\/]test[\\\\/]'];

const coverageThreshold = {
  unit: { global: { lines: 90, statements: 90, functions: 90, branches: 85 } },
  integration: { global: { lines: 80, statements: 80, functions: 80, branches: 60 } },
  e2e: { global: { lines: 70, statements: 70, functions: 70, branches: 60 } },
};

function project(name, thresholds) {
  return {
    displayName: name,
    rootDir: workspaceRoot,
    roots: [`<rootDir>/test/${name}`, '<rootDir>/test/support'],
    testMatch: [`<rootDir>/test/${name}/**/*.spec.ts`],
    setupFilesAfterEnv: [`<rootDir>/test/${name}/setup.ts`],
    setupFiles: [`<rootDir>/test/support/network-guard.ts`],
    globalSetup: name === 'unit' ? undefined : '<rootDir>/test/support/global-setup.ts',
    transform: {
      '^.+\\.ts$': ['ts-jest', { tsconfig: path.join(workspaceRoot, 'tsconfig.json') }],
    },
    moduleFileExtensions: ['ts', 'js', 'json'],
    collectCoverageFrom,
    coveragePathIgnorePatterns,
    coverageDirectory: `<rootDir>/coverage/${name}`,
    coverageThreshold: thresholds,
  };
}

module.exports = {
  projects: [
    project('unit', coverageThreshold.unit),
    project('integration', coverageThreshold.integration),
    project('e2e', coverageThreshold.e2e),
  ],
};
