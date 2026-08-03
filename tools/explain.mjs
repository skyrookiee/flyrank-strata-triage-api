#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

   
                                                   
  
                                                                             
                                                                            
                                                                            
                                                                       
   
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const script = join(root, 'tools', 'sql', 'explain.sql');

const { values } = parseArgs({
  options: {
    container: { type: 'string', default: 'strata' },
    database: { type: 'string', default: 'strata' },
    user: { type: 'string', default: 'strata' },
    out: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
});

if (values.help === true) {
  console.log(`Usage: node tools/explain.mjs [options]

Options:
  --container <name>   Container running the deployment (default strata)
  --database <name>    Database inside it (default strata)
  --user <name>        Database user (default strata)
  --out <path>         Also write the output to this file
`);
  process.exit(0);
}

const sql = readFileSync(script, 'utf8');

try {
  const output = execFileSync(
    'docker',
    [
      'exec',
      '-i',
      values.container,
      'psql',
      '-X',
      '-q',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      values.user,
      '-d',
      values.database,
      '-f',
      '-',
    ],
    { input: sql, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );

  process.stdout.write(output);

  if (values.out !== undefined) {
    writeFileSync(values.out, output, 'utf8');
    console.error(`explain: wrote ${values.out}`);
  }
} catch (error) {
  const stderr = error !== null && typeof error === 'object' && 'stderr' in error ? String(error.stderr) : '';

  console.error(`explain: ${stderr.trim() || (error instanceof Error ? error.message : String(error))}`);
  process.exitCode = 1;
}
