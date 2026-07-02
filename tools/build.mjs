#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const workspaceRoot = fileURLToPath(new URL('..', import.meta.url));

function run(script, ...arguments_) {
  execFileSync(process.execPath, [script, ...arguments_], { cwd: workspaceRoot, stdio: 'inherit' });
}

run(join(workspaceRoot, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', 'tsconfig.build.json');
run(join(workspaceRoot, 'tools', 'check-import-graph.mjs'), join(workspaceRoot, 'src'));
