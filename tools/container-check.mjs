#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const workspaceRoot = fileURLToPath(new URL('..', import.meta.url));

const IMAGE = 'strata:local';
const CONTAINER = 'strata-check';
const VOLUME = 'strata-check-data';
const CONTAINER_PORT = 3000;
const PASSWORD = 'container-check-password';
const SECRET = 'container-check-signing-secret-0123456789abcdef';

const failures = [];

function docker(...arguments_) {
  return execFileSync('docker', arguments_, { cwd: workspaceRoot, encoding: 'utf8' });
}

function dockerAllowingFailure(...arguments_) {
  try {
    return docker(...arguments_);
  } catch {
    return '';
  }
}

function check(name, condition, detail) {
  if (condition) {
    console.log(`  ok    ${name}`);
  } else {
    console.log(`  FAIL  ${name}${detail === undefined ? '' : ` — ${detail}`}`);
    failures.push(name);
  }
}

function freePort() {
  return new Promise((resolve) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitForHealth(timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const status = docker('inspect', '--format', '{{.State.Health.Status}}', CONTAINER).trim();

    if (status === 'healthy') {
      return true;
    }
    if (status === 'unhealthy') {
      console.log(docker('logs', '--tail', '40', CONTAINER));
      return false;
    }
    await delay(2_000);
  }

  return false;
}

async function waitForExit(timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const state = docker('inspect', '--format', '{{.State.Status}}', CONTAINER).trim();

    if (state === 'exited') {
      return true;
    }
    await delay(1_000);
  }

  return false;
}

   
                                                                          
  
                                                                        
                                                                          
                                      
   
function writeEnvironmentFile() {
  const path = join(workspaceRoot, 'tmp', 'container-check.env');

  mkdirSync(dirname(path), { recursive: true });

  writeFileSync(
    path,
    [
      'NODE_ENV=development',
      'LOG_LEVEL=info',
      `APP_PORT=${CONTAINER_PORT}`,
      `DATABASE_PASSWORD=${PASSWORD}`,
      `JWT_SECRET=${SECRET}`,
      'AI_ENABLED=false',
    ].join('\n') + '\n',
    'utf8',
  );

  return path;
}

function startContainer(hostPort) {
  docker(
    'run',
    '--detach',
    '--name',
    CONTAINER,
    '--publish',
    `127.0.0.1:${hostPort}:${CONTAINER_PORT}`,
    '--volume',
    `${VOLUME}:/var/lib/postgresql/data`,
    '--env-file',
    writeEnvironmentFile(),
    IMAGE,
  );
}

function query(statements) {
  return docker(
    'exec',
    CONTAINER,
    'psql',
    '--username',
    'strata',
    '--dbname',
    'strata',
    '--tuples-only',
    '--no-align',
    '--command',
    statements,
  ).trim();
}

   
                                                              
  
                                                                          
                                                                          
                                                                          
                                
   
