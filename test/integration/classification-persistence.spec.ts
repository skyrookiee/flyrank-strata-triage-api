import type { DataSource } from 'typeorm';
import type { PinoLogger } from 'nestjs-pino';
import { RecordingLogger } from '../support/recording-logger';
import { AttemptStore } from '../../src/capabilities/ai-triage/attempts/attempt-store';
import { ClassificationOperation } from '../../src/capabilities/ai-triage/classification/classification-operation';
import type { ClassificationOutcome } from '../../src/capabilities/ai-triage/classification/classification-outcome';
import type { FailureClass } from '../../src/capabilities/ai-triage/classification/classification-outcome';
import { loadPromptAsset } from '../../src/capabilities/ai-triage/prompt/prompt-asset';
import type { Classification } from '../../src/capabilities/ai-triage/response/classification-validator';
import { ClassifyTaskCommand } from '../../src/capabilities/task-management/commands/classify-task.command';
import { ClassifyTaskHandler } from '../../src/capabilities/task-management/commands/classify-task.handler';
import { ClassificationApplication } from '../../src/capabilities/task-management/persistence/classification-application';
import { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import { ListTaskClassificationsHandler } from '../../src/capabilities/task-management/queries/list-task-classifications.handler';
import { ListTaskClassificationsQuery } from '../../src/capabilities/task-management/queries/list-task-classifications.query';
import type { Task } from '../../src/capabilities/task-management/domain/task';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';
import type { ServiceConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { toAiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import { RateLimiter } from '../../src/capabilities/ai-triage/limits/rate-limiter';
import {
  AiProviderUnavailableError,
  TaskNotFoundError,
} from '../../src/capabilities/service-runtime/errors/service-error';
import { buildTestDataSource } from '../support/database';
import { DeterministicProviderDouble } from '../support/deterministic-provider-double';

const TITLE = 'Checkout returns 500 on empty cart';
const DESCRIPTION = 'Reproduced on staging after the Friday payment deploy.';

const VALID_ANSWER = JSON.stringify({
  category: 'bug',
  priority: 'high',
  confidence: 0.97,
  reason: 'The cart totals endpoint returns a null total for zero-item carts.',
  suggestedLabels: ['payments', 'regression'],
});

interface AttemptRow {
  readonly id: string;
  readonly task_id: string;
  readonly status: string;
  readonly category: string | null;
  readonly priority: string | null;
  readonly confidence: string | null;
  readonly reason: string | null;
  readonly suggested_labels: string[];
  readonly failure_reason: string | null;
  readonly model: string;
  readonly prompt_version: string;
  readonly provider_request_id: string | null;
  readonly input_tokens: number | null;
  readonly output_tokens: number | null;
  readonly duration_ms: number | null;
  readonly repair_count: number;
  readonly created_at: Date;
}

interface StoredTaskRow {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: string;
  readonly priority: string | null;
  readonly category: string | null;
  readonly created_at: Date;
  readonly updated_at: Date;
}

function configuration(): ServiceConfiguration {
  return {
    process: {
      nodeEnv: 'test',
      port: 3000,
      logLevel: 'silent',
      shutdownGraceSeconds: 10,
    },
    database: {
      host: '127.0.0.1',
      port: 5432,
      name: 'strata_test',
      user: 'strata',
      password: 'a-test-password',
    },
    authentication: {
      jwtSecret: 'a-signing-secret-that-is-long-enough',
      jwtExpiresInSeconds: 900,
      refreshTokenExpiresInSeconds: 900,
      maxFailedAttempts: 5,
      failedAttemptWindowSeconds: 900,
    },
    aiProvider: {
      mode: 'remote',
      baseUrl: 'https://provider.example/v1',
      apiKey: 'a-provider-credential',
      model: 'a-model',
      reasoningEffort: 'medium',
    },
    aiCapability: {
      enabled: true,
      maxOutputTokens: 4000,
      maxInputTokens: 8000,
      attemptTimeoutMs: 10_000,
      totalTimeoutMs: 20_000,
      maxRetries: 2,
      maxConcurrency: 4,
      rateLimitPerMinute: 20,
    },
    transport: {
      maxRequestBodyBytes: 65_536,
      corsAllowedOrigins: [],
    },
    reporting: { storagePath: './.strata-reports', retentionDays: 90 },
    public: {
      baseUrl: 'http://localhost:3000',
    },

    mail: {
      enabled: false,
      host: '127.0.0.1',
      port: 1025,
      from: 'strata@example.com',
      secure: false,
    },

    jobs: {
      workerEnabled: true,
      maintenanceIntervalMs: 3_600_000,
      pollIntervalMs: 0,
      leaseSeconds: 60,
      maxAttempts: 3,
      backoffBaseMs: 1000,
      backoffMaxMs: 60000,
      maxConcurrency: 1,
    },
  };
}

const RESULT: Classification = {
  category: 'bug',
  priority: 'high',
  confidence: 0.97,
  reason: 'The cart totals endpoint returns a null total for zero-item carts.',
  suggestedLabels: ['payments', 'regression'],
};

describe('the classification persistence', () => {
  let dataSource: DataSource;
  let tasks: TaskRepository;
  let attempts: AttemptStore;
  let application: ClassificationApplication;

  beforeAll(async () => {
    dataSource = buildTestDataSource();
    await dataSource.initialize();
    tasks = new TaskRepository(dataSource);
    attempts = new AttemptStore(dataSource);
    application = new ClassificationApplication(tasks, attempts);
  });

  afterAll(async () => {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  async function anAccount(email: string): Promise<string> {
    const rows = await dataSource.query<{ id: string }[]>(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      [email, 'hash'],
    );

    return rows[0]!.id;
  }

  async function aTask(ownerId: string, title = 'Original', description = 'A body'): Promise<Task> {
    return tasks.insert({ ownerId, title, description, now: new Date() });
  }

  async function aStoredTask(id: string): Promise<StoredTaskRow> {
    const rows = await dataSource.query<StoredTaskRow[]>(
      'SELECT id, title, description, status, priority, category, created_at, updated_at FROM tasks WHERE id = $1',
      [id],
    );

    return rows[0]!;
  }

  async function anAttemptRow(taskId: string): Promise<AttemptRow | undefined> {
    const rows = await dataSource.query<AttemptRow[]>('SELECT * FROM ai_classifications WHERE task_id = $1', [taskId]);

    return rows[0];
  }

  async function countAttempts(taskId: string): Promise<number> {
    const rows = await dataSource.query<{ count: string }[]>(
      'SELECT count(*) FROM ai_classifications WHERE task_id = $1',
      [taskId],
    );

    return Number(rows[0]?.count ?? 0);
  }

  async function apply(
    ownerId: string,
    task: Task,
    outcome: ClassificationOutcome,
  ): Promise<{ attempt: { id: string }; task: Task }> {
    return dataSource.transaction((manager) => application.apply(ownerId, task, outcome, new Date(), manager));
  }

  function aSuccessOutcome(promptVersion = 'a-prompt-version'): ClassificationOutcome {
    return {
      status: 'success',
      result: RESULT,
      model: 'a-model',
      promptVersion,
      inputTokens: 120,
      outputTokens: 40,
      durationMs: 412,
      repairCount: 0,
      providerRequestId: 'provider-request-1',
    };
  }

  function aSuccessOutcomeWith(result: Classification): ClassificationOutcome {
    return {
      status: 'success',
      result,
      model: 'a-model',
      promptVersion: 'a-prompt-version',
      inputTokens: 120,
      outputTokens: 40,
      durationMs: 412,
      repairCount: 0,
      providerRequestId: 'provider-request-1',
    };
  }

  function aSuccessOutcomeWithoutMeasurements(): ClassificationOutcome {
    return {
      status: 'success',
      result: RESULT,
      model: 'a-model',
      promptVersion: 'a-prompt-version',
      durationMs: 412,
      repairCount: 0,
    };
  }

  function aRepairedOutcome(): ClassificationOutcome {
    return {
      status: 'repaired',
      result: RESULT,
      model: 'a-model',
      promptVersion: 'a-prompt-version',
      inputTokens: 120,
      outputTokens: 40,
      durationMs: 412,
      repairCount: 1,
      providerRequestId: 'provider-request-1',
    };
  }

  function aFailedOutcome(failureClass: FailureClass): ClassificationOutcome {
    return {
      status: 'failed',
      failureClass,
      model: 'a-model',
      promptVersion: 'a-prompt-version',
      durationMs: 412,
      repairCount: 0,
    };
  }

  describe('recording an attempt', () => {
    it('records the outcome, the cost and the provenance of a successful classification', async () => {
      const owner = await anAccount('attempt-success@example.com');
      const task = await aTask(owner);

      await apply(owner, task, aSuccessOutcome());
      const row = await anAttemptRow(task.id);

      expect(row?.status).toBe('success');
      expect(row?.model).toBe('a-model');
      expect(row?.prompt_version).toBe('a-prompt-version');
      expect(row?.input_tokens).toBe(120);
      expect(row?.output_tokens).toBe(40);
      expect(row?.duration_ms).toBe(412);
      expect(row?.repair_count).toBe(0);
      expect(row?.provider_request_id).toBe('provider-request-1');
      expect(row?.category).toBe('bug');
      expect(row?.priority).toBe('high');
      expect(Number(row?.confidence)).toBeCloseTo(0.97);
      expect(row?.reason).toBe('The cart totals endpoint returns a null total for zero-item carts.');
      expect(row?.suggested_labels).toEqual(['payments', 'regression']);
      expect(row?.failure_reason).toBeNull();
      expect(row?.created_at).toBeInstanceOf(Date);
    });

    it('records the prompt version the asset carries', async () => {
      const owner = await anAccount('attempt-version@example.com');
      const task = await aTask(owner);

      await apply(owner, task, aSuccessOutcome(loadPromptAsset().version));
      const row = await anAttemptRow(task.id);

      expect(row?.prompt_version).toBe(loadPromptAsset().version);
      expect(loadPromptAsset().version).toBe('strata-classify-task.v1');
    });

    it('records a repaired attempt with a repair count of one', async () => {
      const owner = await anAccount('attempt-repaired@example.com');
      const task = await aTask(owner);

      await apply(owner, task, aRepairedOutcome());
      const row = await anAttemptRow(task.id);

      expect(row?.status).toBe('repaired');
      expect(row?.repair_count).toBe(1);
      expect(row?.category).toBe('bug');
    });

    it('records a failed attempt with the failure reason and none of the result members', async () => {
      const owner = await anAccount('attempt-failed@example.com');
      const task = await aTask(owner);

      await apply(owner, task, aFailedOutcome('timeout'));
      const row = await anAttemptRow(task.id);

      expect(row?.status).toBe('failed');
      expect(row?.failure_reason).toBe('timeout');
      expect(row?.category).toBeNull();
      expect(row?.priority).toBeNull();
      expect(row?.confidence).toBeNull();
      expect(row?.reason).toBeNull();
      expect(row?.duration_ms).toBe(412);
      expect(row?.repair_count).toBe(0);
    });

    it('records a measurement that was never taken as absent', async () => {
      const owner = await anAccount('attempt-absent@example.com');
      const task = await aTask(owner);

      await apply(owner, task, aSuccessOutcomeWithoutMeasurements());
      const row = await anAttemptRow(task.id);

      expect(row?.input_tokens).toBeNull();
      expect(row?.output_tokens).toBeNull();
      expect(row?.provider_request_id).toBeNull();
    });

    it('refuses an insert that breaks the consistency rule', async () => {
      const owner = await anAccount('attempt-broken@example.com');
      const task = await aTask(owner);

      await expect(
        dataSource.query(
          "INSERT INTO ai_classifications (task_id, status, model, prompt_version) VALUES ($1, 'success', 'a-model', 'a-version')",
          [task.id],
        ),
      ).rejects.toThrow(/ai_classifications_result_consistent/);
    });

    it('refuses a category outside the permitted set', async () => {
      const owner = await anAccount('attempt-enumeration@example.com');
      const task = await aTask(owner);

      await expect(
        dataSource.query(
          "INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version) VALUES ($1, 'success', 'ui-polish', 'high', 0.9, 'because', 'a-model', 'a-version')",
          [task.id],
        ),
      ).rejects.toThrow(/task_category/);
    });

    it('refuses a confidence outside the range', async () => {
      const owner = await anAccount('attempt-confidence@example.com');
      const task = await aTask(owner);

      await expect(
        dataSource.query(
          "INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version) VALUES ($1, 'success', 'bug', 'high', 1.5, 'because', 'a-model', 'a-version')",
          [task.id],
        ),
      ).rejects.toThrow(/ai_classifications_result_consistent/);
    });

    it('holds no copy of the provider’s answer or of the provider’s request', async () => {
      const owner = await anAccount('attempt-text@example.com');
      const task = await aTask(owner, TITLE, DESCRIPTION);
      const double = new DeterministicProviderDouble();
      double.scriptResult({
        text: VALID_ANSWER,
        requestId: 'provider-request-1',
        usage: { inputTokens: 120, outputTokens: 40 },
      });
      const operation = new ClassificationOperation(double, loadPromptAsset(), toAiSettings(configuration()));
      const outcome = await operation.classify({
        title: TITLE,
        description: DESCRIPTION,
        permitted: { categories: TASK_CATEGORIES, priorities: TASK_PRIORITIES },
      });

      await apply(owner, task, outcome);
      const rows = await dataSource.query<Record<string, unknown>[]>('SELECT * FROM ai_classifications');
      const stored = JSON.stringify(rows);

      expect(stored).not.toContain(VALID_ANSWER);
      expect(stored).not.toContain(TITLE);
      expect(stored).not.toContain(DESCRIPTION);
      expect(stored).not.toContain('authorization');
      expect(stored).not.toContain('Bearer');
      expect(stored).not.toContain('a-provider-credential');
    });
  });

  describe('applying a classification to the task', () => {
    it('changes the category and the priority and leaves the rest of the task alone', async () => {
      const owner = await anAccount('apply@example.com');
      const task = await aTask(owner);

      await new Promise((resolve) => setTimeout(resolve, 5));
      await apply(owner, task, aSuccessOutcome());
      const row = await aStoredTask(task.id);

      expect(row.category).toBe('bug');
      expect(row.priority).toBe('high');
      expect(row.title).toBe('Original');
      expect(row.description).toBe('A body');
      expect(row.status).toBe('open');
      expect(row.created_at.getTime()).toBe(task.createdAt.getTime());
      expect(row.updated_at.getTime()).toBeGreaterThan(task.updatedAt.getTime());
    });

    it('sets the category of a task that had none', async () => {
      const owner = await anAccount('apply-null-category@example.com');
      const task = await aTask(owner);

      await apply(owner, task, aSuccessOutcome());
      const row = await aStoredTask(task.id);

      expect(row.category).toBe('bug');
      expect(row.priority).toBe('high');
    });

    it('stores a confidence of 0.4 as it stores one of 0.99', async () => {
      const owner = await anAccount('apply-confidence@example.com');
      const task = await aTask(owner);

      await apply(
        owner,
        task,
        aSuccessOutcomeWith({
          category: 'bug',
          priority: 'high',
          confidence: 0.4,
          reason: 'because',
          suggestedLabels: [],
        }),
      );
      const row = await anAttemptRow(task.id);

      expect(Number(row?.confidence)).toBeCloseTo(0.4);
      expect(row?.status).toBe('success');
    });

    it('lets a later classification supersede an earlier one and keeps both in the history', async () => {
      const owner = await anAccount('apply-supersede@example.com');
      const task = await aTask(owner);

      await apply(owner, task, aSuccessOutcome());
      await apply(
        owner,
        task,
        aSuccessOutcomeWith({
          category: 'chore',
          priority: 'low',
          confidence: 0.5,
          reason: 'because',
          suggestedLabels: [],
        }),
      );
      const row = await aStoredTask(task.id);
      const history = await attempts.history(task.id);

      expect(row.category).toBe('chore');
      expect(row.priority).toBe('low');
      expect(history).toHaveLength(2);
      expect(history.map((attempt) => attempt.category)).toEqual(['chore', 'bug']);
    });

    it('changes nothing on the task when the classification failed', async () => {
      const owner = await anAccount('apply-failed@example.com');
      const task = await aTask(owner, 'Original', 'A body');

      await apply(owner, task, aFailedOutcome('unavailable'));
      const row = await aStoredTask(task.id);

      expect(row.category).toBeNull();
      expect(row.priority).toBeNull();
      expect(row.title).toBe('Original');
      expect(row.description).toBe('A body');
      expect(row.status).toBe('open');
      expect(row.updated_at.getTime()).toBe(task.updatedAt.getTime());
      expect(await countAttempts(task.id)).toBe(1);
    });

    it('keeps the category and the priority it had when the classification failed', async () => {
      const owner = await anAccount('apply-failed-keeps@example.com');
      const created = await tasks.insert({
        ownerId: owner,
        title: 'Original',
        category: 'research',
        priority: 'medium',
        now: new Date(),
      });

      await apply(owner, created, aFailedOutcome('unavailable'));
      const row = await aStoredTask(created.id);

      expect(row.category).toBe('research');
      expect(row.priority).toBe('medium');
    });

    it('writes nothing for a task the caller does not own and records no attempt', async () => {
      const owner = await anAccount('apply-owner@example.com');
      const other = await anAccount('apply-other@example.com');
      const task = await aTask(owner);

      await expect(
        dataSource.transaction((manager) => application.apply(other, task, aSuccessOutcome(), new Date(), manager)),
      ).rejects.toBeInstanceOf(TaskNotFoundError);

      const row = await aStoredTask(task.id);

      expect(row.category).toBeNull();
      expect(row.priority).toBeNull();
      expect(await countAttempts(task.id)).toBe(0);
    });

    it('leaves no attempt row behind when the task update fails', async () => {
      const owner = await anAccount('transaction@example.com');
      const other = await anAccount('transaction-other@example.com');
      const task = await aTask(owner);

      await expect(
        dataSource.transaction((manager) => application.apply(other, task, aSuccessOutcome(), new Date(), manager)),
      ).rejects.toBeInstanceOf(TaskNotFoundError);

      expect(await countAttempts(task.id)).toBe(0);
    });
  });

  describe('the command', () => {
    it('records the attempt and applies the result in one transaction', async () => {
      const owner = await anAccount('command@example.com');
      const task = await aTask(owner);
      const double = new DeterministicProviderDouble();
      double.scriptResult({
        text: VALID_ANSWER,
        requestId: 'provider-request-1',
        usage: { inputTokens: 120, outputTokens: 40 },
      });
      const operation = new ClassificationOperation(double, loadPromptAsset(), toAiSettings(configuration()));
      const handler = new ClassifyTaskHandler(
        tasks,
        operation,
        application,
        dataSource,
        new RateLimiter(20),
        new RecordingLogger() as unknown as PinoLogger,
      );

      const result = await handler.execute(new ClassifyTaskCommand(owner, task.id));
      const row = await aStoredTask(task.id);
      const attempt = await anAttemptRow(task.id);

      expect(result.task.category).toBe('bug');
      expect(result.task.priority).toBe('high');
      expect(row.category).toBe('bug');
      expect(row.priority).toBe('high');
      expect(attempt?.status).toBe('success');
      expect(attempt?.model).toBe('a-model');
      expect(attempt?.prompt_version).toBe(loadPromptAsset().version);
      expect(attempt?.input_tokens).toBe(120);
      expect(attempt?.output_tokens).toBe(40);
      expect(attempt?.repair_count).toBe(0);
    });

    it('records a classification that failed at the provider and leaves the task untouched', async () => {
      const owner = await anAccount('command-failed@example.com');
      const task = await aTask(owner);
      const double = new DeterministicProviderDouble();
      double.scriptUnavailable();
      const operation = new ClassificationOperation(double, loadPromptAsset(), toAiSettings(configuration()));
      const handler = new ClassifyTaskHandler(
        tasks,
        operation,
        application,
        dataSource,
        new RateLimiter(20),
        new RecordingLogger() as unknown as PinoLogger,
      );

      await expect(handler.execute(new ClassifyTaskCommand(owner, task.id))).rejects.toBeInstanceOf(
        AiProviderUnavailableError,
      );
      const row = await aStoredTask(task.id);
      const attempt = await anAttemptRow(task.id);

      expect(attempt?.status).toBe('failed');
      expect(attempt?.failure_reason).toBe('unavailable');
      expect(row.category).toBeNull();
      expect(row.priority).toBeNull();
    });
  });

  describe('the history', () => {
    it('reads the attempts newest first', async () => {
      const owner = await anAccount('history-order@example.com');
      const task = await aTask(owner);

      await apply(owner, task, aSuccessOutcome());
      await new Promise((resolve) => setTimeout(resolve, 5));
      await apply(
        owner,
        task,
        aSuccessOutcomeWith({
          category: 'chore',
          priority: 'low',
          confidence: 0.5,
          reason: 'because',
          suggestedLabels: [],
        }),
      );

      const history = await attempts.history(task.id);

      expect(history.map((attempt) => attempt.category)).toEqual(['chore', 'bug']);
    });

    it('orders two attempts that share a timestamp by the identifier', async () => {
      const owner = await anAccount('history-tie@example.com');
      const task = await aTask(owner);
      const createdAt = '2026-10-25T09:14:02.771Z';
      const inserted = await dataSource.query<{ id: string }[]>(
        "INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version, created_at) VALUES ($1, 'success', 'bug', 'high', 0.9, 'because', 'a-model', 'a-version', $2), ($1, 'success', 'chore', 'low', 0.9, 'because', 'a-model', 'a-version', $2) RETURNING id",
        [task.id, createdAt],
      );
      const identifiers = inserted.map((row) => row.id).sort();

      const history = await attempts.history(task.id);

      expect(history).toHaveLength(2);
      expect(history.map((attempt) => attempt.id)).toEqual(identifiers);
      expect((await attempts.history(task.id)).map((attempt) => attempt.id)).toEqual(identifiers);
    });

    it('yields nothing for a task another account owns', async () => {
      const owner = await anAccount('history-owner@example.com');
      const other = await anAccount('history-other@example.com');
      const task = await aTask(owner);
      await apply(owner, task, aSuccessOutcome());
      const handler = new ListTaskClassificationsHandler(tasks, attempts);

      await expect(handler.execute(new ListTaskClassificationsQuery(owner, task.id))).resolves.toHaveLength(1);
      await expect(handler.execute(new ListTaskClassificationsQuery(other, task.id))).rejects.toBeInstanceOf(
        TaskNotFoundError,
      );
    });
  });

  describe('deleting a task', () => {
    it('removes the attempts with the task', async () => {
      const owner = await anAccount('cascade@example.com');
      const task = await aTask(owner);
      await apply(owner, task, aSuccessOutcome());

      expect(await countAttempts(task.id)).toBe(1);
      await expect(tasks.delete(owner, task.id)).resolves.toBe(1);

      expect(await countAttempts(task.id)).toBe(0);
      await expect(tasks.findById(owner, task.id)).resolves.toBeNull();
    });
  });
});
