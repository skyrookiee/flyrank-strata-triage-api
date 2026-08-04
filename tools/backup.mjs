#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

   
                    
  
                                                                           
                                                                          
                                                                            
                                                                        
                                                                             
   
const { values } = parseArgs({
  options: {
    container: { type: 'string', default: 'strata' },
    database: { type: 'string', default: 'strata' },
    user: { type: 'string', default: 'strata' },
    reports: { type: 'string', default: '/var/lib/postgresql/data/strata-reports' },
    out: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
});

if (values.help === true) {
  console.log(`Usage: node tools/backup.mjs [options]

Options:
  --container <name>   Container running the deployment (default strata)
  --database <name>    Database to dump (default strata)
  --user <name>        Database user (default strata)
  --reports <path>     Report directory inside the container
  --out <directory>    Host directory for the two files (default backups/<time>)
`);
  process.exit(0);
}

function docker(arguments_, input) {
  return execFileSync('docker', arguments_, {
    ...(input === undefined ? {} : { input }),
    maxBuffer: 512 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

function reportParent(path) {
  const slash = path.lastIndexOf('/');

  if (slash <= 0 || slash === path.length - 1) {
    throw new Error(`the report path "${path}" is not an absolute directory inside the container`);
  }

  return { parent: path.slice(0, slash), name: path.slice(slash + 1) };
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outDirectory = resolve(values.out ?? join('backups', stamp));
const { parent, name } = reportParent(values.reports);
mkdirSync(outDirectory, { recursive: true });

const dump = docker(['exec', values.container, 'pg_dump', '-U', values.user, '-d', values.database, '-Fc']);
const dumpPath = join(outDirectory, 'strata.dump');
writeFileSync(dumpPath, dump);

const reports = docker(['exec', values.container, 'tar', '-czf', '-', '-C', parent, name]);
const reportsPath = join(outDirectory, 'strata-reports.tar.gz');
writeFileSync(reportsPath, reports);

const manifest = {
  createdAt: new Date().toISOString(),
  container: values.container,
  database: values.database,
  reports: values.reports,
  dumpBytes: dump.byteLength,
  reportsBytes: reports.byteLength,
};
writeFileSync(join(outDirectory, 'backup.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

console.log(`backup: ${dumpPath} (${dump.byteLength} bytes)`);
console.log(`backup: ${reportsPath} (${reports.byteLength} bytes)`);
console.log(`backup: ${join(outDirectory, 'backup.json')}`);
