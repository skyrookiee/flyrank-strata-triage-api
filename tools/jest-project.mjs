#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const workspaceRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = require(join(workspaceRoot, 'jest.config.js'));

const name = process.argv[2];
const project = (config.projects ?? []).find((candidate) => candidate.displayName === name);

if (project === undefined) {
  console.error(`unknown test project: ${name ?? '(none given)'}`);
  process.exit(1);
}

const arguments_ = [
  join(workspaceRoot, 'node_modules', 'jest', 'bin', 'jest.js'),
  '--selectProjects',
  name,
  '--coverage',
  '--coverageThreshold',
  JSON.stringify(project.coverageThreshold),
  '--coverageDirectory',
  join('coverage', name),
  '--passWithNoTests',
  ...process.argv.slice(3),
];

if (name !== 'unit') {
  arguments_.push('--runInBand');
}

const result = spawnSync(process.execPath, arguments_, { cwd: workspaceRoot, stdio: 'inherit' });

process.exit(result.status ?? 1);
