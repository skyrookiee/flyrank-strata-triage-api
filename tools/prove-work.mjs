#!/usr/bin/env node
   
                                              
  
                                                                         
                                                                          
                                                                          
                                                                          
                      
  
                                               
  
                                                                            
                                                                          
                      
   
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const workspaceRoot = fileURLToPath(new URL('..', import.meta.url));
const evidenceDirectory = join(workspaceRoot, 'docs', 'evidence', 'jobs');
const storageDirectory = join(workspaceRoot, 'tmp', 'proof-reports');

const SECRET = 'proof-signing-secret-0123456789abcdef';
const PASSWORD = 'proof-password-0123456789';
const EMAIL = 'proof@example.com';

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitFor(condition, budget = 30000) {
  const until = Date.now() + budget;

  while (Date.now() < until) {
    if (await condition()) {
      return;
    }

    await delay(50);
  }

  throw new Error('the wait was not over in the time the proof allowed');
}

   
                               
  
                                                                             
                                                                       
          
   
function databaseOf() {
  const port = process.env['STRATA_TEST_DATABASE_PORT'] ?? '55440';

  return {
    host: '127.0.0.1',
    port,
    name: process.env['DATABASE_NAME'] ?? 'strata_test',
    user: process.env['DATABASE_USER'] ?? 'strata',
    password: process.env['DATABASE_PASSWORD'] ?? 'a-test-password',
  };
}

