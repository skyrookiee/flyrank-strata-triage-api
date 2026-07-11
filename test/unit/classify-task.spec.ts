import type { EntityManager } from 'typeorm';
import type { PinoLogger } from 'nestjs-pino';
import { RecordingLogger } from '../support/recording-logger';
import type { AttemptStore, ClassificationAttempt } from '../../src/capabilities/ai-triage/attempts/attempt-store';
import type {
  ClassificationOperation,
  ClassificationRequest,
} from '../../src/capabilities/ai-triage/classification/classification-operation';
import type { ClassificationOutcome } from '../../src/capabilities/ai-triage/classification/classification-outcome';
import { RateLimiter } from '../../src/capabilities/ai-triage/limits/rate-limiter';
import { ClassifyTaskCommand } from '../../src/capabilities/task-management/commands/classify-task.command';
import { ClassifyTaskHandler } from '../../src/capabilities/task-management/commands/classify-task.handler';
import { ClassificationApplication } from '../../src/capabilities/task-management/persistence/classification-application';
import { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';
import { TaskNotFoundError } from '../../src/capabilities/service-runtime/errors/service-error';

const OWNER = '11111111-1111-4111-8111-111111111111';
const TASK_ID = '22222222-2222-4222-8222-222222222222';

const OUTCOME: ClassificationOutcome = {
  status: 'success',
  result: {
    category: 'bug',
    priority: 'high',
    confidence: 0.97,
    reason: 'The cart totals endpoint returns a null total for zero-item carts.',
    suggestedLabels: ['payments'],
  },
  model: 'a-model',
  promptVersion: 'a-prompt-version',
  inputTokens: 120,
  outputTokens: 40,
  durationMs: 412,
  repairCount: 0,
};

class RecordingDataSource {
  readonly events: string[] = [];
  readonly manager: EntityManager;

  constructor(private readonly found: boolean) {
    this.manager = {
      query: () => Promise.resolve(this.found ? [aTaskRow()] : []),
    } as unknown as EntityManager;
  }

  query(): Promise<unknown[]> {
    this.events.push('load');

    return Promise.resolve(this.found ? [aTaskRow()] : []);
  }

  async transaction<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    this.events.push('transaction:begin');

    try {
      const result = await work(this.manager);
      this.events.push('transaction:commit');

      return result;
    } catch (error) {
      this.events.push('transaction:rollback');
      throw error;
    }
  }
}

class RecordingOperation {
  readonly requests: ClassificationRequest[] = [];

  classify(request: ClassificationRequest): Promise<ClassificationOutcome> {
    this.events.push('classify');
    this.requests.push(request);

    return Promise.resolve(OUTCOME);
  }

  constructor(private readonly events: string[]) {}
}

class RecordingAttemptStore {
  constructor(private readonly events: string[]) {}

  record(taskId: string, outcome: ClassificationOutcome, _manager?: EntityManager): Promise<ClassificationAttempt> {
    this.events.push('record');

    return Promise.resolve({
      id: '33333333-3333-4333-8333-333333333333',
      taskId,
      status: outcome.status,
      category: null,
      priority: null,
      confidence: null,
      reason: null,
      suggestedLabels: [],
      failureReason: null,
      model: outcome.model,
      promptVersion: outcome.promptVersion,
      providerRequestId: null,
      inputTokens: null,
      outputTokens: null,
      durationMs: outcome.durationMs,
      repairCount: outcome.repairCount,
      createdAt: new Date(),
    });
  }

  history(): Promise<readonly ClassificationAttempt[]> {
    return Promise.resolve([]);
  }
}

function aTaskRow(): Record<string, unknown> {
  return {
    id: TASK_ID,
    owner_id: OWNER,
    title: 'Original',
    description: 'A body',
    status: 'open',
    priority: null,
    category: null,
    created_at: new Date('2026-10-25T09:00:00.000Z'),
    updated_at: new Date('2026-10-25T09:00:00.000Z'),
  };
}

function aHandler(found: boolean): {
  readonly handler: ClassifyTaskHandler;
  readonly dataSource: RecordingDataSource;
  readonly operation: RecordingOperation;
} {
  const dataSource = new RecordingDataSource(found);
  const operation = new RecordingOperation(dataSource.events);
  const store = new RecordingAttemptStore(dataSource.events);
  const tasks = new TaskRepository(dataSource as never);
  const application = new ClassificationApplication(tasks, store as unknown as AttemptStore);

  return {
    handler: new ClassifyTaskHandler(
      tasks,
      operation as unknown as ClassificationOperation,
      application,
      dataSource as never,
      new RateLimiter(20),
      new RecordingLogger() as unknown as PinoLogger,
    ),
    dataSource,
    operation,
  };
}

describe('the classify task command', () => {
  it('asks the provider before the transaction opens', async () => {
    const { handler, dataSource } = aHandler(true);

    await handler.execute(new ClassifyTaskCommand(OWNER, TASK_ID));

    const classified = dataSource.events.indexOf('classify');
    const begun = dataSource.events.indexOf('transaction:begin');

    expect(classified).toBeGreaterThanOrEqual(0);
    expect(begun).toBeGreaterThan(classified);
    expect(dataSource.events.indexOf('record')).toBeGreaterThan(begun);
  });

  it('offers the domain’s own permitted values to the classification', async () => {
    const { handler, operation } = aHandler(true);

    await handler.execute(new ClassifyTaskCommand(OWNER, TASK_ID));

    expect(operation.requests).toHaveLength(1);
    expect(operation.requests[0]?.permitted.categories).toBe(TASK_CATEGORIES);
    expect(operation.requests[0]?.permitted.priorities).toBe(TASK_PRIORITIES);
    expect(operation.requests[0]?.title).toBe('Original');
    expect(operation.requests[0]?.description).toBe('A body');
  });

  it('refuses a task the caller does not own before the provider is contacted', async () => {
    const { handler, dataSource } = aHandler(false);

    await expect(handler.execute(new ClassifyTaskCommand(OWNER, TASK_ID))).rejects.toBeInstanceOf(TaskNotFoundError);
    expect(dataSource.events).not.toContain('classify');
    expect(dataSource.events).not.toContain('transaction:begin');
  });

  it('refuses an identifier that is not an identifier before the provider is contacted', async () => {
    const { handler, dataSource } = aHandler(true);

    await expect(handler.execute(new ClassifyTaskCommand(OWNER, 'not-an-identifier'))).rejects.toBeInstanceOf(
      TaskNotFoundError,
    );
    expect(dataSource.events).not.toContain('classify');
    expect(dataSource.events).not.toContain('transaction:begin');
  });
});
