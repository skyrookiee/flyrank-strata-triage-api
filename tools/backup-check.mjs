#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

   
                                       
  
                                                                      
                                                                          
                                                                           
                                                                         
                                         
   
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({
  options: {
    container: { type: 'string', default: 'strata' },
    database: { type: 'string', default: 'strata' },
    user: { type: 'string', default: 'strata' },
    help: { type: 'boolean', default: false },
  },
});

if (values.help === true) {
  console.log(`Usage: node tools/backup-check.mjs [options]

Options:
  --container <name>   Container running the deployment (default strata)
  --database <name>    The live database to read (default strata)
  --user <name>        Database user (default strata)
`);
  process.exit(0);
}

const target = 'strata_restore_check';
const reportsDir = '/tmp/strata-reports-check';
const reportsPath = '/var/lib/postgresql/data/strata-reports';
const hostDir = resolve('tmp', 'backup-check');
const marker = `P4-07 restore marker ${Date.now()}`;
const failures = [];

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

function fileCount(path) {
  return Number(
    docker(['exec', values.container, 'sh', '-c', `find '${path}' -type f 2>/dev/null | wc -l`])
      .toString('utf8')
      .trim(),
  );
}

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ok    ${name}`);
  } else {
    console.log(`  FAIL  ${name}${detail === '' ? '' : ` - ${detail}`}`);
    failures.push(name);
  }
}

try {
  const owner = psql(values.database, 'SELECT id FROM users ORDER BY created_at LIMIT 1');

  if (owner.length === 0) {
    throw new Error('the live database has no account to own the marker task');
  }

  psql(values.database, `INSERT INTO tasks (owner_id, title) VALUES ('${owner}', '${marker}')`);

  const liveTasks = Number(psql(values.database, 'SELECT count(*) FROM tasks'));
  const liveReports = Number(psql(values.database, 'SELECT count(*) FROM reports'));
  const liveFiles = fileCount(reportsPath);

  execFileSync(
    process.execPath,
    [
      join(root, 'tools', 'backup.mjs'),
      '--container',
      values.container,
      '--database',
      values.database,
      '--user',
      values.user,
      '--out',
      hostDir,
    ],
    { stdio: 'inherit' },
  );

  execFileSync(
    process.execPath,
    [
      join(root, 'tools', 'restore.mjs'),
      '--container',
      values.container,
      '--database',
      target,
      '--source-database',
      values.database,
      '--user',
      values.user,
      '--dump',
      join(hostDir, 'strata.dump'),
      '--reports',
      join(hostDir, 'strata-reports.tar.gz'),
      '--reports-dir',
      reportsDir,
      '--replace',
    ],
    { stdio: 'inherit' },
  );

  const restoredTasks = Number(psql(target, 'SELECT count(*) FROM tasks'));
  const restoredReports = Number(psql(target, 'SELECT count(*) FROM reports'));
  const restoredMarker = Number(psql(target, `SELECT count(*) FROM tasks WHERE title = '${marker}'`));
  const restoredFiles = fileCount(`${reportsDir}/strata-reports`);

  check('the task count is the same', restoredTasks === liveTasks, `${liveTasks} -> ${restoredTasks}`);
  check('the report count is the same', restoredReports === liveReports, `${liveReports} -> ${restoredReports}`);
  check('the marker row is in the restore', restoredMarker === 1);
  check('the report files are the same number', restoredFiles === liveFiles, `${liveFiles} -> ${restoredFiles}`);
} catch (error) {
  console.error(`backup-check: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  try {
    docker(['exec', '-u', 'postgres', values.container, 'dropdb', '--if-exists', target]);
    docker(['exec', values.container, 'sh', '-c', `rm -rf '${reportsDir}'`]);
    psql(values.database, `DELETE FROM tasks WHERE title = '${marker}'`);
  } catch (error) {
    console.error(`backup-check: cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }

  rmSync(hostDir, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`backup-check: ${failures.length} check(s) failed`);
  process.exitCode = 1;
} else if (process.exitCode !== 1) {
  console.log('backup-check: every check passed');
}