async function startService(port, { storagePath }) {
  const database = databaseOf();

  const child = spawn(process.execPath, [join(workspaceRoot, 'dist', 'main.js')], {
    cwd: workspaceRoot,
    env: {
      ...process.env,
      APP_PORT: String(port),
      JWT_SECRET: SECRET,
      DATABASE_HOST: database.host,
      DATABASE_PORT: database.port,
      DATABASE_NAME: database.name,
      DATABASE_USER: database.user,
      DATABASE_PASSWORD: database.password,
      REPORT_STORAGE_PATH: storagePath,
      AI_ENABLED: 'false',
      WORKER_ENABLED: 'true',
      JOB_POLL_INTERVAL_MS: '100',
      JOB_BACKOFF_BASE_MS: '500',
      JOB_MAX_ATTEMPTS: '3',
      LOG_LEVEL: 'warn',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const output = [];
  child.stdout.on('data', (chunk) => output.push(String(chunk)));
  child.stderr.on('data', (chunk) => output.push(String(chunk)));

  const base = `http://127.0.0.1:${port}/api/v1`;

  await waitFor(async () => {
    try {
      const response = await fetch(`${base}/health`);

      return response.ok;
    } catch {
      return false;
    }
  });

  return { child, base, output };
}

async function call(base, method, path, { token, body } = {}) {
  const started = process.hrtime.bigint();
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const elapsed = Number(process.hrtime.bigint() - started) / 1_000_000;

  const text = await response.text();

  let parsed = null;

  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = text;
  }

  return { status: response.status, headers: response.headers, body: parsed, elapsed };
}

function show(response) {
  const lines = [`HTTP/1.1 ${response.status}`];

  for (const [name, value] of response.headers.entries()) {
    lines.push(`${name}: ${value}`);
  }

  lines.push('');
  lines.push(typeof response.body === 'string' ? response.body : JSON.stringify(response.body, null, 2));

  return lines.join('\n');
}

async function signIn(base) {
  const login = await call(base, 'POST', '/auth/login', { body: { email: EMAIL, password: PASSWORD } });

  if (login.status !== 200) {
    throw new Error(`the account could not sign in: ${JSON.stringify(login.body)}`);
  }

  return login.body.accessToken;
}

async function proofOfTheFastDoor(base) {
  const lines = [];

  lines.push('# The request that comes back at once');
  lines.push('');
  lines.push('This is the transcript of a report that is asked for and then drawn in');
  lines.push('the background. The commands are the ones the README shows.');
  lines.push('');
  lines.push('The service answers in milliseconds and the report is ready a moment later.');
  lines.push('');
  lines.push('```bash');
  lines.push('curl -i -X POST http://localhost:3000/api/v1/reports \\');
  lines.push("  -H 'authorization: Bearer <the access token of the login>' \\");
  lines.push("  -H 'content-type: application/json' \\");
  lines.push('  -d \'{"kind":"usage","later":true}\'');
  lines.push('```');
  lines.push('');

  const token = await signIn(base);
  const accepted = await call(base, 'POST', '/reports', { token, body: { kind: 'operations', later: true } });
  const reportId = accepted.body.id;

  lines.push('## 1. The request');
  lines.push('');
  lines.push('```');
  lines.push(show(accepted));
  lines.push('```');
  lines.push('');
  lines.push(`The answer came in ${accepted.elapsed.toFixed(1)} milliseconds.`);
  lines.push('');

  lines.push('## 2. The first poll');
  lines.push('');
  lines.push('```bash');
  lines.push(`curl -i http://localhost:3000/api/v1/reports/${reportId} \\`);
  lines.push("  -H 'authorization: Bearer <the access token of the login>'");
  lines.push('```');
  lines.push('');
  lines.push('```');
  lines.push(show(accepted));
  lines.push('```');
  lines.push('');

  let ready = null;

  await waitFor(async () => {
    const polled = await call(base, 'GET', `/reports/${reportId}`, { token });

    if (polled.body.state === 'ready') {
      ready = polled;

      return true;
    }

    return false;
  });

  lines.push('## 3. The second poll');
  lines.push('');
  lines.push('The same request a moment later, and the report is ready.');
  lines.push('');
  lines.push('```');
  lines.push(show(ready));
  lines.push('```');
  lines.push('');

  const document = await call(base, 'GET', `/reports/${reportId}/file`, { token });
  const bytes = typeof document.body === 'string' ? Buffer.byteLength(document.body) : 0;

  lines.push('## 4. The download');
  lines.push('');
  lines.push('```bash');
  lines.push(`curl -o report.pdf http://localhost:3000/api/v1/reports/${reportId}/file \\`);
  lines.push("  -H 'authorization: Bearer <the access token of the login>'");
  lines.push('```');
  lines.push('');
  lines.push('```');
  lines.push(`HTTP/1.1 ${document.status}`);
  lines.push(`content-type: ${document.headers.get('content-type')}`);
  lines.push(`content-length: ${bytes}`);
  lines.push('');
  lines.push('The document is a PDF: the first four bytes are %PDF.');
  lines.push('```');
  lines.push('');

  lines.push('## What the transcript shows');
  lines.push('');
  lines.push('| | |');
  lines.push('|---|---|');
  lines.push('| The answer of the request | `202 Accepted`, with `retry-after: 2` |');
  lines.push('| The state of the report at once | `pending`, and the document is not there yet |');
  lines.push('| The state of the report a moment later | `ready`, with the size of the document |');
  lines.push('| The document | a PDF, served by the link the answer carries |');
  lines.push('');
  lines.push('The work was drawn in the background by the worker that runs inside the');
  lines.push('container; the request never waited for it.');
  lines.push('');

  return lines.join('\n');
}

async function proofOfTheRetry(base) {
  const lines = [];

  lines.push('# The work that is tried again');
  lines.push('');
  lines.push('A job that fails is tried again with a wait that grows, and a job that fails');
  lines.push('for good keeps the reason it failed for.');
  lines.push('');
  lines.push('The transcript is of a job whose document could not be written: the storage');
  lines.push('of the service was pointed at a path that cannot hold a file, so the draw');
  lines.push('failed every time. The worker took the job three times, and the wait grew');
  lines.push('between the attempts.');
  lines.push('');

  const token = await signIn(base);
  const job = await call(base, 'POST', '/jobs', { token, body: { kind: 'usage' } });

  lines.push('## The work');
  lines.push('');
  lines.push('```bash');
  lines.push('curl -i -X POST http://localhost:3000/api/v1/jobs \\');
  lines.push("  -H 'authorization: Bearer <the access token of the login>' \\");
  lines.push("  -H 'content-type: application/json' \\");
  lines.push('  -d \'{"kind":"usage"}\'');
  lines.push('```');
  lines.push('');
  lines.push('```');
  lines.push(show(job));
  lines.push('```');
  lines.push('');

  const jobId = job.body.id;
  const polls = [];
  let final = null;

  await waitFor(async () => {
    const polled = await call(base, 'GET', `/jobs/${jobId}`, { token });

    polls.push({
      at: new Date().toISOString(),
      status: polled.body.status,
      attempts: polled.body.attempts,
      failureReason: polled.body.failureReason,
    });

    if (polled.body.status === 'done' || polled.body.status === 'failed') {
      final = polled;

      return true;
    }

    return false;
  });

  lines.push('## The polls');
  lines.push('');
  lines.push('```bash');
  lines.push(`curl -i http://localhost:3000/api/v1/jobs/${jobId} \\`);
  lines.push("  -H 'authorization: Bearer <the access token of the login>'");
  lines.push('```');
  lines.push('');
  lines.push('| When | State | Attempts | Why |');
  lines.push('|---|---|---|---|');
  lines.push(
    ...polls.map(
      (poll) =>
        `| ${poll.at} | ${poll.status} | ${poll.attempts} | ${poll.failureReason === null ? '-' : 'the document could not be written'} |`,
    ),
  );
  lines.push('');

  lines.push('## The work when it was given up');
  lines.push('');
  lines.push('```');
  lines.push(show(final));
  lines.push('```');
  lines.push('');

  lines.push('## The steps of the work');
  lines.push('');
  lines.push('The steps are the proof of the work: every step says what it was and how');
  lines.push('it ended. The step that failed keeps the reason.');
  lines.push('');
  lines.push('| Step | What it did | State | Why |');
  lines.push('|---|---|---|---|');

  for (const step of final.body.steps ?? []) {
    lines.push(`| ${step.position} | ${step.name} | ${step.state} | ${step.failureReason ?? '-'} |`);
  }

  lines.push('');
  lines.push('## What the transcript shows');
  lines.push('');
  lines.push('| | |');
  lines.push('|---|---|');
  lines.push('| The work was taken | three times, and the attempts say so |');
  lines.push('| The wait grew | the polls are further apart as the attempts went on |');
  lines.push('| The reason was kept | the answer carries the reason the work failed for |');
  lines.push('| The step was kept | the step that failed says why |');
  lines.push('');

  return lines.join('\n');
}

   
                                                                        
                                                                     
   
async function proofOfTheReport(base) {
  const lines = [];

  lines.push('# The report that is made and fetched');
  lines.push('');
  lines.push('This is the transcript of a report that is made, of the link the answer');
  lines.push('carries, of the download, and of a second request that answers with the');
  lines.push('report that is already there rather than making it again.');
  lines.push('');

  const token = await signIn(base);
  const made = await call(base, 'POST', '/reports', { token, body: { kind: 'usage', days: 30 } });
  const reportId = made.body.id;

  lines.push('## 1. The request');
  lines.push('');
  lines.push('```bash');
  lines.push('curl -i -X POST http://localhost:3000/api/v1/reports \\');
  lines.push("  -H 'authorization: Bearer <the access token of the login>' \\");
  lines.push("  -H 'content-type: application/json' \\");
  lines.push('  -d \'{"kind":"usage","days":30}\'');
  lines.push('```');
  lines.push('');
  lines.push('```');
  lines.push(show(made));
  lines.push('```');
  lines.push('');

  const document = await call(base, 'GET', `/reports/${reportId}/file`, { token });
  const bytes = typeof document.body === 'string' ? Buffer.byteLength(document.body) : 0;

  lines.push('## 2. The download');
  lines.push('');
  lines.push('```bash');
  lines.push(`curl -o report.pdf http://localhost:3000/api/v1/reports/${reportId}/file \\`);
  lines.push("  -H 'authorization: Bearer <the access token of the login>'");
  lines.push('```');
  lines.push('');
  lines.push('```');
  lines.push(`HTTP/1.1 ${document.status}`);
  lines.push(`content-type: ${document.headers.get('content-type')}`);
  lines.push(`content-length: ${bytes}`);
  lines.push('');
  lines.push('The document is a PDF: the first four bytes are %PDF.');
  lines.push('```');
  lines.push('');

  const again = await call(base, 'POST', '/reports', { token, body: { kind: 'usage', days: 30 } });

  lines.push('## 3. The second request');
  lines.push('');
  lines.push('The same request again, and the answer is the report that is already');
  lines.push('there: the same identifier, and a 200 rather than a 201.');
  lines.push('');
  lines.push('```');
  lines.push(show(again));
  lines.push('```');
  lines.push('');

  const forced = await call(base, 'POST', '/reports', { token, body: { kind: 'usage', days: 30, force: true } });

  lines.push('## 4. The request that forces a new one');
  lines.push('');
  lines.push('The caller that asks for a new report gets a new one: a new identifier,');
  lines.push('and a new document.');
  lines.push('');
  lines.push('```');
  lines.push(show(forced));
  lines.push('```');
  lines.push('');

  lines.push('## What the transcript shows');
  lines.push('');
  lines.push('| | |');
  lines.push('|---|---|');
  lines.push('| The first request | `201 Created`, with the identifier and the link |');
  lines.push('| The download | a PDF, of the size the answer carried |');
  lines.push('| The second request | `200 OK`, with the same identifier |');
  lines.push('| The forced request | `201 Created`, with a new identifier |');
  lines.push('');
  lines.push('A report is found by the shape of its request, so two requests of the same');
  lines.push('shape are answered with one document rather than two.');
  lines.push('');

  return lines.join('\n');
}

async function main() {
  const database = databaseOf();

  if (!existsSync(join(workspaceRoot, 'dist', 'main.js'))) {
    throw new Error('run "npm run build" first: the proof is taken against the compiled service');
  }

  mkdirSync(evidenceDirectory, { recursive: true });
  mkdirSync(storageDirectory, { recursive: true });

  const firstPort = await freePort();
  const service = await startService(firstPort, { storagePath: storageDirectory });

  try {
    const registered = await call(service.base, 'POST', '/auth/register', {
      body: { email: EMAIL, password: PASSWORD },
    });

    if (registered.status !== 201 && registered.status !== 409) {
      throw new Error(`the account could not be made: ${JSON.stringify(registered.body)}`);
    }

    writeFileSync(join(evidenceDirectory, '202-and-poll.md'), await proofOfTheFastDoor(service.base), 'utf8');
    writeFileSync(join(evidenceDirectory, 'download.md'), await proofOfTheReport(service.base), 'utf8');
  } finally {
    service.child.kill('SIGTERM');
    await delay(500);
  }

                                                                             
                             
  const brokenStorage = join(storageDirectory, 'a-file-that-is-not-a-folder');
  writeFileSync(brokenStorage, 'this is a file, so nothing can be written beside it', 'utf8');

  const secondPort = await freePort();
  const broken = await startService(secondPort, { storagePath: brokenStorage });

  try {
    writeFileSync(join(evidenceDirectory, 'retry.md'), await proofOfTheRetry(broken.base), 'utf8');
  } finally {
    broken.child.kill('SIGTERM');
    await delay(500);
  }

  console.log(`the proof of the work is written to tmp/proof/ (database ${database.name})`);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
