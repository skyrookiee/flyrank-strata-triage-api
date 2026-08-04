#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

   
                     
  
                                                                           
                                                                              
                                                                            
                                                                           
                        
  
                                                                          
                                              
   
const { values } = parseArgs({
  options: {
    container: { type: 'string', default: 'strata' },
    database: { type: 'string', default: 'strata_restore_check' },
    'source-database': { type: 'string', default: 'strata' },
    user: { type: 'string', default: 'strata' },
    superuser: { type: 'string', default: 'postgres' },
    dump: { type: 'string' },
    reports: { type: 'string' },
    'reports-dir': { type: 'string', default: '/tmp/strata-reports-restored' },
    replace: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});

if (values.help === true || values.dump === undefined) {
  console.log(`Usage: node tools/restore.mjs --dump <file> [options]

Options:
  --dump <file>          The pg_dump file made by tools/backup.mjs (required)
  --reports <file>       The report tar made by tools/backup.mjs
  --reports-dir <path>   Container directory to extract reports into
  --database <name>      Disposable target database (default strata_restore_check)
  --source-database <n>  The live database the restore must not overwrite
  --replace              Drop and recreate an existing target database
  --container <name>     Container running the deployment (default strata)
  --user <name>          Database user (default strata)
  --superuser <name>     User that may create a database (default postgres)
`);
  process.exit(values.help === true ? 0 : 1);
}

const target = values.database;
const source = values['source-database'];

if (target === source) {
  throw new Error('the restore refuses to overwrite the source database');
}

if (!/(restore|check|test)/i.test(target)) {
  throw new Error('the target database must name a restore, check or test database');
}

if (!/^\/[A-Za-z0-9._/-]+$/.test(values['reports-dir'])) {
  throw new Error(`"${values['reports-dir']}" is not a simple absolute container directory`);
}

function docker(arguments_, input) {
  return execFileSync('docker', arguments_, {
    ...(input === undefined ? {} : { input }),
    maxBuffer: 512 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

function psql(database, sql) {
  return docker(['exec', values.container, 'psql', '-U', values.user, '-d', database, '-tAc', sql])
    .toString('utf8')
    .trim();
}

const exists = psql('postgres', `SELECT 1 FROM pg_database WHERE datname = '${target}'`) === '1';

if (exists && values.replace !== true) {
  throw new Error(`the database "${target}" exists; pass --replace to recreate it`);
}

docker(['exec', '-u', values.superuser, values.container, 'dropdb', '--if-exists', target]);
docker(['exec', '-u', values.superuser, values.container, 'createdb', target]);

const dump = readFileSync(values.dump);
docker(['exec', '-i', '-u', values.superuser, values.container, 'pg_restore', '-d', target], dump);

let reportFiles = null;

if (values.reports !== undefined) {
  const reports = readFileSync(values.reports);
  docker(
    [
      'exec',
      '-i',
      values.container,
      'sh',
      '-c',
      `rm -rf '${values['reports-dir']}' && mkdir -p '${values['reports-dir']}' && tar -xzf - -C '${values['reports-dir']}'`,
    ],
    reports,
  );
  reportFiles = Number(
    docker(['exec', values.container, 'sh', '-c', `find '${values['reports-dir']}' -type f | wc -l`])
      .toString('utf8')
      .trim(),
  );
}

const tasks = Number(psql(target, 'SELECT count(*) FROM tasks'));
const reports = Number(psql(target, 'SELECT count(*) FROM reports'));

console.log(`restore: database ${target} -> tasks=${tasks} reports=${reports}`);
console.log(`restore: reports extracted to ${values['reports-dir']} -> files=${reportFiles ?? 'not restored'}`);
