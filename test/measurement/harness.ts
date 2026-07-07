import '../support/network-guard';

import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus, release, totalmem, type } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import request from 'supertest';
import type { Server } from 'node:http';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { UserRepository } from '../../src/capabilities/auth/accounts/user.repository';
import { PasswordService } from '../../src/capabilities/auth/password/password.service';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';
import { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import { toAiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import type { AiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import { loadConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { createApplication } from '../support/application';
import { truncateTestDatabase } from '../support/database';
import { PROVIDER_DOUBLE } from '../support/provider-testing.module';
import { applyTestEnvironment } from '../support/example-environment';
import { repositoryRoot } from '../support/repository-root';
import { InstrumentedProvider } from './instrumented-provider';
import { maximum, median, ninetyFifth } from './percentile';

   
                           
  
                                                                               
                                                                           
                                                                        
                                                        
  
                                                                             
                                                                               
                                                                               
                                        
  
                                                                         
                                                                           
                      
   

const VALID_ANSWER = JSON.stringify({
  category: 'bug',
  priority: 'high',
  confidence: 0.95,
  reason: 'The measurement double answers every classification the same way.',
  suggestedLabels: ['measurement'],
});

const OWNED_TASKS = 10_000;

const WRITE_BATCH = 500;

const LISTING_REQUESTS = 200;

const DEFAULT_PAGE_SIZE = 20;

const MAXIMUM_PAGE_SIZE = 100;

const CLASSIFICATION_REQUESTS = 15;

const BURST_MARGIN = 4;

const PROVIDER_BAND_MS: readonly [number, number] = [1300, 2700];

const MEASUREMENT_PASSWORD = 'a-long-enough-password';

const PROVIDER_VARIABLES = ['OPENAI_BASE_URL', 'OPENAI_API_KEY', 'OPENAI_MODEL', 'OPENAI_REASONING_EFFORT'];

class Failures {
  private readonly messages: string[] = [];

  add(message: string): void {
    this.messages.push(message);
  }

  all(): readonly string[] {
    return [...this.messages];
  }
}

interface MeasurementAccount {
  readonly id: string;
  readonly authorization: string;
}

export interface LatencySummary {
  readonly samples: number;
  readonly medianMs: number;
  readonly p95Ms: number;
  readonly maximumMs: number;
}

export interface ConcurrencyMeasurement {
  readonly ceiling: number;
  readonly burstSize: number;
  readonly observedMaximum: number;
  readonly providerCalls: number;
  readonly responsesAnswered: number;
}

export interface ListingPage {
  readonly pageSize: number;
  readonly ownedTasks: number;
  readonly largestPage: number;
  readonly reportedTotal: number;
  readonly latency: LatencySummary;
}

export interface ListingMeasurement {
  readonly ownedTasks: number;
  readonly baselineStatus: number;
  readonly baselineItems: number;
  readonly baselineTotal: number;
  readonly pages: readonly ListingPage[];
}

export interface ClassificationMeasurement {
  readonly responsesAnswered: number;
  readonly providerCalls: number;
  readonly latency: LatencySummary;
}

export interface BudgetComparison {
  readonly measuredP95Ms: number;
  readonly providerBandMs: readonly [number, number];
  readonly projectedMs: number;
  readonly budgetMs: number;
  readonly withinBudget: boolean;
}

export interface MeasurementEnvironment {
  readonly machine: string;
  readonly cores: number;
  readonly memory: string;
  readonly operatingSystem: string;
  readonly node: string;
  readonly postgres: string;
}

export interface MeasurementConfiguration {
  readonly maxConcurrency: number;
  readonly totalTimeoutMs: number;
  readonly maxOutputTokens: number;
  readonly rateLimitPerMinute: number;
  readonly databaseHost: string;
  readonly databasePort: number;
  readonly databaseName: string;
  readonly databaseUser: string;
}

export interface MeasurementReport {
  readonly recordedAt: string;
  readonly environment: MeasurementEnvironment;
  readonly configuration: MeasurementConfiguration;
  readonly concurrency: ConcurrencyMeasurement;
  readonly listing: ListingMeasurement;
  readonly classification: ClassificationMeasurement;
  readonly budget: BudgetComparison;
  readonly failures: readonly string[];
}

export interface MeasurementOptions {
  readonly reportDirectory?: string;
}

export interface MeasurementResult {
  readonly exitCode: number;
  readonly lines: readonly string[];
  readonly report: MeasurementReport | null;
  readonly reportPath: string | null;
}

function removeProviderVariables(): void {
  for (const name of PROVIDER_VARIABLES) {
    delete process.env[name];
  }
}

function summarise(samples: readonly number[]): LatencySummary {
  return {
    samples: samples.length,
    medianMs: median(samples),
    p95Ms: ninetyFifth(samples),
    maximumMs: maximum(samples),
  };
}

function isValidClassification(body: unknown): boolean {
  if (typeof body !== 'object' || body === null) {
    return false;
  }

  const classification = (body as Record<string, unknown>)['classification'];

  if (typeof classification !== 'object' || classification === null) {
    return false;
  }

  const answer = classification as Record<string, unknown>;
  const category = answer['category'];
  const priority = answer['priority'];
  const confidence = answer['confidence'];
  const reason = answer['reason'];
  const labels = answer['suggestedLabels'];

  return (
    answer['status'] === 'success' &&
    typeof category === 'string' &&
    (TASK_CATEGORIES as readonly string[]).includes(category) &&
    typeof priority === 'string' &&
    (TASK_PRIORITIES as readonly string[]).includes(priority) &&
    typeof confidence === 'number' &&
    confidence >= 0 &&
    confidence <= 1 &&
    typeof reason === 'string' &&
    reason.length > 0 &&
    Array.isArray(labels) &&
    labels.every((label) => typeof label === 'string')
  );
}

function readPage(body: unknown): { items: readonly unknown[]; total: number } | null {
  if (typeof body !== 'object' || body === null) {
    return null;
  }

  const record = body as Record<string, unknown>;
  const items = record['items'];
  const total = record['total'];

  if (!Array.isArray(items) || typeof total !== 'number') {
    return null;
  }

  return { items, total };
}

async function createMeasurementAccount(
  server: Server,
  users: UserRepository,
  passwords: PasswordService,
  email: string,
): Promise<MeasurementAccount> {
  const hash = await passwords.hash(MEASUREMENT_PASSWORD);
  const account = await users.insert(email, hash);
  const login = await request(server).post('/api/v1/auth/login').send({ email, password: MEASUREMENT_PASSWORD });

  if (login.status !== 200) {
    throw new Error(`the account "${email}" could not log in; the service answered ${login.status}`);
  }

  const token = (login.body as { accessToken?: unknown })['accessToken'];

  if (typeof token !== 'string') {
    throw new Error(`the login of "${email}" answered without a token`);
  }

  return { id: account.id, authorization: `Bearer ${token}` };
}

   
                               
  
                                                                               
                                                                           
                                                    
   
async function measureConcurrency(
  server: Server,
  provider: InstrumentedProvider,
  tasks: TaskRepository,
  account: MeasurementAccount,
  ceiling: number,
  failures: Failures,
): Promise<ConcurrencyMeasurement> {
  const burstSize = ceiling + BURST_MARGIN;
  const identifiers: string[] = [];

  for (let index = 0; index < burstSize; index += 1) {
    const task = await tasks.insert({
      ownerId: account.id,
      title: `concurrency burst task ${index}`,
      now: new Date(),
    });

    identifiers.push(task.id);
  }

  for (let index = 0; index < burstSize; index += 1) {
    PROVIDER_DOUBLE.scriptResult({ text: VALID_ANSWER, usage: { inputTokens: 10, outputTokens: 5 } });
  }

  const pending = Promise.all(
    identifiers.map((id) =>
      request(server).post(`/api/v1/tasks/${id}/classify`).set('authorization', account.authorization),
    ),
  );

  try {
    await provider.whenInFlight(ceiling);
    await provider.settle();
  } catch (error) {
    failures.add(
      `the provider was never asked for ${ceiling} concurrent calls: ${error instanceof Error ? error.message : String(error)}`,
    );
  } finally {
    provider.release();
  }

  const responses = await pending;
  let answered = 0;

  for (const response of responses) {
    if (response.status !== 200) {
      failures.add(`a classification of the burst answered ${response.status} instead of 200`);
      continue;
    }

    if (!isValidClassification(response.body)) {
      failures.add('a classification of the burst answered 200 with a body that is not a schema-valid classification');
      continue;
    }

    answered += 1;
  }

  const observed = provider.peak;

  if (observed > ceiling) {
    failures.add(
      `the observed maximum of ${observed} concurrent provider calls is above the configured ceiling of ${ceiling}`,
    );
  }

  if (observed !== ceiling) {
    failures.add(
      `the observed maximum of concurrent provider calls was ${observed}; the configured ceiling is ${ceiling}`,
    );
  }

  if (provider.calls !== burstSize) {
    failures.add(
      `the provider was asked for ${provider.calls} calls; the burst of ${burstSize} classifications asks for ${burstSize}`,
    );
  }

  return {
    ceiling,
    burstSize,
    observedMaximum: observed,
    providerCalls: provider.calls,
    responsesAnswered: answered,
  };
}

async function measureListing(
  server: Server,
  tasks: TaskRepository,
  dataSource: DataSource,
  account: MeasurementAccount,
  failures: Failures,
): Promise<ListingMeasurement> {
  const baseline = await request(server).get('/api/v1/tasks').set('authorization', account.authorization);
  const baselinePage = readPage(baseline.body);

  if (baseline.status !== 200 || baselinePage === null) {
    failures.add(
      `the listing of an account that owns no tasks answered ${baseline.status} instead of 200 with an empty page`,
    );
  }

  for (let start = 0; start < OWNED_TASKS; start += WRITE_BATCH) {
    const end = Math.min(start + WRITE_BATCH, OWNED_TASKS);

    await dataSource.transaction(async (manager: EntityManager) => {
      for (let index = start; index < end; index += 1) {
        await tasks.insert(
          {
            ownerId: account.id,
            title: `listing task ${index}`,
            description: 'A row the listing measurement wrote.',
            now: new Date(),
          },
          manager,
        );
      }
    });
  }

  const pages: ListingPage[] = [];

  for (const pageSize of [DEFAULT_PAGE_SIZE, MAXIMUM_PAGE_SIZE]) {
    const samples: number[] = [];
    let largestPage = 0;
    let reportedTotal = 0;

    for (let index = 0; index < LISTING_REQUESTS; index += 1) {
      const pending = request(server).get('/api/v1/tasks');

      pending.set('authorization', account.authorization);

      if (pageSize !== DEFAULT_PAGE_SIZE) {
        pending.query({ pageSize: String(pageSize) });
      }

      const started = performance.now();
      const response = await pending;

      samples.push(performance.now() - started);

      if (response.status !== 200) {
        failures.add(`a listing at the page size of ${pageSize} answered ${response.status} instead of 200`);
        continue;
      }

      const page = readPage(response.body);

      if (page === null) {
        failures.add(`a listing at the page size of ${pageSize} answered with a body that is not a page`);
        continue;
      }

      if (page.items.length > pageSize) {
        failures.add(`a listing at the page size of ${pageSize} returned ${page.items.length} items`);
      }

      if (page.total !== OWNED_TASKS) {
        failures.add(
          `a listing at the page size of ${pageSize} reported the total ${page.total}; the account owns ${OWNED_TASKS} tasks`,
        );
      }

      largestPage = Math.max(largestPage, page.items.length);
      reportedTotal = page.total;
    }

    pages.push({
      pageSize,
      ownedTasks: OWNED_TASKS,
      largestPage,
      reportedTotal,
      latency: summarise(samples),
    });
  }

  return {
    ownedTasks: OWNED_TASKS,
    baselineStatus: baseline.status,
    baselineItems: baselinePage === null ? -1 : baselinePage.items.length,
    baselineTotal: baselinePage === null ? -1 : baselinePage.total,
    pages,
  };
}

async function measureClassification(
  server: Server,
  provider: InstrumentedProvider,
  tasks: TaskRepository,
  account: MeasurementAccount,
  failures: Failures,
): Promise<ClassificationMeasurement> {
  const identifiers: string[] = [];

  for (let index = 0; index < CLASSIFICATION_REQUESTS; index += 1) {
    const task = await tasks.insert({
      ownerId: account.id,
      title: `classification task ${index}`,
      now: new Date(),
    });

    identifiers.push(task.id);
  }

  for (let index = 0; index < CLASSIFICATION_REQUESTS; index += 1) {
    PROVIDER_DOUBLE.scriptResult({ text: VALID_ANSWER, usage: { inputTokens: 10, outputTokens: 5 } });
  }

  const before = provider.calls;
  const samples: number[] = [];
  let answered = 0;

  for (const id of identifiers) {
    const started = performance.now();
    const response = await request(server)
      .post(`/api/v1/tasks/${id}/classify`)
      .set('authorization', account.authorization);

    samples.push(performance.now() - started);

    if (response.status !== 200) {
      failures.add(`a classification answered ${response.status} instead of 200`);
      continue;
    }

    if (!isValidClassification(response.body)) {
      failures.add('a classification answered 200 with a body that is not a schema-valid classification');
      continue;
    }

    answered += 1;
  }

  const calls = provider.calls - before;

  if (calls !== CLASSIFICATION_REQUESTS) {
    failures.add(
      `the provider was asked for ${calls} calls; the ${CLASSIFICATION_REQUESTS} classifications ask for ${CLASSIFICATION_REQUESTS}`,
    );
  }

  return {
    responsesAnswered: answered,
    providerCalls: calls,
    latency: summarise(samples),
  };
}

function describeEnvironment(postgresVersion: string): MeasurementEnvironment {
  const processors = cpus();

  return {
    machine: processors[0]?.model ?? 'an unknown processor',
    cores: processors.length,
    memory: `${(totalmem() / 1024 ** 3).toFixed(1)} GiB`,
    operatingSystem: `${type()} ${release()}`,
    node: process.version,
    postgres: postgresVersion,
  };
}

function fileTimestamp(moment: Date): string {
  return moment.toISOString().replace(/[:.]/g, '-');
}

function summaryLines(report: MeasurementReport, reportPath: string): string[] {
  const pages = report.listing.pages
    .map(
      (page) =>
        `  page size ${String(page.pageSize).padStart(3)}  median ${page.latency.medianMs.toFixed(2)} ms  p95 ${page.latency.p95Ms.toFixed(2)} ms  maximum ${page.latency.maximumMs.toFixed(2)} ms  largest page ${page.largestPage}  total ${page.reportedTotal}`,
    )
    .join('\n');

  return [
    'Strata performance observations',
    `  recorded at   ${report.recordedAt}`,
    `  machine       ${report.environment.machine} (${report.environment.cores} cores, ${report.environment.memory})`,
    `  operating     ${report.environment.operatingSystem}`,
    `  node          ${report.environment.node}`,
    `  postgresql    ${report.environment.postgres}`,
    `  configuration AI_MAX_CONCURRENCY=${report.configuration.maxConcurrency} AI_TOTAL_TIMEOUT_MS=${report.configuration.totalTimeoutMs} AI_MAX_OUTPUT_TOKENS=${report.configuration.maxOutputTokens} AI_RATE_LIMIT_PER_MINUTE=${report.configuration.rateLimitPerMinute}`,
    `  report        ${reportPath}`,
    '',
    'Concurrency ceiling',
    `  configured ceiling ${report.concurrency.ceiling}`,
    `  burst size         ${report.concurrency.burstSize}`,
    `  observed maximum   ${report.concurrency.observedMaximum}`,
    `  provider calls     ${report.concurrency.providerCalls}`,
    `  answered 200       ${report.concurrency.responsesAnswered}`,
    '',
    'Listing path',
    `  owned tasks ${report.listing.ownedTasks}`,
    pages,
    '',
    'Classification path',
    `  samples ${report.classification.latency.samples}  median ${report.classification.latency.medianMs.toFixed(2)} ms  p95 ${report.classification.latency.p95Ms.toFixed(2)} ms  maximum ${report.classification.latency.maximumMs.toFixed(2)} ms  provider calls ${report.classification.providerCalls}`,
    '',
    'Budget comparison',
    `  measured p95 ${report.budget.measuredP95Ms.toFixed(2)} ms  provider band ${report.budget.providerBandMs[0]} to ${report.budget.providerBandMs[1]} ms  projected ${report.budget.projectedMs.toFixed(0)} ms  budget ${report.budget.budgetMs} ms  ${report.budget.withinBudget ? 'within the budget' : 'beyond the budget'}`,
    '',
    'These are observations from one machine at one data volume. They are not commitments, guarantees or service-level objectives.',
  ];
}

export async function runMeasurement(options: MeasurementOptions = {}): Promise<MeasurementResult> {
  const failures = new Failures();

  applyTestEnvironment();
  removeProviderVariables();

  const configuration = loadConfiguration();
  const settings: AiSettings = { ...toAiSettings(configuration), enabled: true };

  try {
    await truncateTestDatabase();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    return {
      exitCode: 1,
      lines: [
        'the measurement could not start: the test database was not reachable',
        `  ${reason}`,
        '  the harness reads DATABASE_HOST, DATABASE_PORT, DATABASE_NAME, DATABASE_USER and DATABASE_PASSWORD',
        '  and writes only to the database named by TEST_DATABASE_NAME',
      ],
      report: null,
      reportPath: null,
    };
  }

  const provider = new InstrumentedProvider(PROVIDER_DOUBLE);
  const app = await createApplication([], { provider, aiSettings: settings });
  const server = app.getHttpServer();
  const dataSource = app.get(DataSource);
  const tasks = app.get(TaskRepository, { strict: false });
  const users = app.get(UserRepository, { strict: false });
  const passwords = app.get(PasswordService, { strict: false });

  let report: MeasurementReport;
  let reportPath: string;

  try {
    const unauthorised = await request(server).get('/api/v1/tasks');

    if (unauthorised.status !== 401) {
      failures.add(`a listing request without an Authorization header answered ${unauthorised.status} instead of 401`);
    } else if ((unauthorised.body as { code?: unknown })['code'] !== 'unauthorized') {
      failures.add('a listing request without an Authorization header answered with a code other than "unauthorized"');
    }

    const concurrencyAccount = await createMeasurementAccount(
      server,
      users,
      passwords,
      'measurement-concurrency@example.com',
    );
    const concurrency = await measureConcurrency(
      server,
      provider,
      tasks,
      concurrencyAccount,
      settings.maxConcurrency,
      failures,
    );

    const listingAccount = await createMeasurementAccount(server, users, passwords, 'measurement-listing@example.com');
    const listing = await measureListing(server, tasks, dataSource, listingAccount, failures);

    const classificationAccount = await createMeasurementAccount(
      server,
      users,
      passwords,
      'measurement-classification@example.com',
    );
    const classification = await measureClassification(server, provider, tasks, classificationAccount, failures);

    const projectedMs = classification.latency.p95Ms + PROVIDER_BAND_MS[1];
    const withinBudget = projectedMs <= settings.totalTimeoutMs;

    if (!withinBudget) {
      failures.add(
        `the projected end-to-end figure of ${projectedMs.toFixed(0)} ms is beyond the configured budget of ${settings.totalTimeoutMs} ms`,
      );
    }

    await truncateTestDatabase();

    const counts = await countRows(dataSource);

    if (counts.users !== 0 || counts.tasks !== 0 || counts.aiClassifications !== 0) {
      failures.add(
        `the run left ${counts.users} accounts, ${counts.tasks} tasks and ${counts.aiClassifications} classifications behind`,
      );
    }

    const version = await dataSource.query<{ version: string }[]>('SELECT version()');
    const postgres = version[0]?.version ?? 'an unknown version';
    const moment = new Date();

    report = {
      recordedAt: moment.toISOString(),
      environment: describeEnvironment(postgres.split(' on ')[0] ?? postgres),
      configuration: {
        maxConcurrency: settings.maxConcurrency,
        totalTimeoutMs: settings.totalTimeoutMs,
        maxOutputTokens: settings.maxOutputTokens,
        rateLimitPerMinute: settings.rateLimitPerMinute,
        databaseHost: configuration.database.host,
        databasePort: configuration.database.port,
        databaseName: configuration.database.name,
        databaseUser: configuration.database.user,
      },
      concurrency,
      listing,
      classification,
      budget: {
        measuredP95Ms: classification.latency.p95Ms,
        providerBandMs: PROVIDER_BAND_MS,
        projectedMs,
        budgetMs: settings.totalTimeoutMs,
        withinBudget,
      },
      failures: failures.all(),
    };

    const reportDirectory = options.reportDirectory ?? join(repositoryRoot(), 'test', 'measurement', 'reports');

    mkdirSync(reportDirectory, { recursive: true });

    reportPath = join(reportDirectory, `performance-${fileTimestamp(moment)}.json`);

    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  } finally {
    await app.close();
  }

  const lines = summaryLines(report, reportPath);
  const all = failures.all();

  if (all.length > 0) {
    lines.push('');
    lines.push('The run found problems:');

    for (const failure of all) {
      lines.push(`  ${failure}`);
    }
  }

  return { exitCode: all.length === 0 ? 0 : 1, lines, report, reportPath };
}

async function countRows(dataSource: DataSource): Promise<{ users: number; tasks: number; aiClassifications: number }> {
  const rows = await dataSource.query<{ users: string; tasks: string; ai_classifications: string }[]>(
    'SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM tasks) AS tasks, (SELECT count(*) FROM ai_classifications) AS ai_classifications',
  );

  const row = rows[0];

  return {
    users: Number(row?.users ?? 0),
    tasks: Number(row?.tasks ?? 0),
    aiClassifications: Number(row?.ai_classifications ?? 0),
  };
}
