import type { EntityManager } from 'typeorm';
import type { AttemptStore, ClassificationAttempt } from '../../src/capabilities/ai-triage/attempts/attempt-store';
import type { ClassificationOutcome } from '../../src/capabilities/ai-triage/classification/classification-outcome';
import { ClassificationApplication } from '../../src/capabilities/task-management/persistence/classification-application';
import { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import type { Task } from '../../src/capabilities/task-management/domain/task';
import { TaskNotFoundError } from '../../src/capabilities/service-runtime/errors/service-error';

const OWNER = '11111111-1111-4111-8111-111111111111';
const TASK_ID = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-10-25T09:14:02.771Z');

const TASK: Task = {
  id: TASK_ID,
  ownerId: OWNER,
  title: 'Original',
  description: 'A body',
  status: 'open',
  priority: null,
  category: null,
  dueAt: null,
  completedAt: null,
  archivedAt: null,
  createdAt: new Date('2026-10-25T09:00:00.000Z'),
  updatedAt: new Date('2026-10-25T09:00:00.000Z'),
};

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
  readonly statements: { sql: string; parameters: unknown[] }[] = [];
  readonly manager: EntityManager;

  constructor(private readonly matched: boolean) {
    this.manager = {
      query: (sql: string, parameters: unknown[]) => {
        this.statements.push({ sql, parameters });

        return Promise.resolve(this.matched ? [aTaskRow()] : []);
      },
    } as unknown as EntityManager;
  }
}

class RecordingAttemptStore {
  readonly managers: (EntityManager | undefined)[] = [];

  record(taskId: string, outcome: ClassificationOutcome, manager?: EntityManager): Promise<ClassificationAttempt> {
    this.managers.push(manager);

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
      createdAt: NOW,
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
    priority: 'high',
    category: 'bug',
    created_at: TASK.createdAt,
    updated_at: NOW,
  };
}

describe('the classification application', () => {
  it('records the attempt and updates the task through the transaction’s manager', async () => {
    const dataSource = new RecordingDataSource(true);
    const store = new RecordingAttemptStore();
    const application = new ClassificationApplication(
      new TaskRepository(dataSource as never),
      store as unknown as AttemptStore,
    );

    const result = await application.apply(OWNER, TASK, OUTCOME, NOW, dataSource.manager);

    expect(store.managers).toEqual([dataSource.manager]);
    expect(result.task.category).toBe('bug');
    expect(result.task.priority).toBe('high');
  });

  it('writes only the category, the priority and the timestamp, with the owner in the predicate', async () => {
    const dataSource = new RecordingDataSource(true);
    const store = new RecordingAttemptStore();
    const application = new ClassificationApplication(
      new TaskRepository(dataSource as never),
      store as unknown as AttemptStore,
    );

    await application.apply(OWNER, TASK, OUTCOME, NOW, dataSource.manager);
    const statement = dataSource.statements[0]!;

    expect(statement.sql).toContain('SET category = $3, priority = $4, updated_at = GREATEST(now()');
    expect(statement.sql).toContain('WHERE id = $1 AND owner_id = $2');
    expect(statement.parameters).toEqual([TASK_ID, OWNER, 'bug', 'high']);
  });

  it('changes nothing on the task when the classification failed', async () => {
    const dataSource = new RecordingDataSource(true);
    const store = new RecordingAttemptStore();
    const application = new ClassificationApplication(
      new TaskRepository(dataSource as never),
      store as unknown as AttemptStore,
    );

    const result = await application.apply(
      OWNER,
      TASK,
      {
        status: 'failed',
        failureClass: 'timeout',
        model: 'a-model',
        promptVersion: 'a-prompt-version',
        durationMs: 88,
        repairCount: 0,
      },
      NOW,
      dataSource.manager,
    );

    expect(dataSource.statements).toHaveLength(0);
    expect(store.managers).toEqual([dataSource.manager]);
    expect(result.task).toEqual(TASK);
  });

  it('fails the unit of work when the task update matched no row', async () => {
    const dataSource = new RecordingDataSource(false);
    const store = new RecordingAttemptStore();
    const application = new ClassificationApplication(
      new TaskRepository(dataSource as never),
      store as unknown as AttemptStore,
    );

    await expect(application.apply('another-owner', TASK, OUTCOME, NOW, dataSource.manager)).rejects.toBeInstanceOf(
      TaskNotFoundError,
    );
    expect(dataSource.statements).toHaveLength(1);
  });
});
