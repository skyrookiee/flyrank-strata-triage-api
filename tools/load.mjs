#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { performance } from 'node:perf_hooks';

   
                    
  
                                                                            
                                                                             
                                                                          
                                                                      
  
                                                                        
                                                                           
                                                                             
                                                                           
            
  
                                                                             
                                                        
   

const SCENARIOS = [
  { name: 'task-list', defaultCount: 200, concurrency: 20, warmup: 20, targetP95: 100 },
  { name: 'task-create', defaultCount: 100, concurrency: 10, warmup: 10, targetP95: 100 },
  { name: 'classify', defaultCount: 10, concurrency: 5, warmup: 2, targetP95: null },
  { name: 'report-202', defaultCount: 50, concurrency: 10, warmup: 5, targetP95: 50 },
  { name: 'report-sync', defaultCount: 20, concurrency: 4, warmup: 2, targetP95: 500 },
  { name: 'job-drain', defaultCount: 20, concurrency: 5, warmup: 0, targetP95: null },
];

const NAME_SET = new Set(SCENARIOS.map((scenario) => scenario.name));

function usage() {
  console.log(`Usage: node tools/load.mjs [options]

Options:
  --base-url <url>       Service base URL (default http://127.0.0.1:3000)
  --email <address>      Account address (default a fresh load account)
  --password <password>  Account password
  --scenario <names>     Comma-separated scenarios, or "all" (default all)
  --requests <number>    Requests per scenario (overrides each default)
  --concurrency <number> Concurrent requests (overrides each default)
  --warmup <number>      Warmup requests per scenario (overrides each default)
  --report-count <n>     Reports admitted in the job-drain scenario (default 20)
  --timeout <ms>         Per-request timeout (default 30000)
  --drain-timeout <ms>   How long the worker may take to drain a scenario (default 120000)
  --soak <minutes>       Run the queue soak instead of the scenarios
  --soak-rate <n>        Report admissions per minute in the soak (default 60)
  --soak-max-queue <n>   Pause admissions above this queue depth (default 50)
  --soak-sample-seconds <n>  Seconds between soak samples (default 10)
  --soak-drain-seconds <n>   How long the soak waits for the queue to drain (default 600)
  --smoke                A small run for CI
  --json                 Print the machine-readable result
  --help                 This text

Scenarios: ${[...NAME_SET].join(', ')}
`);
}

function readOptions() {
  const { values } = parseArgs({
    options: {
      'base-url': { type: 'string' },
      email: { type: 'string' },
      password: { type: 'string' },
      scenario: { type: 'string' },
      requests: { type: 'string' },
      concurrency: { type: 'string' },
      warmup: { type: 'string' },
      'report-count': { type: 'string' },
      timeout: { type: 'string' },
      'drain-timeout': { type: 'string' },
      soak: { type: 'string' },
      'soak-rate': { type: 'string' },
      'soak-max-queue': { type: 'string' },
      'soak-sample-seconds': { type: 'string' },
      'soak-drain-seconds': { type: 'string' },
      smoke: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
    allowPositionals: true,
  });

  if (values.help === true) {
    usage();
    process.exit(0);
  }

  const number = (value, fallback) => {
    if (value === undefined) {
      return fallback;
    }

    const parsed = Number(value);

    if (!Number.isInteger(parsed) || parsed < 0) {
      throw new Error(`"${value}" is not a non-negative whole number`);
    }

    return parsed;
  };

  const positive = (value, fallback, option) => {
    if (value === undefined) {
      return fallback;
    }

    const parsed = Number(value);

    if (!Number.isFinite(parsed) || parsed <= 0) {
      throw new Error(`"${value}" is not a positive number for ${option}`);
    }

    return parsed;
  };

  const selected = (values.scenario ?? 'all')
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name.length > 0);

  if (selected.length === 1 && selected[0] === 'all') {
    selected.splice(0, 1, ...SCENARIOS.map((scenario) => scenario.name));
  }

  for (const name of selected) {
    if (!NAME_SET.has(name)) {
      throw new Error(`"${name}" is not a scenario; choose from ${[...NAME_SET].join(', ')}`);
    }
  }

  const base = (values['base-url'] ?? process.env['STRATA_LOAD_BASE_URL'] ?? 'http://127.0.0.1:3000').replace(
    /\/+$/,
    '',
  );
  const baseUrl = base.endsWith('/api/v1') ? base : `${base}/api/v1`;
  const smoke = values.smoke === true;

  return {
    baseUrl,
    email: values.email,
    password: values.password ?? 'a-long-enough-password',
    scenarios: selected,
    requests: number(values.requests, smoke ? 10 : null),
    concurrency: number(values.concurrency, smoke ? 4 : null),
    warmup: number(values.warmup, smoke ? 2 : null),
    reportCount: number(values['report-count'], smoke ? 5 : 20),
    timeout: number(values.timeout, 30_000),
    drainTimeout: number(values['drain-timeout'], 120_000),
    soak: values.soak === undefined ? null : positive(values.soak, null, '--soak'),
    soakRate: positive(values['soak-rate'], 60, '--soak-rate'),
    soakMaxQueue: number(values['soak-max-queue'], 50),
    soakSampleSeconds: positive(values['soak-sample-seconds'], 10, '--soak-sample-seconds'),
    soakDrainSeconds: positive(values['soak-drain-seconds'], 600, '--soak-drain-seconds'),
    smoke,
    json: values.json === true,
  };
}

