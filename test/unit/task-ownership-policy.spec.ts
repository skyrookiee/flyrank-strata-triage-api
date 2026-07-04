import { Logger } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import type { CommandBus, QueryBus } from '@nestjs/cqrs';
import { DeleteTaskCommand } from '../../src/capabilities/task-management/commands/delete-task.command';
import { DeleteTaskHandler } from '../../src/capabilities/task-management/commands/delete-task.handler';
import { UpdateTaskCommand } from '../../src/capabilities/task-management/commands/update-task.command';
import { UpdateTaskHandler } from '../../src/capabilities/task-management/commands/update-task.handler';
import type { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import { buildListingStatements } from '../../src/capabilities/task-management/persistence/task-statements';
import { ReadTaskHandler } from '../../src/capabilities/task-management/queries/read-task.handler';
import { ReadTaskQuery } from '../../src/capabilities/task-management/queries/read-task.query';
import { TasksController } from '../../src/capabilities/task-management/tasks.controller';
import { parseTaskListing } from '../../src/capabilities/task-management/task-request';
import { ERROR_CATALOGUE } from '../../src/capabilities/service-runtime/errors/error-catalogue';
import type { ErrorEnvelope } from '../../src/capabilities/service-runtime/errors/error-envelope';
import { GlobalExceptionFilter } from '../../src/capabilities/service-runtime/errors/global-exception.filter';
import { TaskNotFoundError, ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';
import { RouteCatalog } from '../../src/capabilities/service-runtime/route-catalog';
import { addressesOneTask, addressesTheTaskDirectly, routeName, taskRoutes } from '../support/task-routes';
import type { TaskRoute } from '../support/task-routes';

const OWNER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const OTHER_OWNER = '0b6a1f3e-2c8b-4a71-9d55-6f0c2b6f9a11';
const TASK_ID = '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f';

class ForeignTaskRepository {
  findById(): Promise<null> {
    return Promise.resolve(null);
  }

  update(): Promise<null> {
    return Promise.resolve(null);
  }

  delete(): Promise<number> {
    return Promise.resolve(0);
  }
}

function theTaskCatalogue(): RouteCatalog {
  const catalog = new RouteCatalog();
  const controller = new TasksController({} as unknown as CommandBus, {} as unknown as QueryBus, catalog);

  controller.onModuleInit();

  return catalog;
}

function refusalFor(route: TaskRoute): (() => Promise<unknown>) | undefined {
  if (!addressesTheTaskDirectly(route)) {
    return undefined;
  }

  const repository = new ForeignTaskRepository() as unknown as TaskRepository;

  const refusals: Record<string, () => Promise<unknown>> = {
    GET: () => new ReadTaskHandler(repository).execute(new ReadTaskQuery(OWNER, TASK_ID)),
    PATCH: () =>
      new UpdateTaskHandler(repository).execute(
        new UpdateTaskCommand(OWNER, TASK_ID, [{ field: 'status', value: 'done' }]),
      ),
    DELETE: () => new DeleteTaskHandler(repository).execute(new DeleteTaskCommand(OWNER, TASK_ID)),
  };

  return refusals[route.method];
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
        const refusal = refusalFor(route);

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

      expect(Object.keys(listing).sort()).toEqual(['category', 'page', 'pageSize', 'priority', 'search', 'status']);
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

  describe('the requirements this ticket states and cannot check yet', () => {
    it.todo(
      "refuses a classification of another account's task before the provider is called, the budget is spent and the attempt row is written — CAP-026 owns the route",
    );
    it.todo(
      "refuses a request for another account's task before the rate limiter is consulted — CAP-027 owns the rate limiter",
    );
  });
});
