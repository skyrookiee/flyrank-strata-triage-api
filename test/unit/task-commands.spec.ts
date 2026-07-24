import { CreateTaskCommand } from '../../src/capabilities/task-management/commands/create-task.command';
import { CreateTaskHandler } from '../../src/capabilities/task-management/commands/create-task.handler';
import { DeleteTaskCommand } from '../../src/capabilities/task-management/commands/delete-task.command';
import { DeleteTaskHandler } from '../../src/capabilities/task-management/commands/delete-task.handler';
import { UpdateTaskCommand } from '../../src/capabilities/task-management/commands/update-task.command';
import { UpdateTaskHandler } from '../../src/capabilities/task-management/commands/update-task.handler';
import type { TaskChange } from '../../src/capabilities/task-management/domain/task-rules';
import type { TaskCreation } from '../../src/capabilities/task-management/domain/create-task';
import type { Task } from '../../src/capabilities/task-management/domain/task';
import type { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import { TaskNotFoundError } from '../../src/capabilities/service-runtime/errors/service-error';

const OWNER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const TASK_ID = '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f';
const T0 = new Date('2026-10-25T09:14:02.771Z');

function aTask(overrides: Partial<Task> = {}): Task {
  return {
    id: TASK_ID,
    ownerId: OWNER,
    title: 'Checkout returns 500 on empty cart',
    description: '',
    status: 'open',
    priority: null,
    category: null,
    dueAt: null,
    completedAt: null,
    archivedAt: null,
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

class FakeTaskRepository {
  readonly insertions: TaskCreation[] = [];
  readonly updates: { ownerId: string; id: string; changes: readonly TaskChange[] }[] = [];
  readonly deletions: { ownerId: string; id: string }[] = [];
  amended: Task | null = aTask();
  removed = 1;

  insert(creation: TaskCreation): Promise<Task> {
    this.insertions.push(creation);

    return Promise.resolve(aTask({ id: TASK_ID, ownerId: creation.ownerId, title: creation.title ?? '' }));
  }

  update(ownerId: string, id: string, changes: readonly TaskChange[]): Promise<Task | null> {
    this.updates.push({ ownerId, id, changes });

    return Promise.resolve(this.amended);
  }

  delete(ownerId: string, id: string): Promise<number> {
    this.deletions.push({ ownerId, id });

    return Promise.resolve(this.removed);
  }
}

function repositoryOf(fake: FakeTaskRepository): TaskRepository {
  return fake as unknown as TaskRepository;
}

describe('the task commands', () => {
  describe('creating a task', () => {
    it('writes the task under the owner the command names and answers the persisted task', async () => {
      const fake = new FakeTaskRepository();
      const handler = new CreateTaskHandler(repositoryOf(fake));

      const created = await handler.execute(
        new CreateTaskCommand(OWNER, {
          title: 'A task',
          description: null,
          status: 'open',
          priority: null,
          category: null,
          dueAt: null,
        }),
      );

      expect(fake.insertions).toHaveLength(1);
      expect(fake.insertions[0]?.ownerId).toBe(OWNER);
      expect(fake.insertions[0]?.title).toBe('A task');
      expect(fake.insertions[0]?.now).toBeInstanceOf(Date);
      expect(created.id).toBe(TASK_ID);
    });
  });

  describe('amending a task', () => {
    it('hands the changes and the owner to the persistence layer and answers the amended task', async () => {
      const fake = new FakeTaskRepository();
      const handler = new UpdateTaskHandler(repositoryOf(fake));

      const amended = await handler.execute(
        new UpdateTaskCommand(OWNER, TASK_ID, [{ field: 'status', value: 'in_progress' }]),
      );

      expect(fake.updates).toHaveLength(1);
      expect(fake.updates[0]?.ownerId).toBe(OWNER);
      expect(fake.updates[0]?.id).toBe(TASK_ID);
      expect(fake.updates[0]?.changes).toEqual([{ field: 'status', value: 'in_progress' }]);
      expect(amended?.status).toBe('open');
    });

    it('answers task_not_found when the statement matched no row', async () => {
      const fake = new FakeTaskRepository();
      fake.amended = null;
      const handler = new UpdateTaskHandler(repositoryOf(fake));

      await expect(
        handler.execute(new UpdateTaskCommand(OWNER, TASK_ID, [{ field: 'status', value: 'done' }])),
      ).rejects.toBeInstanceOf(TaskNotFoundError);
    });

    it('answers task_not_found for an identifier that is not an identifier', async () => {
      const fake = new FakeTaskRepository();
      const handler = new UpdateTaskHandler(repositoryOf(fake));

      await expect(
        handler.execute(new UpdateTaskCommand(OWNER, 'not-an-identifier', [{ field: 'status', value: 'done' }])),
      ).rejects.toBeInstanceOf(TaskNotFoundError);
      expect(fake.updates).toHaveLength(0);
    });
  });

  describe('deleting a task', () => {
    it('hands the owner and the identifier to the persistence layer and answers the outcome', async () => {
      const fake = new FakeTaskRepository();
      const handler = new DeleteTaskHandler(repositoryOf(fake));

      const removed = await handler.execute(new DeleteTaskCommand(OWNER, TASK_ID));

      expect(fake.deletions).toHaveLength(1);
      expect(fake.deletions[0]?.ownerId).toBe(OWNER);
      expect(fake.deletions[0]?.id).toBe(TASK_ID);
      expect(removed).toBe(1);
    });

    it('answers task_not_found when the statement matched no row', async () => {
      const fake = new FakeTaskRepository();
      fake.removed = 0;
      const handler = new DeleteTaskHandler(repositoryOf(fake));

      await expect(handler.execute(new DeleteTaskCommand(OWNER, TASK_ID))).rejects.toBeInstanceOf(TaskNotFoundError);
    });

    it('answers task_not_found for an identifier that is not an identifier', async () => {
      const fake = new FakeTaskRepository();
      const handler = new DeleteTaskHandler(repositoryOf(fake));

      await expect(handler.execute(new DeleteTaskCommand(OWNER, 'not-an-identifier'))).rejects.toBeInstanceOf(
        TaskNotFoundError,
      );
      expect(fake.deletions).toHaveLength(0);
    });
  });
});
