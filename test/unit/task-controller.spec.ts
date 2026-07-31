import type { CommandBus, QueryBus } from '@nestjs/cqrs';
import { CreateTaskCommand } from '../../src/capabilities/task-management/commands/create-task.command';
import { DeleteTaskCommand } from '../../src/capabilities/task-management/commands/delete-task.command';
import { ReplaceTaskCommand } from '../../src/capabilities/task-management/commands/replace-task.command';
import { UpdateTaskCommand } from '../../src/capabilities/task-management/commands/update-task.command';
import type { Task } from '../../src/capabilities/task-management/domain/task';
import { ListTasksQuery } from '../../src/capabilities/task-management/queries/list-tasks.query';
import { ReadTaskQuery } from '../../src/capabilities/task-management/queries/read-task.query';
import type { TaskPage } from '../../src/capabilities/task-management/persistence/task.repository';
import { TasksController } from '../../src/capabilities/task-management/tasks.controller';
import { CapabilitySwitch } from '../../src/capabilities/ai-triage/limits/capability-switch';
import type { AiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import { RouteCatalog } from '../../src/capabilities/service-runtime/route-catalog';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';

const OWNER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const TASK_ID = '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f';
const T0 = new Date('2026-10-25T09:14:02.771Z');

const CALLER = { id: OWNER, email: 'ada@example.com', createdAt: T0 };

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

function aPage(overrides: Partial<TaskPage> = {}): TaskPage {
  return {
    items: [aTask()],
    page: 1,
    pageSize: 20,
    total: 1,
    totalPages: 1,
    ...overrides,
  };
}

class FakeCommandBus {
  readonly commands: unknown[] = [];
  answer: Task = aTask();

  execute(command: unknown): Promise<Task> {
    this.commands.push(command);

    return Promise.resolve(this.answer);
  }
}

class FakeQueryBus {
  readonly queries: unknown[] = [];
  answer: Task | TaskPage = aPage();

  execute(query: unknown): Promise<Task | TaskPage> {
    this.queries.push(query);

    return Promise.resolve(this.answer);
  }
}

function controllerOf(
  bus: FakeCommandBus,
  queries: FakeQueryBus = new FakeQueryBus(),
  capabilitySwitch: CapabilitySwitch = new CapabilitySwitch({ enabled: true } as AiSettings),
): {
  controller: TasksController;
  catalog: RouteCatalog;
  queries: FakeQueryBus;
} {
  const catalog = new RouteCatalog();

  return {
    controller: new TasksController(
      bus as unknown as CommandBus,
      queries as unknown as QueryBus,
      catalog,
      capabilitySwitch,
    ),
    catalog,
    queries,
  };
}

describe('the task endpoints', () => {
  it('registers the eight routes in the catalogue', () => {
    const { controller, catalog } = controllerOf(new FakeCommandBus());

    controller.onModuleInit();

    const entries = (catalog as unknown as { entries: { method: string; path: string }[] }).entries;
    expect(entries).toEqual([
      { method: 'GET', path: '/api/v1/tasks' },
      { method: 'GET', path: '/api/v1/tasks/{id}' },
      { method: 'POST', path: '/api/v1/tasks' },
      { method: 'PATCH', path: '/api/v1/tasks/{id}' },
      { method: 'PUT', path: '/api/v1/tasks/{id}' },
      { method: 'DELETE', path: '/api/v1/tasks/{id}' },
      { method: 'POST', path: '/api/v1/tasks/{id}/classify' },
      { method: 'GET', path: '/api/v1/tasks/{id}/classifications' },
      { method: 'POST', path: '/api/v1/tasks/{id}/decisions' },
    ]);
  });

  it('leaves a path that no method owns to the not-found answer', () => {
    const { controller, catalog } = controllerOf(new FakeCommandBus());

    controller.onModuleInit();

    expect(catalog.methodMismatch('/api/v1/tasks', 'PUT')).toBe(true);
    expect(catalog.methodMismatch('/api/v1/tasks/1f0c9d2e', 'POST')).toBe(true);
    expect(catalog.methodMismatch('/api/v1/tasks-not-here', 'GET')).toBe(false);
  });

  describe('creating a task', () => {
    it('hands the caller and the validated creation to the command', async () => {
      const bus = new FakeCommandBus();
      const { controller } = controllerOf(bus);

      await controller.create(CALLER, { title: 'A task' });

      const command = bus.commands[0] as CreateTaskCommand;
      expect(command).toBeInstanceOf(CreateTaskCommand);
      expect(command.ownerId).toBe(OWNER);
      expect(command.creation.title).toBe('A task');
      expect(command.creation.status).toBe('open');
    });

    it('answers the representation of the persisted task', async () => {
      const bus = new FakeCommandBus();
      bus.answer = aTask({ priority: 'high', category: 'bug' });
      const { controller } = controllerOf(bus);

      const response = await controller.create(CALLER, { title: 'A task' });

      expect(Object.keys(response).sort()).toEqual([
        'archivedAt',
        'category',
        'completedAt',
        'createdAt',
        'description',
        'done',
        'dueAt',
        'id',
        'priority',
        'status',
        'title',
        'updatedAt',
      ]);
      expect(response.priority).toBe('high');
      expect(response.category).toBe('bug');
    });

    it('refuses a payload that breaks the rules before the command is reached', async () => {
      const bus = new FakeCommandBus();
      const { controller } = controllerOf(bus);

      await expect(controller.create(CALLER, { title: '  ' })).rejects.toBeInstanceOf(ValidationFailedError);
      expect(bus.commands).toHaveLength(0);
    });

    it('refuses a payload that carries an owner before the command is reached', async () => {
      const bus = new FakeCommandBus();
      const { controller } = controllerOf(bus);

      await expect(controller.create(CALLER, { title: 'A task', ownerId: 'someone-else' })).rejects.toBeInstanceOf(
        ValidationFailedError,
      );
      expect(bus.commands).toHaveLength(0);
    });
  });

  describe('amending a task', () => {
    it('hands the caller, the identifier and the changes to the command', async () => {
      const bus = new FakeCommandBus();
      const { controller } = controllerOf(bus);

      await controller.amend(CALLER, TASK_ID, { status: 'in_progress', category: null });

      const command = bus.commands[0] as UpdateTaskCommand;
      expect(command).toBeInstanceOf(UpdateTaskCommand);
      expect(command.ownerId).toBe(OWNER);
      expect(command.taskId).toBe(TASK_ID);
      expect(command.changes).toEqual([
        { field: 'status', value: 'in_progress' },
        { field: 'category', value: null },
      ]);
    });

    it('answers the representation of the amended task', async () => {
      const bus = new FakeCommandBus();
      bus.answer = aTask({ status: 'in_progress' });
      const { controller } = controllerOf(bus);

      const response = await controller.amend(CALLER, TASK_ID, { status: 'in_progress' });

      expect(response.status).toBe('in_progress');
    });

    it('refuses a body that names no updatable field before the command is reached', async () => {
      const bus = new FakeCommandBus();
      const { controller } = controllerOf(bus);

      await expect(controller.amend(CALLER, TASK_ID, {})).rejects.toBeInstanceOf(ValidationFailedError);
      expect(bus.commands).toHaveLength(0);
    });

    it('refuses a body that names a member that cannot be updated', async () => {
      const bus = new FakeCommandBus();
      const { controller } = controllerOf(bus);

      await expect(controller.amend(CALLER, TASK_ID, { id: TASK_ID })).rejects.toBeInstanceOf(ValidationFailedError);
      expect(bus.commands).toHaveLength(0);
    });
  });

  describe('deleting a task', () => {
    it('hands the caller and the identifier to the command', async () => {
      const bus = new FakeCommandBus();
      const { controller } = controllerOf(bus);

      await controller.remove(CALLER, TASK_ID);

      const command = bus.commands[0] as DeleteTaskCommand;
      expect(command).toBeInstanceOf(DeleteTaskCommand);
      expect(command.ownerId).toBe(OWNER);
      expect(command.taskId).toBe(TASK_ID);
    });

    it('answers nothing at all', async () => {
      const bus = new FakeCommandBus();
      const { controller } = controllerOf(bus);

      await expect(controller.remove(CALLER, TASK_ID)).resolves.toBeUndefined();
    });
  });

  describe('reading a task', () => {
    it('hands the caller and the identifier to the query', async () => {
      const queries = new FakeQueryBus();
      queries.answer = aTask();
      const { controller } = controllerOf(new FakeCommandBus(), queries);

      await controller.read(CALLER, TASK_ID);

      const query = queries.queries[0] as ReadTaskQuery;
      expect(query).toBeInstanceOf(ReadTaskQuery);
      expect(query.ownerId).toBe(OWNER);
      expect(query.taskId).toBe(TASK_ID);
    });

    it('answers the representation of the task that was read', async () => {
      const queries = new FakeQueryBus();
      queries.answer = aTask({ priority: 'high', category: 'bug' });
      const { controller } = controllerOf(new FakeCommandBus(), queries);
      const response = await controller.read(CALLER, TASK_ID);

      expect(Object.keys(response).sort()).toEqual([
        'archivedAt',
        'category',
        'completedAt',
        'createdAt',
        'description',
        'done',
        'dueAt',
        'id',
        'priority',
        'status',
        'title',
        'updatedAt',
      ]);
      expect(response.priority).toBe('high');
      expect(response.category).toBe('bug');
    });
  });

  describe('replacing a task', () => {
    it('hands the caller, the identifier and the validated replacement to the command', async () => {
      const bus = new FakeCommandBus();
      bus.answer = aTask({ status: 'done', completedAt: T0 });
      const { controller } = controllerOf(bus);

      const response = await controller.replace(CALLER, TASK_ID, { title: 'A replacement', done: true });

      const command = bus.commands[0] as ReplaceTaskCommand;

      expect(command).toBeInstanceOf(ReplaceTaskCommand);
      expect(command.ownerId).toBe(OWNER);
      expect(command.taskId).toBe(TASK_ID);
      expect(command.replacement.title).toBe('A replacement');
      expect(command.replacement.status).toBe('done');
      expect(response.done).toBe(true);
    });

    it('refuses a replacement with no title before the command is reached', async () => {
      const bus = new FakeCommandBus();
      const { controller } = controllerOf(bus);

      await expect(controller.replace(CALLER, TASK_ID, { description: 'A body' })).rejects.toBeInstanceOf(
        ValidationFailedError,
      );
      expect(bus.commands).toHaveLength(0);
    });
  });

  describe('listing the tasks', () => {
    it('hands the caller and the parsed listing to the query', async () => {
      const { controller, queries } = controllerOf(new FakeCommandBus());

      await controller.list(CALLER, { status: 'open', page: '2', pageSize: '50' });

      const query = queries.queries[0] as ListTasksQuery;
      expect(query).toBeInstanceOf(ListTasksQuery);
      expect(query.ownerId).toBe(OWNER);
      expect(query.listing.status).toBe('open');
      expect(query.listing.page).toBe(2);
      expect(query.listing.pageSize).toBe(50);
    });

    it('answers the page envelope', async () => {
      const queries = new FakeQueryBus();
      queries.answer = aPage({ total: 25, totalPages: 2 });
      const { controller } = controllerOf(new FakeCommandBus(), queries);

      const response = await controller.list(CALLER, {});

      expect(Object.keys(response).sort()).toEqual(['items', 'page', 'pageSize', 'total', 'totalPages']);
      expect(response.total).toBe(25);
      expect(response.totalPages).toBe(2);
      expect(response.items).toHaveLength(1);
    });

    it('refuses a query the listing does not accept before the query is reached', async () => {
      const { controller, queries } = controllerOf(new FakeCommandBus());

      await expect(controller.list(CALLER, { pageSize: 101 })).rejects.toBeInstanceOf(ValidationFailedError);
      expect(queries.queries).toHaveLength(0);
    });
  });
});