function sleep(milliseconds) {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function apiCall(context, method, path, options = {}) {
  const headers = {
    ...(context.token === null ? {} : { authorization: `Bearer ${context.token}` }),
    ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
  };
  const response = await fetch(`${context.baseUrl}${path}`, {
    method,
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    signal: globalThis.AbortSignal.timeout(context.timeout),
  });
  const text = await response.text();
  let body = null;

  if (text.length > 0) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  return { status: response.status, body };
}

function metricValue(text, name) {
  const match = new RegExp(`^${name} ([0-9.eE+-]+)$`, 'm').exec(text);

  return match?.[1] === undefined ? null : Number(match[1]);
}

function metricSum(text, name) {
  const pattern = new RegExp(`^${name}(?:\\{[^}]*\\})? ([0-9.eE+-]+)$`, 'gm');
  let total = 0;

  for (const match of text.matchAll(pattern)) {
    total += Number(match[1]);
  }

  return total;
}

async function readMetrics(context) {
  const response = await apiCall(context, 'GET', '/metrics');

  if (response.status !== 200 || typeof response.body !== 'string') {
    throw new Error(`the metrics endpoint answered ${response.status}`);
  }

  return {
    queueDepth: metricValue(response.body, 'strata_gauge_queue_depth') ?? 0,
    waitMs: metricValue(response.body, 'strata_gauge_job_wait_milliseconds'),
    rss: metricValue(response.body, 'strata_gauge_process_resident_memory_bytes'),
    heapUsed: metricValue(response.body, 'strata_gauge_process_heap_used_bytes'),
    failed: metricSum(response.body, 'strata_jobs_failed_total'),
  };
}

async function authenticate(context) {
  const email =
    context.email ?? `load-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}@example.com`;
  const registered = await apiCall(context, 'POST', '/auth/register', {
    body: { email, password: context.password },
  });

  if (registered.status !== 201 && registered.status !== 409) {
    throw new Error(
      `the load account could not be registered: ${registered.status} ${JSON.stringify(registered.body)}`,
    );
  }

  const login = await apiCall(context, 'POST', '/auth/login', {
    body: { email, password: context.password },
  });

  if (login.status !== 200 || typeof login.body?.accessToken !== 'string') {
    throw new Error(`the load account could not sign in: ${login.status} ${JSON.stringify(login.body)}`);
  }

  context.token = login.body.accessToken;
  context.refreshToken = typeof login.body.refreshToken === 'string' ? login.body.refreshToken : null;
  context.email = email;
}

   
                                    
  
                                                                         
                                                                         
                                                                      
   
async function refreshAccessToken(context) {
  if (context.refreshToken === null) {
    throw new Error('the access token expired and there is no refresh token');
  }

  const response = await apiCall(context, 'POST', '/auth/refresh', {
    body: { refreshToken: context.refreshToken },
  });

  if (response.status !== 200 || typeof response.body?.accessToken !== 'string') {
    throw new Error(`the access token could not be refreshed: ${response.status}`);
  }

  context.token = response.body.accessToken;

  if (typeof response.body.refreshToken === 'string') {
    context.refreshToken = response.body.refreshToken;
  }
}

async function createTasks(context, count, prefix) {
  const ids = [];

  for (let index = 0; index < count; index += 1) {
    const created = await apiCall(context, 'POST', '/tasks', {
      body: {
        title: `${prefix} ${index + 1}`,
        description: 'A task the load harness made to have something to list and classify.',
      },
    });

    if (created.status !== 201 || typeof created.body?.id !== 'string') {
      throw new Error(`a setup task could not be made: ${created.status} ${JSON.stringify(created.body)}`);
    }

    ids.push(created.body.id);
  }

  return ids;
}

function percentile(durations, fraction) {
  if (durations.length === 0) {
    return 0;
  }

  const sorted = [...durations].sort((left, right) => left - right);
  const rank = Math.ceil(fraction * sorted.length) - 1;

  return sorted[Math.max(0, rank)];
}

function statistics(durations) {
  if (durations.length === 0) {
    return { p50: 0, p95: 0, p99: 0, max: 0, mean: 0 };
  }

  return {
    p50: percentile(durations, 0.5),
    p95: percentile(durations, 0.95),
    p99: percentile(durations, 0.99),
    max: Math.max(...durations),
    mean: durations.reduce((total, duration) => total + duration, 0) / durations.length,
  };
}

   
                                                              
  
                                                                         
                                                                             
            
   
async function measure(context, scenario, operation) {
  const count = context.requests ?? scenario.defaultCount;
  const concurrency = Math.max(1, context.concurrency ?? scenario.concurrency);
  const warmup = context.warmup ?? scenario.warmup;

  for (let index = 0; index < warmup; index += 1) {
    try {
      await operation(index, true);
    } catch {
                                                                              
                                                         
    }
  }

  const durations = [];
  const problems = [];
  let ok = 0;
  let clientErrors = 0;
  let serverErrors = 0;
  let networkErrors = 0;
  let next = 0;

  const worker = async () => {
    for (;;) {
      const index = next;
      next += 1;

      if (index >= count) {
        return;
      }

      const started = performance.now();

      try {
        const status = await operation(index, false);
        durations.push(performance.now() - started);

        if (status >= 200 && status < 300) {
          ok += 1;
        } else if (status >= 500) {
          serverErrors += 1;
          problems.push(`status ${status}`);
        } else {
          clientErrors += 1;
          problems.push(`status ${status}`);
        }
      } catch (error) {
        durations.push(performance.now() - started);
        networkErrors += 1;
        problems.push(error instanceof Error ? error.message : String(error));
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, worker));

  const durationsMs = durations;
  const failures = clientErrors + serverErrors + networkErrors;
  const result = {
    name: scenario.name,
    count,
    concurrency,
    warmup,
    ok,
    clientErrors,
    serverErrors,
    networkErrors,
    errorRate: failures / count,
    targetP95: scenario.targetP95,
    ...statistics(durationsMs),
    problems: [...new Set(problems)].slice(0, 5),
  };

  context.results.push(result);

  return result;
}

async function awaitReports(context, reports, deadline) {
  const pending = new Map(reports.map((report) => [report.id, report]));
  const drained = [];
  const problems = [];

  while (pending.size > 0 && Date.now() < deadline) {
    await Promise.all(
      [...pending.values()].map(async (report) => {
        try {
          const response = await apiCall(context, 'GET', `/reports/${encodeURIComponent(report.id)}`);

          if (response.status !== 200) {
            problems.push(`a report poll answered ${response.status}`);
            pending.delete(report.id);
            return;
          }

          const state = response.body?.state;

          if (state === 'ready') {
            drained.push({ report, state, at: performance.now() });
            pending.delete(report.id);
          } else if (state === 'failed' || state === 'expired') {
            problems.push(`a report ended ${state}`);
            pending.delete(report.id);
          }
        } catch (error) {
          problems.push(error instanceof Error ? error.message : String(error));
          pending.delete(report.id);
        }
      }),
    );

    if (pending.size > 0) {
      await sleep(250);
    }
  }

  return { drained, stalled: [...pending.values()], problems };
}

async function taskList(context) {
  const scenario = SCENARIOS.find((candidate) => candidate.name === 'task-list');
  const tasks = await createTasks(context, 25, 'The load list task');
  context.tasks = tasks;

  return measure(context, scenario, async () => {
    const response = await apiCall(context, 'GET', '/tasks?page=1&pageSize=20');

    return response.status;
  });
}

async function taskCreate(context) {
  const scenario = SCENARIOS.find((candidate) => candidate.name === 'task-create');
  let created = 0;

  return measure(context, scenario, async () => {
    created += 1;
    const response = await apiCall(context, 'POST', '/tasks', {
      body: {
        title: `The load created task ${created}`,
        description: 'A task the load harness made while it measured the create path.',
      },
    });

    return response.status;
  });
}

async function classify(context) {
  const scenario = SCENARIOS.find((candidate) => candidate.name === 'classify');
  const tasks = context.tasks ?? (await createTasks(context, 10, 'The load classify task'));
  context.tasks = tasks;

  return measure(context, scenario, async (index) => {
    const id = tasks[index % tasks.length];
    const response = await apiCall(context, 'POST', `/tasks/${encodeURIComponent(id)}/classify`);

    return response.status;
  });
}

async function report202(context) {
  const scenario = SCENARIOS.find((candidate) => candidate.name === 'report-202');
  const admitted = [];
  const started = performance.now();

  const result = await measure(context, scenario, async () => {
    const response = await apiCall(context, 'POST', '/reports', {
      body: { later: true, force: true },
    });

    if (response.status === 202 && typeof response.body?.id === 'string') {
      admitted.push({ id: response.body.id });
    }

    return response.status;
  });

  const finish = await awaitReports(context, admitted, Date.now() + context.drainTimeout);

  result.drained = finish.drained.length;
  result.drainStalled = finish.stalled.length;
  result.drainMs = performance.now() - started;
  result.problems = [
    ...result.problems,
    ...finish.problems,
    ...finish.stalled.map(() => 'a report did not drain'),
  ].slice(0, 5);

  return result;
}

async function reportSync(context) {
  const scenario = SCENARIOS.find((candidate) => candidate.name === 'report-sync');

  return measure(context, scenario, async () => {
    const response = await apiCall(context, 'POST', '/reports', {
      body: { force: true },
    });

    return response.status;
  });
}

async function jobDrain(context) {
  const scenario = SCENARIOS.find((candidate) => candidate.name === 'job-drain');
  const admitted = [];
  const problems = [];

  for (let index = 0; index < context.reportCount; index += 1) {
    const started = performance.now();
    const response = await apiCall(context, 'POST', '/reports', {
      body: { later: true, force: true },
    });

    if (response.status !== 202 || typeof response.body?.id !== 'string') {
      problems.push(`admission answered ${response.status}`);
      continue;
    }

    admitted.push({ id: response.body.id, started });
  }

  const finish = await awaitReports(context, admitted, Date.now() + context.drainTimeout);
  const durations = finish.drained.map((entry) => entry.at - entry.report.started);
  const result = {
    name: scenario.name,
    count: admitted.length,
    concurrency: 1,
    warmup: 0,
    ok: durations.length,
    clientErrors: 0,
    serverErrors: 0,
    networkErrors: 0,
    errorRate: admitted.length === 0 ? 0 : (admitted.length - durations.length) / admitted.length,
    targetP95: scenario.targetP95,
    ...statistics(durations),
    stalled: finish.stalled.length,
    problems: [...new Set([...problems, ...finish.problems])].slice(0, 5),
  };

  context.results.push(result);

  return result;
}

const RUNNERS = {
  'task-list': taskList,
  'task-create': taskCreate,
  classify,
  'report-202': report202,
  'report-sync': reportSync,
  'job-drain': jobDrain,
};

   
                                                                           
                      
  
                                                                            
                                                                             
                                                                            
                                                                
   
async function soak(context) {
  const startedAt = performance.now();
  const endsAt = startedAt + context.soak * 60_000;
  const admissionMs = 60_000 / context.soakRate;
  const sampleMs = context.soakSampleSeconds * 1000;
  let nextAdmission = startedAt;
  let nextSample = startedAt;
  let lastMetricsAt = startedAt;
  let admitted = 0;
  let errors = 0;
  const problems = [];
  const samples = [];
  let latest = await readMetrics(context);
  const baseline = latest;

  const takeSample = (at) => {
    samples.push({
      atSeconds: Number(((at - startedAt) / 1000).toFixed(1)),
      queueDepth: latest.queueDepth,
      waitMs: latest.waitMs,
      rss: latest.rss,
      heapUsed: latest.heapUsed,
      admitted,
      errors,
    });
  };

  takeSample(startedAt);

  while (performance.now() < endsAt) {
    const now = performance.now();

    if (now - lastMetricsAt >= 1000) {
      latest = await readMetrics(context);
      lastMetricsAt = now;
    }

    if (now >= nextSample) {
      takeSample(now);
      nextSample += sampleMs;
    }

    if (now >= nextAdmission && latest.queueDepth < context.soakMaxQueue) {
      try {
        let response = await apiCall(context, 'POST', '/reports', {
          body: { later: true, force: true },
        });

        if (response.status === 401) {
          await refreshAccessToken(context);
          response = await apiCall(context, 'POST', '/reports', {
            body: { later: true, force: true },
          });
        }

        if (response.status === 202) {
          admitted += 1;
        } else {
          errors += 1;
          problems.push(`an admission answered ${response.status}`);
        }
      } catch (error) {
        errors += 1;
        problems.push(error instanceof Error ? error.message : String(error));
      }

      nextAdmission = performance.now() + admissionMs;
    }

    await sleep(100);
  }

  const drainStartedAt = performance.now();
  let drained = false;

  while (performance.now() - drainStartedAt < context.soakDrainSeconds * 1000) {
    latest = await readMetrics(context);

    if (latest.queueDepth === 0) {
      drained = true;
      break;
    }

    await sleep(1000);
  }

  const drainMs = performance.now() - drainStartedAt;
  const queueDepths = samples.map((sample) => sample.queueDepth);
  const rssValues = samples.map((sample) => sample.rss).filter((value) => value !== null);
  const heapValues = samples.map((sample) => sample.heapUsed).filter((value) => value !== null);
  const failed = latest.failed - baseline.failed;
  const result = {
    baseUrl: context.baseUrl,
    account: context.email,
    minutes: context.soak,
    rate: context.soakRate,
    maxQueue: context.soakMaxQueue,
    admitted,
    errors,
    queue: {
      min: queueDepths.length === 0 ? 0 : Math.min(...queueDepths),
      max: queueDepths.length === 0 ? 0 : Math.max(...queueDepths),
      mean: queueDepths.length === 0 ? 0 : queueDepths.reduce((total, value) => total + value, 0) / queueDepths.length,
      lastWaitMs: latest.waitMs,
    },
    memory: {
      rssStart: rssValues[0] ?? null,
      rssPeak: rssValues.length === 0 ? null : Math.max(...rssValues),
      rssEnd: rssValues.at(-1) ?? null,
      heapStart: heapValues[0] ?? null,
      heapPeak: heapValues.length === 0 ? null : Math.max(...heapValues),
      heapEnd: heapValues.at(-1) ?? null,
    },
    drainMs,
    drained,
    failed,
    problems: [...new Set(problems)].slice(0, 5),
    samples,
  };

  return result;
}

async function printSoak(context, result) {
  const megabytes = (bytes) => (bytes === null ? 'n/a' : `${(bytes / (1024 * 1024)).toFixed(1)} MB`);
  const growth =
    result.memory.rssEnd !== null && result.memory.rssStart !== null
      ? result.memory.rssEnd - result.memory.rssStart
      : null;

  console.log('');
  console.log(`Strata soak against ${result.baseUrl}`);
  console.log(`account ${result.account}`);
  console.log('');
  console.log(
    `duration ${result.minutes} min, rate ${result.rate}/min, admitted ${result.admitted}, errors ${result.errors}`,
  );
  console.log(
    `queue depth: min ${result.queue.min}, max ${result.queue.max}, mean ${result.queue.mean.toFixed(1)}; last wait ${result.queue.lastWaitMs ?? 'n/a'} ms`,
  );
  console.log(
    `memory RSS: start ${megabytes(result.memory.rssStart)}, peak ${megabytes(result.memory.rssPeak)}, end ${megabytes(result.memory.rssEnd)}, growth ${growth === null ? 'n/a' : `${(growth / (1024 * 1024)).toFixed(1)} MB`}`,
  );
  console.log(
    `heap used: start ${megabytes(result.memory.heapStart)}, peak ${megabytes(result.memory.heapPeak)}, end ${megabytes(result.memory.heapEnd)}`,
  );
  console.log(
    `queue ${result.drained ? 'drained' : 'did NOT drain'} in ${(result.drainMs / 1000).toFixed(1)} s; failed jobs during the soak ${result.failed}`,
  );
  console.log(`samples ${result.samples.length}`);

  for (const problem of result.problems) {
    console.log(`  ${problem}`);
  }

  console.log('');
}

function fixed(milliseconds) {
  return milliseconds.toFixed(1).padStart(7);
}

function printHuman(context) {
  console.log('');
  console.log(`Strata load against ${context.baseUrl}`);
  console.log(`account ${context.email}`);
  console.log('');

  const width = Math.max(...context.results.map((result) => result.name.length), 12);

  console.log(
    `${'scenario'.padEnd(width)}  ${'n'.padStart(5)}  ${'ok'.padStart(5)}  ${'4xx'.padStart(4)}  ${'5xx'.padStart(4)}  ${'err%'.padStart(6)}  ${'p50 ms'.padStart(7)}  ${'p95 ms'.padStart(7)}  ${'p99 ms'.padStart(7)}  ${'max ms'.padStart(7)}  target`,
  );

  for (const result of context.results) {
    const target = result.targetP95 === null ? '-' : `p95 < ${result.targetP95}`;
    const extra =
      result.stalled === undefined
        ? result.drained === undefined
          ? ''
          : `  drained=${result.drained}${result.drainMs === undefined ? '' : ` in ${Math.round(result.drainMs)} ms`}`
        : `  stalled=${result.stalled}`;

    console.log(
      `${result.name.padEnd(width)}  ${String(result.count).padStart(5)}  ${String(result.ok).padStart(5)}  ${String(result.clientErrors).padStart(4)}  ${String(result.serverErrors).padStart(4)}  ${(result.errorRate * 100).toFixed(1).padStart(5)}%  ${fixed(result.p50)}  ${fixed(result.p95)}  ${fixed(result.p99)}  ${fixed(result.max)}  ${target}${extra}`,
    );

    for (const problem of result.problems) {
      console.log(`${''.padEnd(width)}  ${problem}`);
    }
  }

  console.log('');
}

function failuresOf(context) {
  const failures = [];

  for (const result of context.results) {
    if (result.serverErrors > 0) {
      failures.push(`${result.name}: ${result.serverErrors} 5xx`);
    }

    if (result.stalled !== undefined && result.stalled > 0) {
      failures.push(`${result.name}: ${result.stalled} reports did not drain`);
    }

    if (result.drainStalled !== undefined && result.drainStalled > 0) {
      failures.push(`${result.name}: ${result.drainStalled} admitted reports did not drain`);
    }

    if (result.targetP95 !== null && result.p95 > result.targetP95) {
      failures.push(`${result.name}: p95 ${result.p95.toFixed(1)} ms over the ${result.targetP95} ms target`);
    }

    if (result.name === 'job-drain' && result.ok !== result.count) {
      failures.push(`${result.name}: ${result.count - result.ok} reports were not drained`);
    }
  }

  return failures;
}

async function main() {
  const options = readOptions();
  const context = {
    ...options,
    token: null,
    refreshToken: null,
    tasks: [],
    results: [],
  };

  await authenticate(context);

  if (options.soak !== null) {
    const result = await soak(context);
    const failures = [];

    if (result.errors > 0) {
      failures.push(`the soak saw ${result.errors} admission errors`);
    }

    if (!result.drained) {
      failures.push(`the queue did not drain in ${context.soakDrainSeconds} s`);
    }

    if (result.failed > 0) {
      failures.push(`${result.failed} jobs failed during the soak`);
    }

    if (options.json) {
      console.log(JSON.stringify({ ...result, failures }, null, 2));
    } else {
      await printSoak(context, result);
    }

    if (failures.length > 0) {
      console.error('the soak did not end cleanly:');

      for (const failure of failures) {
        console.error(`  ${failure}`);
      }

      process.exitCode = 1;
    }

    return;
  }

  for (const name of options.scenarios) {
    const runner = RUNNERS[name];

    if (runner === undefined) {
      throw new Error(`"${name}" has no runner`);
    }

    if (!options.json) {
      process.stdout.write(`running ${name}... `);
    }

    const result = await runner(context);

    if (!options.json) {
      console.log(`${result.ok}/${result.count} ok, p95 ${result.p95.toFixed(1)} ms`);
    }
  }

  const failures = failuresOf(context);

  if (options.json) {
    console.log(
      JSON.stringify(
        {
          baseUrl: context.baseUrl,
          account: context.email,
          results: context.results,
          failures,
        },
        null,
        2,
      ),
    );
  } else {
    printHuman(context);
  }

  if (failures.length > 0) {
    console.error('the load run missed its targets:');

    for (const failure of failures) {
      console.error(`  ${failure}`);
    }

    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`load: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
