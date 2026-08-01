#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const workspaceRoot = fileURLToPath(new URL('..', import.meta.url));

function run(script, ...arguments_) {
  execFileSync(process.execPath, [script, ...arguments_], { cwd: workspaceRoot, stdio: 'inherit' });
}

function listFiles(directory) {
  const found = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      found.push(...listFiles(full));
    } else if (entry.isFile()) {
      found.push(full);
    }
  }
  return found;
}

   
                                                 
  
                                                                             
                                                                         
   
function cleanOutput() {
  rmSync(join(workspaceRoot, 'dist'), { recursive: true, force: true });
}

function copyMigrations() {
  const source = join(workspaceRoot, 'src');
  const target = join(workspaceRoot, 'dist');

  for (const file of listFiles(source)) {
    if (!file.endsWith('.sql')) {
      continue;
    }
    const destination = join(target, relative(source, file));
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(file, destination);
  }
}

   
                                                                        
  
                                                                             
                                                                             
                          
   
function buildWeb() {
  const config = join(workspaceRoot, 'web', 'vite.config.ts');

  if (!existsSync(config)) {
    return;
  }

  run(join(workspaceRoot, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--config', config);
}

cleanOutput();
run(join(workspaceRoot, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', 'tsconfig.build.json');
copyMigrations();
run(join(workspaceRoot, 'tools', 'check-import-graph.mjs'), join(workspaceRoot, 'src'));
buildWeb();