async function theWorkerRuns() {
  const owner = query("SELECT id FROM users WHERE email = 'demo@example.com'");

  if (owner === '') {
    return false;
  }

  query(
    `INSERT INTO background_jobs (owner_id, name, payload, state, max_attempts, created_at, available_at)
     VALUES ('${owner}', 'report', '{"kind":"usage","force":true}', 'pending', 3, now(), now() - interval '1 second')`,
  );

  for (let attempt = 0; attempt < 60; attempt += 1) {
    const state = query(
      `SELECT state FROM background_jobs WHERE owner_id = '${owner}' ORDER BY created_at DESC LIMIT 1`,
    );

    if (state === 'done' || state === 'failed') {
      return true;
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  return false;
}

async function main() {
  const hostPort = await freePort();

  console.log('checking the rendered deployment definition');
  const rendered = JSON.parse(
    docker(
      'compose',
      '--file',
      join(workspaceRoot, 'docker-compose.yml'),
      '--project-directory',
      workspaceRoot,
      'config',
      '--format',
      'json',
    ),
  );
  check('the deployment definition declares exactly one service', Object.keys(rendered.services ?? {}).length === 1);
  check('the deployment definition declares exactly one volume', Object.keys(rendered.volumes ?? {}).length === 1);

  console.log('building the image');
  docker('build', '--target', 'runtime', '--tag', IMAGE, '.');

  console.log('checking that the runtime layer carries no development dependency');
  const imageContents = docker(
    'run',
    '--rm',
    '--entrypoint',
    'sh',
    IMAGE,
    '-c',
    [
      'echo "typescript-package: $(ls node_modules | grep -c "^typescript$")"',
      'echo "compiler-binary: $(command -v tsc || echo none)"',
      'echo "migration-files: $(ls dist/capabilities/service-runtime/persistence/migrations | tr "\\n" " ")"',
      'echo "prompt-files: $(ls -A prompts | tr "\\n" " ")"',
      'echo "decision-files: $(ls -A prompts/decision 2>/dev/null | tr "\\n" " ")"',
    ].join('; '),
  );
  check('the runtime layer carries no TypeScript package', imageContents.includes('typescript-package: 0'));
  check('the runtime layer carries no compiler', imageContents.includes('compiler-binary: none'));
  check('the migration files are in the image', imageContents.includes('0001_initial_schema.sql'));
  check(
    'the classification prompt asset is in the image',
    imageContents.includes('prompt-files:') && imageContents.includes('strata-classify-task.v1.txt'),
  );
  check(
    'the decision prompt asset is in the image',
    imageContents.includes('decision-files:') && imageContents.includes('strata-decide-node.v1.txt'),
  );

  console.log('starting the container against a fresh volume');
  dockerAllowingFailure('rm', '--force', CONTAINER);
  dockerAllowingFailure('volume', 'rm', '--force', VOLUME);
  docker('volume', 'create', VOLUME);
  startContainer(hostPort);

  const healthy = await waitForHealth();
  check('the health check reaches the healthy state', healthy);

  const logs = docker('logs', CONTAINER);
  check(
    'the stages run in order',
    logs.indexOf('stage 1/7') < logs.indexOf('stage 2/7') &&
      logs.indexOf('stage 2/7') < logs.indexOf('stage 3/7') &&
      logs.indexOf('stage 3/7') < logs.indexOf('stage 4/7') &&
      logs.indexOf('stage 4/7') < logs.indexOf('stage 5/7') &&
      logs.indexOf('stage 5/7') < logs.indexOf('stage 6/7') &&
      logs.indexOf('stage 6/7') < logs.indexOf('stage 7/7'),
  );
  check('the migration is applied before the API starts', logs.indexOf('stage 5/7') < logs.indexOf('stage 7/7'));
  check('the demonstration set is seeded before the API starts', logs.indexOf('stage 6/7') < logs.indexOf('stage 7/7'));

  const readiness = await fetch(`http://127.0.0.1:${hostPort}/api/v1/health/ready`);
  const readinessBody = await readiness.json();
  check('the readiness endpoint answers 200', readiness.status === 200, String(readiness.status));
  check('the readiness endpoint reports the database up', readinessBody.database === 'up');

  const tables = query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename");
  check(
    'the schema is present',
    ['ai_classifications', 'tasks', 'users'].every((name) => tables.includes(name)),
    tables,
  );

  const publishedPorts = docker('port', CONTAINER);
  check(
    'only the API port is published',
    publishedPorts.includes(String(hostPort)) && !publishedPorts.includes('5432'),
    publishedPorts,
  );

  const processes = docker('exec', CONTAINER, 'ps', '-eo', 'pid,ppid,args');
  const apiProcess = processes.split('\n').find((line) => line.includes('dist/main.js'));
  const databaseProcess = processes.split('\n').find((line) => line.includes('postgres'));
  const entrypointProcess = processes.split('\n').find((line) => line.trim().startsWith('1 '));
  check(
    'the entrypoint is the first process',
    entrypointProcess !== undefined && entrypointProcess.includes('entrypoint'),
  );
  check(
    'the API runs as a child of the entrypoint',
    apiProcess !== undefined && apiProcess.trim().split(/\s+/)[1] !== '1',
  );
  check('the database runs inside the same container', databaseProcess !== undefined);

  console.log('checking that the worker of the container does the work');
  const workerRuns = await theWorkerRuns();
  check('the worker inside the container takes the work that is waiting', workerRuns, workerRuns);
  check(
    'the worker is the API process itself, not a second service',
    apiProcess !== undefined && !processes.includes('dist/worker.js'),
  );

  console.log('reading the demonstration set the container seeded');
  const demonstration = query(
    "SELECT (SELECT count(*) FROM users WHERE email = 'demo@example.com') || '|' || (SELECT count(*) FROM tasks) || '|' || (SELECT password_hash FROM users WHERE email = 'demo@example.com')",
  );
  const [demonstrationAccounts, demonstrationTasks] = demonstration.split('|');
  check('the demonstration account is there after the first start', demonstrationAccounts === '1', demonstration);
  check('the demonstration tasks are there after the first start', demonstrationTasks === '8', demonstration);

  console.log('writing a row directly into the database');
  query("INSERT INTO users (email, password_hash) VALUES ('container-check@example.com', 'hash')");

  console.log('stopping the container');
  docker('stop', '--time', '30', CONTAINER);
  check('the container exits cleanly', await waitForExit());
  const stopLogs = docker('logs', CONTAINER);
  check('the shutdown path runs', stopLogs.includes('termination signal received'));
  check(
    'the database is stopped after the API',
    stopLogs.indexOf('the API process has stopped') < stopLogs.indexOf('stopping PostgreSQL'),
  );

  console.log('starting the container again against the same volume');
  docker('start', CONTAINER);
  check('the health check reaches the healthy state again', await waitForHealth());

  const restartLogs = docker('logs', CONTAINER);
  check('the existing cluster is reused', restartLogs.includes('an existing cluster was found'));
  check('no migration is applied a second time', restartLogs.includes('no migration is pending'));
  check(
    'the demonstration set is left alone on the restart',
    restartLogs.includes('the demonstration set is already there'),
  );

  const rows = query("SELECT count(*) FROM users WHERE email = 'container-check@example.com'");
  check('the row survives the restart', rows === '1', rows);

  const afterRestart = query(
    "SELECT (SELECT count(*) FROM users WHERE email = 'demo@example.com') || '|' || (SELECT count(*) FROM tasks) || '|' || (SELECT password_hash FROM users WHERE email = 'demo@example.com')",
  );
  check('the demonstration set is not seeded a second time', afterRestart === demonstration, afterRestart);

  console.log('stopping the container for the last time');
  docker('stop', '--time', '30', CONTAINER);
  await waitForExit();

  docker('rm', '--force', CONTAINER);
  docker('volume', 'rm', '--force', VOLUME);

  if (failures.length > 0) {
    console.error(`\n${failures.length} check(s) failed: ${failures.join(', ')}`);
    process.exit(1);
  }

  console.log('\nevery container check passed');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
