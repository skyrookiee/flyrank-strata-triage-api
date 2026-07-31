import { Logger } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import type { CommandBus, QueryBus } from '@nestjs/cqrs';
import type { DataSource } from 'typeorm';
import type { PinoLogger } from 'nestjs-pino';
import { RecordingLogger } from '../support/recording-logger';
import type { AttemptStore } from '../../src/capabilities/ai-triage/attempts/attempt-store';
import type { ClassificationOperation } from '../../src/capabilities/ai-triage/classification/classification-operation';
import type { DecisionOperation } from '../../src/capabilities/ai-triage/decision/decision-operation';
import { RateLimiter } from '../../src/capabilities/ai-triage/limits/rate-limiter';
import type { RateDecision } from '../../src/capabilities/ai-triage/limits/rate-limiter';
import { CapabilitySwitch } from '../../src/capabilities/ai-triage/limits/capability-switch';
import type { AiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import { ClassifyTaskCommand } from '../../src/capabilities/task-management/commands/classify-task.command';
import { ClassifyTaskHandler } from '../../src/capabilities/task-management/commands/classify-task.handler';
import { DeleteTaskCommand } from '../../src/capabilities/task-management/commands/delete-task.command';
import { DeleteTaskHandler } from '../../src/capabilities/task-management/commands/delete-task.handler';
import { DecideTaskCommand } from '../../src/capabilities/task-management/commands/decide-task.command';
import { DecideTaskHandler } from '../../src/capabilities/task-management/commands/decide-task.handler';
import { ReplaceTaskCommand } from '../../src/capabilities/task-management/commands/replace-task.command';
import { ReplaceTaskHandler } from '../../src/capabilities/task-management/commands/replace-task.handler';
import { UpdateTaskCommand } from '../../src/capabilities/task-management/commands/update-task.command';
import { UpdateTaskHandler } from '../../src/capabilities/task-management/commands/update-task.handler';
import type { ClassificationApplication } from '../../src/capabilities/task-management/persistence/classification-application';
import type { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import { buildListingStatements } from '../../src/capabilities/task-management/persistence/task-statements';
import { ListTaskClassificationsHandler } from '../../src/capabilities/task-management/queries/list-task-classifications.handler';
import { ListTaskClassificationsQuery } from '../../src/capabilities/task-management/queries/list-task-classifications.query';
import { ReadTaskHandler } from '../../src/capabilities/task-management/queries/read-task.handler';
import { ReadTaskQuery } from '../../src/capabilities/task-management/queries/read-task.query';
import { TasksController } from '../../src/capabilities/task-management/tasks.controller';
import { parseTaskListing } from '../../src/capabilities/task-management/task-request';
import { ERROR_CATALOGUE } from '../../src/capabilities/service-runtime/errors/error-catalogue';
import type { ErrorEnvelope } from '../../src/capabilities/service-runtime/errors/error-envelope';
import { GlobalExceptionFilter } from '../../src/capabilities/service-runtime/errors/global-exception.filter';
import { TaskNotFoundError, ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';
import { RouteCatalog } from '../../src/capabilities/service-runtime/route-catalog';
import { addressesOneTask, routeName, taskRoutes } from '../support/task-routes';
import type { TaskRoute } from '../support/task-routes';

const OWNER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const OTHER_OWNER = '0b6a1f3e-2c8b-4a71-9d55-6f0c2b6f9a11';
const TASK_ID = '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f';

class RecordingTaskRepository {
  readonly asked: string[] = [];

  findById(): Promise<null> {
    this.asked.push('findById');

    return Promise.resolve(null);
  }

  update(): Promise<null> {
    this.asked.push('update');

    return Promise.resolve(null);
  }

  delete(): Promise<number> {
    this.asked.push('delete');

    return Promise.resolve(0);
  }
}

class RecordingClassificationOperation {
  readonly calls: unknown[] = [];

  classify(input: unknown): Promise<never> {
    this.calls.push(input);

    return Promise.reject(new Error('the provider must not be asked about a task the caller cannot see'));
  }
}

class RecordingRateLimiter extends RateLimiter {
  readonly consulted: string[] = [];

  override consume(accountId: string, now: number): RateDecision {
    this.consulted.push(accountId);

    return super.consume(accountId, now);
  }
}

function theTaskCatalogue(): RouteCatalog {
  const catalog = new RouteCatalog();
  const controller = new TasksController(
    {} as unknown as CommandBus,
    {} as unknown as QueryBus,
    catalog,
    new CapabilitySwitch({ enabled: true } as AiSettings),
  );

  controller.onModuleInit();

  return catalog;
}

   
                                                               
  
                                                                               
                                                                                
                                        
  
                                                                                
                                                                         
                                                                         
                                          
   
function refusalFor(
  route: TaskRoute,
  repository: TaskRepository,
  taskId: string,
): (() => Promise<unknown>) | undefined {
  const refusals: Record<string, () => Promise<unknown>> = {
    'GET /api/v1/tasks/{id}': () => new ReadTaskHandler(repository).execute(new ReadTaskQuery(OWNER, taskId)),
    'PATCH /api/v1/tasks/{id}': () =>
      new UpdateTaskHandler(repository).execute(
        new UpdateTaskCommand(OWNER, taskId, [{ field: 'status', value: 'done' }]),
      ),
    'PUT /api/v1/tasks/{id}': () =>
      new ReplaceTaskHandler(repository).execute(
        new ReplaceTaskCommand(OWNER, taskId, {
          title: 'A replacement',
          description: '',
          status: 'open',
          priority: null,
          category: null,
          dueAt: null,
          archived: false,
        }),
      ),
    'DELETE /api/v1/tasks/{id}': () => new DeleteTaskHandler(repository).execute(new DeleteTaskCommand(OWNER, taskId)),
    'POST /api/v1/tasks/{id}/classify': () =>
      new ClassifyTaskHandler(
        repository,
        {} as unknown as ClassificationOperation,
        {} as unknown as ClassificationApplication,
        {} as unknown as DataSource,
        new RateLimiter(20),
        new RecordingLogger() as unknown as PinoLogger,
      ).execute(new ClassifyTaskCommand(OWNER, taskId)),
    'GET /api/v1/tasks/{id}/classifications': () =>
      new ListTaskClassificationsHandler(repository, {} as unknown as AttemptStore).execute(
        new ListTaskClassificationsQuery(OWNER, taskId),
      ),
    'POST /api/v1/tasks/{id}/decisions': () =>
      new DecideTaskHandler(repository, {} as unknown as DecisionOperation, new RateLimiter(20)).execute(
        new DecideTaskCommand(OWNER, taskId, 'Is this a defect rather than a feature request?'),
      ),
  };

  return refusals[routeName(route)];
}

function render(exception: unknown, requestPath: string): { status: number; body: unknown } {
  const captured = { status: 0, body: undefined as unknown };
  const requestObject = { headers: {}, method: 'GET', originalUrl: requestPath };
  const response = {
    status(code: number) {
      captured.status = code;
      return response;
    },
    json(body: unknown) {
      captured.body = body;
    },
  };
  const host = {
    switchToHttp: () => ({
      getRequest: () => requestObject,
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;
  const spy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

  try {
    new GlobalExceptionFilter(new RouteCatalog()).catch(exception, host);
  } finally {
    spy.mockRestore();
  }

  return captured;
}

describe('the task ownership isolation', () => {
  describe('the refusal a task route raises', () => {
    it('renders the refusal for a task that is not visible as the 404 task_not_found envelope with null details', () => {
      const captured = render(new TaskNotFoundError(), `/api/v1/tasks/${TASK_ID}`);
      const envelope = captured.body as ErrorEnvelope;

      expect(captured.status).toBe(404);
      expect(envelope.code).toBe('task_not_found');
      expect(envelope.message).toBe('Task not found.');
      expect(envelope.details).toBeNull();
    });

    it('raises the same domain condition for every route that addresses a task', async () => {
      const routes = taskRoutes(theTaskCatalogue()).filter(addressesOneTask);

      expect(routes.length).toBeGreaterThan(0);

      for (const route of routes) {
        const repository = new RecordingTaskRepository();
        const refusal = refusalFor(route, repository as unknown as TaskRepository, TASK_ID);

        if (refusal === undefined) {
          throw new Error(`no refusal is defined for the route ${routeName(route)}`);
        }

        const failure = await refusal().then(
          () => null,
          (error: unknown) => error,
        );

        expect(failure).toBeInstanceOf(TaskNotFoundError);
        expect((failure as TaskNotFoundError).code).toBe('task_not_found');
        expect((failure as TaskNotFoundError).status).toBe(404);
        expect((failure as TaskNotFoundError).details).toBeNull();
        expect({ route: routeName(route), statements: repository.asked.length }).toEqual({
          route: routeName(route),
          statements: 1,
        });
      }
    });
    it("refuses a classification of another account's task before the provider is asked and before the limit is spent", async () => {
      const repository = new RecordingTaskRepository() as unknown as TaskRepository;
      const operation = new RecordingClassificationOperation();
      const limiter = new RecordingRateLimiter(20);

      const failure = await new ClassifyTaskHandler(
        repository,
        operation as unknown as ClassificationOperation,
        {} as unknown as ClassificationApplication,
        {} as unknown as DataSource,
        limiter,
        new RecordingLogger() as unknown as PinoLogger,
      )
        .execute(new ClassifyTaskCommand(OWNER, TASK_ID))
        .then(
          () => null,
          (error: unknown) => error,
        );

      expect(failure).toBeInstanceOf(TaskNotFoundError);
      expect(operation.calls).toHaveLength(0);
      expect(limiter.consulted).toHaveLength(0);
    });
  });

  describe('the refusal for an identifier that is not an identifier', () => {
    it('raises the same domain condition for every route that addresses a task, and asks the database nothing', async () => {
      const routes = taskRoutes(theTaskCatalogue()).filter(addressesOneTask);

      expect(routes.length).toBeGreaterThan(0);

      for (const route of routes) {
        const repository = new RecordingTaskRepository();
        const refusal = refusalFor(route, repository as unknown as TaskRepository, 'not-an-identifier');

        if (refusal === undefined) {
          throw new Error(`no refusal is defined for the route ${routeName(route)}`);
        }

        const failure = await refusal().then(
          () => null,
          (error: unknown) => error,
        );

        expect(failure).toBeInstanceOf(TaskNotFoundError);
        expect((failure as TaskNotFoundError).code).toBe('task_not_found');
        expect((failure as TaskNotFoundError).status).toBe(404);
        expect((failure as TaskNotFoundError).details).toBeNull();
        expect({ route: routeName(route), statements: repository.asked.length }).toEqual({
          route: routeName(route),
          statements: 0,
        });
      }
    });
  });

  describe('the audit of the error catalogue', () => {
    it('holds no code that answers with a status of its own', () => {
      const statuses = Object.values(ERROR_CATALOGUE).map((entry) => entry.status);

      expect(statuses).not.toContain(403);
    });

    it('records that the codes a task route can answer with say nothing about the task', () => {
      const aboutThePath = ['route_not_found', 'method_not_allowed'] as const;
      const aboutTheCaller = ['unauthorized'] as const;
      const aboutTheRequest = ['validation_failed', 'payload_too_large'] as const;
      const aboutNothing = ['internal_error'] as const;

      for (const code of [...aboutThePath, ...aboutTheCaller, ...aboutTheRequest, ...aboutNothing]) {
        expect(ERROR_CATALOGUE[code].message.toLowerCase()).not.toContain('task');
      }

      expect(ERROR_CATALOGUE.task_not_found.message).toBe('Task not found.');
    });
  });

  describe('the scope of the listing', () => {
    it('carries no owner in the listing a request asks for', () => {
      const listing = parseTaskListing({
        status: 'open',
        category: 'bug',
        priority: 'high',
        search: 'checkout',
        page: '2',
        pageSize: '50',
      });

      expect(Object.keys(listing).sort()).toEqual([
        'archived',
        'category',
        'due',
        'page',
        'pageSize',
        'priority',
        'search',
        'sort',
        'status',
      ]);
    });

    it('refuses a parameter that names an owner', () => {
      expect(() => parseTaskListing({ ownerId: OTHER_OWNER })).toThrow(ValidationFailedError);
    });

    it('leads the statement with the calling account', () => {
      const statements = buildListingStatements(OWNER, parseTaskListing({}));

      expect(statements.page.sql).toContain('WHERE owner_id = $1');
      expect(statements.page.parameters[0]).toBe(OWNER);
      expect(statements.count.parameters[0]).toBe(OWNER);
    });
  });
});
