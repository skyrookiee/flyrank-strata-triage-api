import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import request from 'supertest';
import { Logger } from 'nestjs-pino';
import { PARAMS_PROVIDER_TOKEN } from 'nestjs-pino/params';
import { AppModule } from '../../src/app.module';
import { ProviderAdapter } from '../../src/capabilities/ai-triage/provider/provider-adapter';
import { PROVIDER_PORT } from '../../src/capabilities/ai-triage/provider/provider-port';
import type {
  ProviderPort,
  ProviderRequest,
  ProviderResult,
} from '../../src/capabilities/ai-triage/provider/provider-port';
import { validateClassification } from '../../src/capabilities/ai-triage/response/classification-validator';
import { toAiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import { loadConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { buildLoggerOptions } from '../../src/capabilities/service-runtime/logging/logging-options';
import { API_PREFIX } from '../../src/capabilities/service-runtime/service-identity';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';
import { createAccount } from '../support/account';
import { truncateTestDatabase } from '../support/database';
import { applyLiveEnvironment } from '../support/live-environment';
import { repositoryRoot } from '../support/repository-root';
import { classifyLiveOutcome, serialiseLiveReport } from './live-report';
import type { LiveAttempt, LiveClassification, LiveReport, LiveTask } from './live-report';

const REQUIRED_PROVIDER_VARIABLES = ['OPENAI_BASE_URL', 'OPENAI_API_KEY', 'OPENAI_MODEL'] as const;

const TASK_TITLE = 'Checkout returns 500 on empty cart';
const TASK_DESCRIPTION = 'Reproduced on staging after the Friday payment deploy.';

const SUCCESSFUL_STATUSES = ['success', 'repaired'];

class RecordingProvider implements ProviderPort {
  readonly answers: string[] = [];

  constructor(private readonly provider: ProviderPort) {}

  async complete(request: ProviderRequest): Promise<ProviderResult> {
    const result = await this.provider.complete(request);

    this.answers.push(result.text);

    return result;
  }
}

export interface LiveRunOptions {
  readonly reportDirectory?: string;
}

export interface LiveRunResult {
  readonly exitCode: number;
  readonly lines: readonly string[];
  readonly report: LiveReport | null;
  readonly reportPath: string | null;
}

function fileTimestamp(moment: Date): string {
  return moment.toISOString().replace(/[:.]/g, '-');
}

function valueOf(name: string): string | null {
  const value = process.env[name];

  return value === undefined || value.length === 0 ? null : value;
}

function readBody(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
}

function readRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readString(record: Record<string, unknown>, member: string): string | null {
  const value = record[member];

  return typeof value === 'string' ? value : null;
}

function readClassification(body: unknown): LiveClassification | null {
  const answer = readRecord(readBody(body)['classification']);

  if (answer === null) {
    return null;
  }

  const labels = answer['suggestedLabels'];

  return {
    category: readString(answer, 'category') ?? '',
    priority: readString(answer, 'priority') ?? '',
    confidence: typeof answer['confidence'] === 'number' ? answer['confidence'] : Number.NaN,
    reason: readString(answer, 'reason') ?? '',
    suggestedLabels: Array.isArray(labels) ? labels.filter((label): label is string => typeof label === 'string') : [],
    status: readString(answer, 'status') ?? '',
  };
}

function firstAttempt(history: unknown): Record<string, unknown> | null {
  const items = readBody(history)['items'];

  if (!Array.isArray(items) || items.length === 0) {
    return null;
  }

  return readRecord(items[0]);
}

function readAttempt(history: unknown): LiveAttempt | null {
  const attempt = firstAttempt(history);

  if (attempt === null) {
    return null;
  }

  return {
    status: readString(attempt, 'status') ?? '',
    repairCount: typeof attempt['repairCount'] === 'number' ? attempt['repairCount'] : 0,
    inputTokens: typeof attempt['inputTokens'] === 'number' ? attempt['inputTokens'] : null,
    outputTokens: typeof attempt['outputTokens'] === 'number' ? attempt['outputTokens'] : null,
    durationMs: typeof attempt['durationMs'] === 'number' ? attempt['durationMs'] : null,
  };
}

function readTask(body: unknown): LiveTask | null {
  const task = readRecord(readBody(body)['task']);

  if (task === null) {
    return null;
  }

  return {
    id: readString(task, 'id') ?? '',
    category: readString(task, 'category'),
    priority: readString(task, 'priority'),
  };
}

function readTaskFields(body: unknown): LiveTask | null {
  const task = readRecord(body);

  if (task === null) {
    return null;
  }

  return {
    id: readString(task, 'id') ?? '',
    category: readString(task, 'category'),
    priority: readString(task, 'priority'),
  };
}

function readRetryAfter(headers: Record<string, string | string[] | undefined>): number | null {
  const header = headers['retry-after'];

  if (typeof header === 'string') {
    return Number(header);
  }

  if (Array.isArray(header) && typeof header[0] === 'string') {
    return Number(header[0]);
  }

  return null;
}

export async function runLiveCheck(options: LiveRunOptions = {}): Promise<LiveRunResult> {
  if (process.env['LIVE_PROVIDER_TESTS'] !== '1') {
    return {
      exitCode: 0,
      lines: ['skipped: LIVE_PROVIDER_TESTS is not set to 1'],
      report: null,
      reportPath: null,
    };
  }

  applyLiveEnvironment();

  const missing = REQUIRED_PROVIDER_VARIABLES.filter((name) => valueOf(name) === null);

  if (missing.length > 0) {
    return {
      exitCode: 1,
      lines: [
        `the live check cannot start: ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} absent or empty`,
        '  the values are never printed; set them in the environment file the command loads',
      ],
      report: null,
      reportPath: null,
    };
  }

  const switchValue = process.env['AI_ENABLED'] ?? 'true';

  if (switchValue !== 'true') {
    return {
      exitCode: 1,
      lines: [
        `the live check cannot start: AI_ENABLED is "${switchValue}" and not "true"`,
        '  a disabled capability makes no provider call, so the check would prove nothing',
      ],
      report: null,
      reportPath: null,
    };
  }

  const configuration = loadConfiguration();

  try {
    await truncateTestDatabase();
  } catch (error) {
    return {
      exitCode: 1,
      lines: [
        'the live check cannot start: the test database was not reachable',
        `  ${error instanceof Error ? error.message : String(error)}`,
        '  the check reads DATABASE_HOST, DATABASE_PORT, DATABASE_NAME, DATABASE_USER and DATABASE_PASSWORD',
      ],
      report: null,
      reportPath: null,
    };
  }

  const logLines: string[] = [];
  const bodies: string[] = [];
  const failures: string[] = [];
  const provider = new RecordingProvider(new ProviderAdapter(toAiSettings(configuration)));

  const builder = Test.createTestingModule({ imports: [AppModule] });

  builder.overrideProvider(PROVIDER_PORT).useValue(provider);
  builder.overrideProvider(PARAMS_PROVIDER_TOKEN).useValue({
    pinoHttp: {
      ...buildLoggerOptions(configuration),
      autoLogging: { ignore: () => true },
      stream: {
        write: (line: string): void => {
          logLines.push(line);
        },
      },
    },
  });

  const testingModule = await builder.compile();
  const app: INestApplication = testingModule.createNestApplication({ bodyParser: false });

  app.setGlobalPrefix(API_PREFIX);
  await app.init();
  app.useLogger(app.get(Logger));

  const server: Server = app.getHttpServer();
  const email = `live-smoke-${Date.now()}@example.com`;
  const setupProblems: string[] = [];
  let report: LiveReport | null = null;
  let reportPath: string | null = null;

  try {
    const account = await createAccount(server, email);

    if (account.registrationStatus !== 201) {
      setupProblems.push(`the account was answered ${account.registrationStatus} by the registration route`);
    }

    if (account.loginStatus !== 200) {
      setupProblems.push(`the account was answered ${account.loginStatus} by the login route`);
    }

    if (setupProblems.length === 0) {
      const created = await request(server)
        .post('/api/v1/tasks')
        .set('authorization', account.authorization)
        .send({ title: TASK_TITLE, description: TASK_DESCRIPTION });

      bodies.push(created.text);

      if (created.status !== 201) {
        setupProblems.push(`the task was answered ${created.status} by the create route`);
      }

      const taskId = readString(readBody(created.body), 'id') ?? '';

      const classified = await request(server)
        .post(`/api/v1/tasks/${taskId}/classify`)
        .set('authorization', account.authorization)
        .send({});

      bodies.push(classified.text);

      const history = await request(server)
        .get(`/api/v1/tasks/${taskId}/classifications`)
        .set('authorization', account.authorization);

      bodies.push(history.text);

      const task = await request(server).get(`/api/v1/tasks/${taskId}`).set('authorization', account.authorization);

      bodies.push(task.text);

      const unauthorised = await request(server).get(`/api/v1/tasks/${taskId}/classifications`);

      if (unauthorised.status !== 401) {
        failures.push(`the history read without a credential was answered ${unauthorised.status} instead of 401`);
      }

      const attempt = readAttempt(history.body);
      const recorded = firstAttempt(history.body);
      const reading = classifyLiveOutcome({
        status: classified.status,
        code: readString(readBody(classified.body), 'code'),
        failureReason: recorded === null ? null : readString(recorded, 'failureReason'),
        retryAfterSeconds: readRetryAfter(classified.headers),
      });

      const classification = readClassification(classified.body);
      const appliedTask = readTask(classified.body);
      const readBackTask = readTaskFields(task.body);

      if (reading.outcome === 'success') {
        if (classification === null) {
          failures.push('the classification was answered 200 without a classification');
        } else {
          const schemaFailures = validateClassification(
            {
              category: classification.category,
              priority: classification.priority,
              confidence: classification.confidence,
              reason: classification.reason,
              suggestedLabels: classification.suggestedLabels,
            },
            { categories: TASK_CATEGORIES, priorities: TASK_PRIORITIES },
          );

          for (const failure of schemaFailures) {
            failures.push(`the classification's ${failure.field} ${failure.rule}`);
          }

          if (!SUCCESSFUL_STATUSES.includes(classification.status)) {
            failures.push(`the classification's status was "${classification.status}" and not "success" or "repaired"`);
          }
        }

        if (appliedTask === null) {
          failures.push('the classification was not applied to a task');
        } else if (classification !== null) {
          if (appliedTask.category !== classification.category) {
            failures.push('the applied task carries a different category than the classification');
          }

          if (appliedTask.priority !== classification.priority) {
            failures.push('the applied task carries a different priority than the classification');
          }
        }

        if (readBackTask === null) {
          failures.push('the task could not be read back');
        } else if (classification !== null) {
          if (readBackTask.category !== classification.category) {
            failures.push('the task read back carries a different category than the classification');
          }

          if (readBackTask.priority !== classification.priority) {
            failures.push('the task read back carries a different priority than the classification');
          }
        }

        if (attempt === null) {
          failures.push('the classification history holds no attempt');
        } else {
          if (attempt.status !== classification?.status) {
            failures.push('the recorded attempt carries a different status than the classification');
          }

          const recordedModel = recorded === null ? null : readString(recorded, 'model');

          if (recordedModel !== configuration.aiProvider.model) {
            failures.push(`the recorded attempt names the model "${recordedModel}" and not the configured one`);
          }

          if (recorded === null || readString(recorded, 'promptVersion') === null) {
            failures.push('the recorded attempt carries no prompt version');
          }

          if (attempt.inputTokens === null || attempt.outputTokens === null || attempt.durationMs === null) {
            failures.push('the recorded attempt carries no token counts or no elapsed time');
          }
        }
      }

      if (reading.outcome === 'invalid_output') {
        console.log('the provider answered with something the closed schema does not permit:');

        for (const answer of provider.answers) {
          console.log(answer);
        }
      }

      report = {
        ranAt: new Date().toISOString(),
        model: configuration.aiProvider.model ?? 'an unconfigured model',
        promptVersion: recorded === null ? null : readString(recorded, 'promptVersion'),
        outcome: reading.outcome,
        diagnostics: reading.diagnostics,
        classification,
        attempt,
        task: appliedTask ?? readBackTask,
      };

      const serialised = serialiseLiveReport(report);
      const credential = configuration.aiProvider.apiKey;
      const secrets = [credential, account.token, `Bearer ${account.token}`].filter(
        (secret): secret is string => secret !== undefined && secret.length > 0,
      );

      for (const secret of secrets) {
        if (serialised.includes(secret)) {
          setupProblems.push('the report carries a secret value, so it was not written');
        }

        for (const body of bodies) {
          if (body.includes(secret)) {
            failures.push('a secret value reached a response body');
          }
        }
      }

      const log = logLines.join('');

      for (const secret of secrets) {
        if (log.includes(secret)) {
          failures.push('a secret value reached the log');
        }
      }

      if (log.includes('Bearer ')) {
        failures.push('the authorization prefix reached the log');
      }

      if (setupProblems.length === 0) {
        const reportDirectory = options.reportDirectory ?? join(repositoryRoot(), 'test', 'live', 'reports');

        mkdirSync(reportDirectory, { recursive: true });

        reportPath = join(reportDirectory, `live-smoke-${fileTimestamp(new Date(report.ranAt))}.json`);

        writeFileSync(reportPath, serialised, 'utf8');
      }
    }
  } finally {
    await app.close();
    await truncateTestDatabase();
  }

  if (setupProblems.length > 0) {
    return {
      exitCode: 1,
      lines: ['the live check failed in its own setup:', ...setupProblems.map((problem) => `  ${problem}`)],
      report,
      reportPath,
    };
  }

  if (report === null) {
    return {
      exitCode: 1,
      lines: ['the live check produced no report'],
      report: null,
      reportPath: null,
    };
  }

  const lines = [
    `the live check ended with the outcome "${report.outcome}"`,
    `  model        ${report.model}`,
    `  prompt       ${report.promptVersion ?? 'none recorded'}`,
    `  diagnostics  ${report.diagnostics}`,
    `  report       ${reportPath ?? 'not written'}`,
  ];

  if (failures.length > 0) {
    lines.push('The run found problems:');

    for (const failure of failures) {
      lines.push(`  ${failure}`);
    }
  }

  const failed = failures.length > 0 || report.outcome !== 'success';

  return { exitCode: failed ? 1 : 0, lines, report, reportPath };
}
