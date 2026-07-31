import { JwtService } from '@nestjs/jwt';
import type { DataSource } from 'typeorm';
import { ensureBuilt, freePort, startService } from '../support/compiled-service';
import type { RunningService } from '../support/compiled-service';
import { buildTestDataSource } from '../support/database';
import { TEST_JWT_SECRET } from '../support/example-environment';
import { liveTaskRoutes } from '../support/live-task-routes';
import { addressesOneTask, pathWithIdentifier, routeName } from '../support/task-routes';
import type { TaskRoute } from '../support/task-routes';

const PASSWORD = 'a-long-enough-password';
const TASKS = '/api/v1/tasks';
const UNKNOWN_ID = '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f';
const MAXIMUM_BODY_BYTES = 65_536;

interface TaskBody {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: string;
  readonly done: boolean;
  readonly priority: string | null;
  readonly category: string | null;
  readonly dueAt: string | null;
  readonly completedAt: string | null;
  readonly archivedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

interface PageBody {
  readonly items: TaskBody[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly totalPages: number;
}

interface ErrorBody {
  readonly statusCode: number;
  readonly code: string;
  readonly message: string;
  readonly details: { field: string; message: string }[] | null;
  readonly path: string;
  readonly timestamp: string;
  readonly requestId: string;
}

describe('the task routes over HTTP', () => {
  let service: RunningService;
  let token: string;
  let accountId: string;

  beforeAll(async () => {
    ensureBuilt();
    service = await startService(await freePort());

    const registered = await call('POST', '/api/v1/auth/register', {
      email: 'ada@example.com',
      password: PASSWORD,
    });
    const account = (await registered.json()) as { id: string };
    accountId = account.id;

    const loggedIn = await call('POST', '/api/v1/auth/login', {
      email: 'ada@example.com',
      password: PASSWORD,
    });
    token = ((await loggedIn.json()) as { accessToken: string }).accessToken;
  }, 120_000);

  afterAll(async () => {
    await service?.stop();
  });

  async function call(method: string, path: string, body?: unknown, credential?: string): Promise<Response> {
    const headers: Record<string, string> = {};

    if (body !== undefined) {
      headers['content-type'] = 'application/json';
    }

    if (credential !== undefined) {
      headers['authorization'] = credential;
    }

    return fetch(`http://127.0.0.1:${service.port}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  function asTask(response: Response): Promise<TaskBody> {
    return response.json() as Promise<TaskBody>;
  }

  async function asError(response: Response): Promise<ErrorBody> {
    return (await response.json()) as ErrorBody;
  }

  function fieldsOf(body: ErrorBody): string[] {
    return (body.details ?? []).map((detail) => detail.field).sort();
  }

  async function aTaskCount(): Promise<number> {
    const dataSource = buildTestDataSource();

    try {
      await dataSource.initialize();
      const rows = await dataSource.query<{ count: string }[]>('SELECT count(*) FROM tasks');

      return Number(rows[0]?.count ?? 0);
    } finally {
      if (dataSource.isInitialized) {
        await dataSource.destroy();
      }
    }
  }

  async function createTask(body: unknown): Promise<TaskBody> {
    const response = await call('POST', TASKS, body, `Bearer ${token}`);

    expect(response.status).toBe(201);

    return asTask(response);
  }

  async function anAccount(email: string): Promise<{ id: string; token: string }> {
    const registered = await call('POST', '/api/v1/auth/register', { email, password: PASSWORD });
    const account = (await registered.json()) as { id: string };
    const loggedIn = await call('POST', '/api/v1/auth/login', { email, password: PASSWORD });
    const accessToken = ((await loggedIn.json()) as { accessToken: string }).accessToken;

    return { id: account.id, token: accessToken };
  }

  describe('creating a task', () => {
    it('answers 201 with the representation and the contract defaults', async () => {
      const response = await call('POST', TASKS, { title: 'Checkout returns 500 on empty cart' }, `Bearer ${token}`);

      expect(response.status).toBe(201);

      const body = await asTask(response);
      expect(Object.keys(body).sort()).toEqual([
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
      expect(body.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(body.title).toBe('Checkout returns 500 on empty cart');
      expect(body.description).toBe('');
      expect(body.status).toBe('open');
      expect(body.done).toBe(false);
      expect(body.priority).toBeNull();
      expect(body.category).toBeNull();
      expect(body.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });

    it('answers 201 with every submitted value in the representation', async () => {
      const body = await createTask({
        title: 'Rename the logo',
        description: 'The new brand is in the assets folder',
        status: 'in_progress',
        priority: 'high',
        category: 'chore',
      });

      expect(body.title).toBe('Rename the logo');
      expect(body.description).toBe('The new brand is in the assets folder');
      expect(body.status).toBe('in_progress');
      expect(body.priority).toBe('high');
      expect(body.category).toBe('chore');
    });

    it('answers 201 with the date the task is due', async () => {
      const body = await createTask({ title: 'Rename the logo', dueAt: '2026-10-21T12:00:00.000Z' });

      expect(body.dueAt).toBe('2026-10-21T12:00:00.000Z');
    });

    it('answers 201 with no date the task is due when the caller names none', async () => {
      const body = await createTask({ title: 'Rename the logo' });

      expect(body.dueAt).toBeNull();
    });

    it('answers 400 with a detail naming the date for a date that is not a moment', async () => {
      const response = await call('POST', TASKS, { title: 'A task', dueAt: 'not-a-moment' }, `Bearer ${token}`);

      expect(response.status).toBe(400);
      expect(fieldsOf(await asError(response))).toEqual(['dueAt']);
    });

    it('answers 400 with a detail naming the date for a date that is not a string', async () => {
      const response = await call('POST', TASKS, { title: 'A task', dueAt: 42 }, `Bearer ${token}`);

      expect(response.status).toBe(400);
      expect(fieldsOf(await asError(response))).toEqual(['dueAt']);
    });

    it('answers 400 with a detail naming the title for a request with no title', async () => {
      const response = await call('POST', TASKS, {}, `Bearer ${token}`);

      expect(response.status).toBe(400);

      const body = await asError(response);
      expect(body.code).toBe('validation_failed');
      expect(body.details?.map((detail) => detail.field)).toContain('title');
    });

    it('answers 400 with a detail naming the title for a title of whitespace', async () => {
      const response = await call('POST', TASKS, { title: '   ' }, `Bearer ${token}`);

      expect(response.status).toBe(400);
      expect(fieldsOf(await asError(response))).toEqual(['title']);
    });

    it('answers 400 with a detail naming the title for a title of two hundred and one characters', async () => {
      const response = await call('POST', TASKS, { title: 'a'.repeat(201) }, `Bearer ${token}`);

      expect(response.status).toBe(400);
      expect(fieldsOf(await asError(response))).toEqual(['title']);
    });

    it('answers 400 with a detail naming the title and the status for a blank title and an unknown status', async () => {
      const response = await call('POST', TASKS, { title: '  ', status: 'archived' }, `Bearer ${token}`);

      expect(response.status).toBe(400);

      const body = await asError(response);
      expect(body.code).toBe('validation_failed');
      expect(fieldsOf(body)).toEqual(['status', 'title']);
    });

    it('answers 400 with a detail naming all three fields in one response', async () => {
      const response = await call(
        'POST',
        TASKS,
        { title: 'A task', priority: 'urgent', category: 'ui-polish', status: 'archived' },
        `Bearer ${token}`,
      );

      expect(response.status).toBe(400);
      expect(fieldsOf(await asError(response))).toEqual(['category', 'priority', 'status']);
    });

    it('answers 400 naming an owner member and creates no task', async () => {
      const before = await aTaskCount();

      const response = await call('POST', TASKS, { title: 'A task', ownerId: 'someone-else' }, `Bearer ${token}`);

      expect(response.status).toBe(400);
      expect(fieldsOf(await asError(response))).toEqual(['ownerId']);
      expect(await aTaskCount()).toBe(before);
    });

    it('answers 413 for a body that is larger than the configured maximum', async () => {
      for (const path of [TASKS, `${TASKS}/${UNKNOWN_ID}/classify`]) {
        const response = await fetch(`http://127.0.0.1:${service.port}${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
          body: 'x'.repeat(MAXIMUM_BODY_BYTES + 1),
        });

        expect(response.status).toBe(413);
        expect((await asError(response)).code).toBe('payload_too_large');
      }
    });
  });

  describe('amending a task', () => {
    it('answers 200 with the updated representation', async () => {
      const created = await createTask({ title: 'A task', status: 'open' });

      const response = await call('PATCH', `${TASKS}/${created.id}`, { status: 'in_progress' }, `Bearer ${token}`);

      expect(response.status).toBe(200);

      const body = await asTask(response);
      expect(body.id).toBe(created.id);
      expect(body.status).toBe('in_progress');
      expect(body.title).toBe('A task');
      expect(new Date(body.updatedAt).getTime()).toBeGreaterThan(new Date(created.updatedAt).getTime());
    });

    it('answers 200 with a cleared category', async () => {
      const created = await createTask({ title: 'A task', category: 'bug' });

      const response = await call('PATCH', `${TASKS}/${created.id}`, { category: null }, `Bearer ${token}`);

      expect(response.status).toBe(200);

      const body = await asTask(response);
      expect(body.category).toBeNull();
      expect(Object.keys(body)).toContain('category');
    });

    it('answers 400 for a body that names no updatable field', async () => {
      const created = await createTask({ title: 'A task' });

      const response = await call('PATCH', `${TASKS}/${created.id}`, {}, `Bearer ${token}`);

      expect(response.status).toBe(400);
      expect((await asError(response)).code).toBe('validation_failed');
    });

    it('answers 400 naming the member that cannot be updated', async () => {
      const created = await createTask({ title: 'A task' });

      const response = await call('PATCH', `${TASKS}/${created.id}`, { id: UNKNOWN_ID }, `Bearer ${token}`);

      expect(response.status).toBe(400);

      const body = await asError(response);
      expect(body.code).toBe('validation_failed');
      expect(fieldsOf(body)).toEqual(['id']);
    });

    it('answers 400 naming a member of the task that cannot be updated', async () => {
      const created = await createTask({ title: 'A task' });

      const response = await call(
        'PATCH',
        `${TASKS}/${created.id}`,
        { createdAt: '2026-10-25T09:14:02.771Z' },
        `Bearer ${token}`,
      );

      expect(response.status).toBe(400);
      expect(fieldsOf(await asError(response))).toEqual(['createdAt']);
    });

    it('answers 404 for an identifier that does not exist', async () => {
      const response = await call('PATCH', `${TASKS}/${UNKNOWN_ID}`, { status: 'done' }, `Bearer ${token}`);

      expect(response.status).toBe(404);
      expect((await asError(response)).code).toBe('task_not_found');
    });

    it('answers 200 for a transition between two permitted statuses', async () => {
      const created = await createTask({ title: 'A task', status: 'done' });

      const response = await call('PATCH', `${TASKS}/${created.id}`, { status: 'open' }, `Bearer ${token}`);

      expect(response.status).toBe(200);
      expect((await asTask(response)).status).toBe('open');
    });
  });

  describe('deleting a task', () => {
    it('answers 204 with an empty body', async () => {
      const created = await createTask({ title: 'A task' });

      const response = await call('DELETE', `${TASKS}/${created.id}`, undefined, `Bearer ${token}`);

      expect(response.status).toBe(204);
      expect(await response.text()).toBe('');
    });

    it('answers 204 and then 404 for a task that is deleted twice', async () => {
      const created = await createTask({ title: 'A task' });

      const first = await call('DELETE', `${TASKS}/${created.id}`, undefined, `Bearer ${token}`);
      const second = await call('DELETE', `${TASKS}/${created.id}`, undefined, `Bearer ${token}`);

      expect(first.status).toBe(204);
      expect(second.status).toBe(404);
      expect((await asError(second)).code).toBe('task_not_found');
    });

    it('answers 404 for an identifier that does not exist', async () => {
      const response = await call('DELETE', `${TASKS}/${UNKNOWN_ID}`, undefined, `Bearer ${token}`);

      expect(response.status).toBe(404);
      expect((await asError(response)).code).toBe('task_not_found');
    });
  });

  describe('the guard', () => {
    it('answers 401 for every route and every way of failing to present a credential', async () => {
      const created = await createTask({ title: 'A task' });
      const expired = new JwtService({ secret: TEST_JWT_SECRET }).sign(
        { sub: accountId, email: 'ada@example.com' },
        { algorithm: 'HS256', expiresIn: -60 },
      );
      const foreign = new JwtService({ secret: 'another-signing-secret-that-is-long-enough' }).sign(
        { sub: accountId, email: 'ada@example.com' },
        { algorithm: 'HS256', expiresIn: 900 },
      );
      const credentials = [undefined, 'Bearer not-a-jwt', `Bearer ${expired}`, `Bearer ${foreign}`];

      for (const credential of credentials) {
        const created_ = await call('POST', TASKS, { title: 'A task' }, credential);
        const amended = await call('PATCH', `${TASKS}/${created.id}`, { status: 'done' }, credential);
        const removed = await call('DELETE', `${TASKS}/${created.id}`, undefined, credential);

        expect(created_.status).toBe(401);
        expect((await asError(created_)).code).toBe('unauthorized');
        expect(amended.status).toBe(401);
        expect((await asError(amended)).code).toBe('unauthorized');
        expect(removed.status).toBe(401);
        expect((await asError(removed)).code).toBe('unauthorized');
      }
    });

    it('reads and writes no task for a request that carries no credential', async () => {
      const before = await aTaskCount();

      await call('POST', TASKS, { title: 'A task' });
      await call('PATCH', `${TASKS}/${UNKNOWN_ID}`, { status: 'done' });
      await call('DELETE', `${TASKS}/${UNKNOWN_ID}`);

      expect(await aTaskCount()).toBe(before);
    });
  });

  describe('replacing a task', () => {
    it('answers 200 with the replacement, and the boolean done follows the status', async () => {
      const created = await createTask({ title: 'A task to replace', description: 'Old body' });

      const response = await call(
        'PUT',
        `${TASKS}/${created.id}`,
        { title: 'The replacement', description: 'New body', status: 'done', priority: 'high' },
        `Bearer ${token}`,
      );

      expect(response.status).toBe(200);

      const body = await asTask(response);

      expect(body.title).toBe('The replacement');
      expect(body.description).toBe('New body');
      expect(body.status).toBe('done');
      expect(body.done).toBe(true);
      expect(body.priority).toBe('high');
      expect(body.category).toBeNull();
    });

    it('accepts done on its own and maps it to the lifecycle', async () => {
      const created = await createTask({ title: 'A task made done' });
      const response = await call(
        'PUT',
        `${TASKS}/${created.id}`,
        { title: 'A task made done', done: true },
        `Bearer ${token}`,
      );

      expect(response.status).toBe(200);
      expect((await asTask(response)).status).toBe('done');
      expect((await asTask(await call('GET', `${TASKS}/${created.id}`, undefined, `Bearer ${token}`))).done).toBe(true);
    });

    it('carries archived and refuses a done or archived that is not a boolean', async () => {
      const created = await createTask({ title: 'A task to archive' });

      const archived = await call(
        'PUT',
        `${TASKS}/${created.id}`,
        { title: 'A task to archive', archived: true },
        `Bearer ${token}`,
      );

      expect(archived.status).toBe(200);
      expect((await asTask(archived)).archivedAt).not.toBeNull();

      for (const body of [
        { title: 'A task', done: 'yes' },
        { title: 'A task', archived: 'yes' },
      ]) {
        const refused = await call('PUT', `${TASKS}/${created.id}`, body, `Bearer ${token}`);

        expect(refused.status).toBe(400);
      }
    });

    it('answers 400 for a replacement with no title', async () => {
      const created = await createTask({ title: 'A task with a title' });
      const response = await call('PUT', `${TASKS}/${created.id}`, { description: 'No title' }, `Bearer ${token}`);

      expect(response.status).toBe(400);
      expect((await asError(response)).details?.map((detail) => detail.field)).toContain('title');
    });

    it('answers 404 for a task that does not exist', async () => {
      const response = await call('PUT', `${TASKS}/${UNKNOWN_ID}`, { title: 'Gone' }, `Bearer ${token}`);

      expect(response.status).toBe(404);
    });
  });

  describe('the operational roots', () => {
    it('answers at /, /health and /health/ready', async () => {
      for (const path of ['/', '/health', '/health/ready']) {
        const response = await call('GET', path);

        expect({ path, status: response.status }).toEqual({ path, status: 200 });
      }
    });
  });

  describe('reading a task', () => {
    it('answers 200 with the eight-member representation of a task the caller owns', async () => {
      const created = await createTask({
        title: 'Checkout returns 500 on empty cart',
        description: 'Reproduced on staging',
        status: 'in_progress',
        priority: 'high',
        category: 'bug',
      });

      const response = await call('GET', `${TASKS}/${created.id}`, undefined, `Bearer ${token}`);

      expect(response.status).toBe(200);

      const body = await asTask(response);
      expect(Object.keys(body).sort()).toEqual([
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
      expect(body.id).toBe(created.id);
      expect(body.title).toBe(created.title);
      expect(body.description).toBe(created.description);
      expect(body.status).toBe('in_progress');
      expect(body.priority).toBe('high');
      expect(body.category).toBe('bug');
      expect(body.createdAt).toBe(created.createdAt);
      expect(body.updatedAt).toBe(created.updatedAt);
    });

    it('answers 404 with task_not_found for an identifier that does not exist', async () => {
      const response = await call('GET', `${TASKS}/${UNKNOWN_ID}`, undefined, `Bearer ${token}`);

      expect(response.status).toBe(404);

      const body = await asError(response);
      expect(body.code).toBe('task_not_found');
    });

    it('answers 404 with task_not_found for an identifier that is not an identifier', async () => {
      const response = await call('GET', `${TASKS}/not-an-identifier`, undefined, `Bearer ${token}`);

      expect(response.status).toBe(404);

      const body = await asError(response);
      expect(body.code).toBe('task_not_found');
    });

    it("answers 404 with task_not_found for another account's task", async () => {
      const created = await createTask({ title: 'A task' });
      const stranger = await anAccount('stranger@example.com');

      const response = await call('GET', `${TASKS}/${created.id}`, undefined, `Bearer ${stranger.token}`);

      expect(response.status).toBe(404);

      const body = await asError(response);
      expect(body.code).toBe('task_not_found');
    });
  });

  describe('listing the tasks', () => {
    let dataSource: DataSource;
    let registered = 0;

    beforeAll(async () => {
      dataSource = buildTestDataSource();
      await dataSource.initialize();
    });

    afterAll(async () => {
      if (dataSource.isInitialized) {
        await dataSource.destroy();
      }
    });

    async function anIsolatedAccount(): Promise<{ id: string; token: string }> {
      registered += 1;

      return anAccount(`isolated-${registered}@example.com`);
    }

    async function aStoredTask(
      owner: string,
      title: string,
      overrides: {
        description?: string;
        status?: string;
        priority?: string | null;
        category?: string | null;
        dueAt?: string | null;
        createdAt?: string;
      } = {},
    ): Promise<{ id: string }> {
      const rows = await dataSource.query<{ id: string }[]>(
        'INSERT INTO tasks (owner_id, title, description, status, priority, category, due_at, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING id',
        [
          owner,
          title,
          overrides.description ?? '',
          overrides.status ?? 'open',
          overrides.priority ?? null,
          overrides.category ?? null,
          overrides.dueAt ?? null,
          overrides.createdAt ?? '2026-10-25T09:00:00.000Z',
        ],
      );

      return rows[0] as { id: string };
    }

    async function aPage(query: string, credential: string): Promise<PageBody> {
      const response = await call('GET', `${TASKS}${query}`, undefined, `Bearer ${credential}`);

      expect(response.status).toBe(200);

      return (await response.json()) as PageBody;
    }

    it('answers in the order the caller names, with a task with no date last', async () => {
      const owner = await anIsolatedAccount();

      await aStoredTask(owner.id, 'The task that is due last', { dueAt: '2999-12-25T09:00:00.000Z' });
      await aStoredTask(owner.id, 'The task that is due first', { dueAt: '2020-10-25T09:00:00.000Z' });
      await aStoredTask(owner.id, 'The task with no date');

      const byDue = await aPage('?sort=due', owner.token);

      expect(byDue.items.map((task) => task.title)).toEqual([
        'The task that is due first',
        'The task that is due last',
        'The task with no date',
      ]);
    });

    it('answers 400 for an order it does not know', async () => {
      const owner = await anIsolatedAccount();
      const response = await call('GET', `${TASKS}?sort=by-vibes`, undefined, `Bearer ${owner.token}`);

      expect(response.status).toBe(400);
    });

    it('answers with the tasks that are late, the tasks that are coming and the tasks with no date', async () => {
      const owner = await anIsolatedAccount();

      await aStoredTask(owner.id, 'The late task', { dueAt: '2020-10-25T09:00:00.000Z' });
      await aStoredTask(owner.id, 'The coming task', { dueAt: '2999-10-25T09:00:00.000Z' });
      await aStoredTask(owner.id, 'The task with no date');

      const late = await aPage('?due=overdue', owner.token);
      const coming = await aPage('?due=upcoming', owner.token);
      const undated = await aPage('?due=none', owner.token);

      expect(late.items.map((task) => task.title)).toEqual(['The late task']);
      expect(coming.items.map((task) => task.title)).toEqual(['The coming task']);
      expect(undated.items.map((task) => task.title)).toEqual(['The task with no date']);
    });

    it('refuses a filter that says when a task is due and that it does not know', async () => {
      const owner = await anIsolatedAccount();

      const response = await call('GET', `${TASKS}?due=late`, undefined, `Bearer ${owner.token}`);

      expect(response.status).toBe(400);
    });

    it('answers 200 with the page envelope and the tasks newest first', async () => {
      const owner = await anIsolatedAccount();
      const oldest = await aStoredTask(owner.id, 'The oldest task', { createdAt: '2026-10-25T09:00:00.000Z' });
      const middle = await aStoredTask(owner.id, 'The middle task', { createdAt: '2026-10-25T10:00:00.000Z' });
      const newest = await aStoredTask(owner.id, 'The newest task', { createdAt: '2026-10-25T11:00:00.000Z' });

      const page = await aPage('', owner.token);

      expect(page.page).toBe(1);
      expect(page.pageSize).toBe(20);
      expect(page.total).toBe(3);
      expect(page.totalPages).toBe(1);
      expect(page.items.map((item) => item.id)).toEqual([newest.id, middle.id, oldest.id]);
    });

    it('answers 200 with only the open tasks for a status filter', async () => {
      const owner = await anIsolatedAccount();
      const open = await aStoredTask(owner.id, 'An open task', { status: 'open' });
      await aStoredTask(owner.id, 'A done task', { status: 'done' });

      const page = await aPage('?status=open', owner.token);

      expect(page.items.map((item) => item.id)).toEqual([open.id]);
      expect(page.total).toBe(1);
    });

    it('answers 200 with only the tasks that are both open and bugs', async () => {
      const owner = await anIsolatedAccount();
      const both = await aStoredTask(owner.id, 'An open defect', { status: 'open', category: 'bug' });
      await aStoredTask(owner.id, 'An open chore', { status: 'open', category: 'chore' });
      await aStoredTask(owner.id, 'A done defect', { status: 'done', category: 'bug' });

      const page = await aPage('?status=open&category=bug', owner.token);

      expect(page.items.map((item) => item.id)).toEqual([both.id]);
      expect(page.total).toBe(1);
    });

    it('answers 200 with only the matching task for a search term', async () => {
      const owner = await anIsolatedAccount();
      const matching = await aStoredTask(owner.id, 'Checkout returns 500 on empty cart');
      const byDescription = await aStoredTask(owner.id, 'Rename the logo', {
        description: 'The checkout page needs it',
      });
      const neither = await aStoredTask(owner.id, 'Write the release notes');

      const page = await aPage('?search=checkout', owner.token);

      expect(page.items.map((item) => item.id).sort()).toEqual([matching.id, byDescription.id].sort());
      expect(page.items.map((item) => item.id)).not.toContain(neither.id);
      expect(page.total).toBe(2);
    });

    it('answers 200 with the matching task for a search term in another case', async () => {
      const owner = await anIsolatedAccount();
      const matching = await aStoredTask(owner.id, 'Checkout returns 500 on empty cart');

      const page = await aPage('?search=CHECKOUT', owner.token);

      expect(page.items.map((item) => item.id)).toEqual([matching.id]);
      expect(page.total).toBe(1);
    });

    it('answers 200 with the task whose description matches', async () => {
      const owner = await anIsolatedAccount();
      const matching = await aStoredTask(owner.id, 'Rename the logo', { description: 'The checkout page needs it' });

      const page = await aPage('?search=checkout', owner.token);

      expect(page.items.map((item) => item.id)).toContain(matching.id);
    });

    it('answers 200 with an empty page and the true total for a page beyond the last one', async () => {
      const owner = await anIsolatedAccount();

      await aStoredTask(owner.id, 'A task');
      await aStoredTask(owner.id, 'Another task');
      await aStoredTask(owner.id, 'A third task');

      const page = await aPage('?page=99', owner.token);

      expect(page.items).toEqual([]);
      expect(page.total).toBe(3);
    });

    it('answers 200 with an empty page for an account with no tasks', async () => {
      const owner = await anIsolatedAccount();

      const page = await aPage('', owner.token);

      expect(page.items).toEqual([]);
      expect(page.total).toBe(0);
      expect(page.totalPages).toBe(0);
    });

    it('answers 200 with a total that counts the filtered set and not the whole set', async () => {
      const owner = await anIsolatedAccount();

      for (let index = 0; index < 3; index += 1) {
        await aStoredTask(owner.id, `An open task ${index}`, { status: 'open' });
      }
      await aStoredTask(owner.id, 'A done task', { status: 'done' });

      const page = await aPage('?status=open', owner.token);

      expect(page.total).toBe(3);
      expect(page.items).toHaveLength(3);
    });

    it('answers 200 with twenty distinct tasks out of twenty-five over two pages', async () => {
      const owner = await anIsolatedAccount();

      for (let index = 0; index < 25; index += 1) {
        await aStoredTask(owner.id, `Task ${index}`, {
          createdAt: new Date(Date.UTC(2026, 9, 25, 9, 0, index)).toISOString(),
        });
      }

      const first = await aPage('?page=1&pageSize=10', owner.token);
      const second = await aPage('?page=2&pageSize=10', owner.token);

      expect(first.total).toBe(25);
      expect(second.total).toBe(25);
      expect(first.totalPages).toBe(3);

      const identifiers = [...first.items, ...second.items].map((item) => item.id);
      expect(identifiers).toHaveLength(20);
      expect(new Set(identifiers).size).toBe(20);
    }, 60_000);

    it('answers 200 with a null priority as a present null in a listing item', async () => {
      const owner = await anIsolatedAccount();

      await aStoredTask(owner.id, 'A task');

      const page = await aPage('', owner.token);

      expect(Object.keys(page.items[0] as TaskBody)).toContain('priority');
      expect((page.items[0] as TaskBody).priority).toBeNull();
    });

    it('answers 200 with only the tasks of the calling account', async () => {
      const owner = await anIsolatedAccount();
      const stranger = await anIsolatedAccount();

      await aStoredTask(owner.id, 'Mine');
      await aStoredTask(stranger.id, 'Theirs');

      const page = await aPage('', owner.token);

      expect(page.total).toBe(1);
      expect(page.items.map((item) => item.title)).toEqual(['Mine']);
    });

    it('answers 400 naming pageSize for a page size of one hundred and one', async () => {
      const owner = await anIsolatedAccount();

      const response = await call('GET', `${TASKS}?pageSize=101`, undefined, `Bearer ${owner.token}`);

      expect(response.status).toBe(400);

      const body = await asError(response);
      expect(body.code).toBe('validation_failed');
      expect(fieldsOf(body)).toEqual(['pageSize']);
    });

    it('answers 400 naming page for a page of zero', async () => {
      const owner = await anIsolatedAccount();

      const response = await call('GET', `${TASKS}?page=0`, undefined, `Bearer ${owner.token}`);

      expect(response.status).toBe(400);

      const body = await asError(response);
      expect(body.code).toBe('validation_failed');
      expect(fieldsOf(body)).toEqual(['page']);
    });

    it('answers 400 naming status for a status outside the closed set', async () => {
      const owner = await anIsolatedAccount();

      const response = await call('GET', `${TASKS}?status=opened`, undefined, `Bearer ${owner.token}`);

      expect(response.status).toBe(400);

      const body = await asError(response);
      expect(body.code).toBe('validation_failed');
      expect(fieldsOf(body)).toEqual(['status']);
      expect(body.details?.[0]?.message).toBe('must be one of: open, in_progress, done');
    });

    it('answers 400 naming the parameter for a parameter the listing does not accept', async () => {
      const owner = await anIsolatedAccount();

      const response = await call('GET', `${TASKS}?unknown=1`, undefined, `Bearer ${owner.token}`);

      expect(response.status).toBe(400);

      const body = await asError(response);
      expect(body.code).toBe('validation_failed');
      expect(fieldsOf(body)).toEqual(['unknown']);
    });

    it('answers 401 on both read routes for every way of failing to present a credential', async () => {
      const owner = await anIsolatedAccount();
      const expired = new JwtService({ secret: TEST_JWT_SECRET }).sign(
        { sub: owner.id, email: 'isolated@example.com' },
        { algorithm: 'HS256', expiresIn: -60 },
      );
      const credentials = [undefined, 'Bearer not-a-jwt', `Bearer ${expired}`];

      for (const credential of credentials) {
        const listed = await call('GET', TASKS, undefined, credential);
        const read = await call('GET', `${TASKS}/${UNKNOWN_ID}`, undefined, credential);

        expect(listed.status).toBe(401);
        expect((await asError(listed)).code).toBe('unauthorized');
        expect(read.status).toBe(401);
        expect((await asError(read)).code).toBe('unauthorized');
      }
    });
  });

  describe('the ownership isolation', () => {
    let routes: TaskRoute[];
    let stranger: { id: string; token: string };
    const exercised = new Set<string>();

    beforeAll(async () => {
      routes = await liveTaskRoutes();
      stranger = await anAccount('isolation-stranger@example.com');
    }, 60_000);

    function bodyFor(route: TaskRoute): unknown {
      if (route.method === 'PATCH') {
        return { status: 'done' };
      }

      return route.method === 'PUT' ? { title: 'A replacement', status: 'done' } : undefined;
    }

    function isTheProviderRoute(route: TaskRoute): boolean {
      return route.method === 'POST' && (route.path.endsWith('/classify') || route.path.endsWith('/decisions'));
    }

    it("answers another account's task exactly as it answers an identifier that never existed", async () => {
      const created = await createTask({ title: 'A task' });
      const addressed = routes.filter((route) => addressesOneTask(route) && !isTheProviderRoute(route));

      expect(addressed.length).toBeGreaterThan(0);

      for (const route of addressed) {
        const foreign = await call(
          route.method,
          pathWithIdentifier(route, created.id),
          bodyFor(route),
          `Bearer ${stranger.token}`,
        );
        const unknown = await call(
          route.method,
          pathWithIdentifier(route, UNKNOWN_ID),
          bodyFor(route),
          `Bearer ${stranger.token}`,
        );
        const foreignBody = await asError(foreign);
        const unknownBody = await asError(unknown);

        expect(foreign.status).toBe(404);
        expect(unknown.status).toBe(404);
        expect(foreignBody.code).toBe('task_not_found');
        expect(foreignBody.code).toBe(unknownBody.code);
        expect(foreignBody.message).toBe(unknownBody.message);
        expect(foreignBody.details).toEqual(unknownBody.details);
        expect(Object.keys(foreignBody).sort()).toEqual(Object.keys(unknownBody).sort());
        expect(foreignBody.path).not.toBe(unknownBody.path);
        expect(foreignBody.requestId).not.toBe(unknownBody.requestId);

        exercised.add(routeName(route));
      }
    });

    it('answers a provider request about another account the same way it answers an unknown one', async () => {
      const created = await createTask({ title: 'A task' });
      const asked = routes.filter((candidate) => isTheProviderRoute(candidate));

      expect(asked.length).toBeGreaterThan(0);

      for (const route of asked) {
        const foreign = await call(
          route.method,
          pathWithIdentifier(route, created.id),
          undefined,
          `Bearer ${stranger.token}`,
        );
        const unknown = await call(
          route.method,
          pathWithIdentifier(route, UNKNOWN_ID),
          undefined,
          `Bearer ${stranger.token}`,
        );
        const foreignBody = await asError(foreign);
        const unknownBody = await asError(unknown);

        const decides = route.path.endsWith('/decisions');
        const status = decides ? 503 : 404;
        const code = decides ? 'ai_disabled' : 'task_not_found';

        expect(foreign.status).toBe(status);
        expect(unknown.status).toBe(status);
        expect(foreignBody.code).toBe(code);
        expect(foreignBody.code).toBe(unknownBody.code);
        expect(foreignBody.message).toBe(unknownBody.message);
        expect(foreignBody.details).toEqual(unknownBody.details);

        exercised.add(routeName(route));
      }
    });

    it('answers 404 task_not_found, and neither 401 nor 403, for a valid token of another account', async () => {
      const created = await createTask({ title: 'A task' });

      const response = await call('GET', `${TASKS}/${created.id}`, undefined, `Bearer ${stranger.token}`);

      expect(response.status).toBe(404);
      expect(response.status).not.toBe(401);
      expect(response.status).not.toBe(403);
      expect((await asError(response)).code).toBe('task_not_found');
    });

    it('answers an identifier that is not an identifier exactly as it answers one that never existed', async () => {
      const malformed = await call('GET', `${TASKS}/not-an-identifier`, undefined, `Bearer ${stranger.token}`);
      const absent = await call('GET', `${TASKS}/${UNKNOWN_ID}`, undefined, `Bearer ${stranger.token}`);
      const malformedBody = await asError(malformed);
      const absentBody = await asError(absent);

      expect(malformed.status).toBe(404);
      expect(absent.status).toBe(404);
      expect(malformedBody.code).toBe('task_not_found');
      expect(malformedBody.code).toBe(absentBody.code);
      expect(malformedBody.message).toBe(absentBody.message);
      expect(malformedBody.details).toEqual(absentBody.details);
    });

    it('answers 401 without a credential and 404 route_not_found for an unknown path, and neither says anything about a task', async () => {
      const created = await createTask({ title: 'A task nobody else may read' });

      const withoutCredential = await call('GET', `${TASKS}/${created.id}`);
      const unknownPath = await call('GET', '/api/v1/tasks-that-do-not-exist', undefined, `Bearer ${stranger.token}`);
      const withoutCredentialText = await withoutCredential.text();
      const unknownPathText = await unknownPath.text();

      expect(withoutCredential.status).toBe(401);
      expect((JSON.parse(withoutCredentialText) as ErrorBody).code).toBe('unauthorized');
      expect(unknownPath.status).toBe(404);
      expect((JSON.parse(unknownPathText) as ErrorBody).code).toBe('route_not_found');
      expect(withoutCredentialText).not.toContain(created.title);
      expect(unknownPathText).not.toContain(created.id);
      expect(unknownPathText).not.toContain(created.title);
    });

    it('answers 401 for an expired token and for a token signed with the wrong secret, and reads no task', async () => {
      const created = await createTask({ title: 'A task nobody else may read' });
      const expired = new JwtService({ secret: TEST_JWT_SECRET }).sign(
        { sub: accountId, email: 'ada@example.com' },
        { algorithm: 'HS256', expiresIn: -60 },
      );
      const foreign = new JwtService({ secret: 'another-signing-secret-that-is-long-enough' }).sign(
        { sub: accountId, email: 'ada@example.com' },
        { algorithm: 'HS256', expiresIn: 900 },
      );
      const before = await aTaskCount();

      for (const credential of [`Bearer ${expired}`, `Bearer ${foreign}`]) {
        const response = await call('GET', `${TASKS}/${created.id}`, undefined, credential);
        const text = await response.text();

        expect(response.status).toBe(401);
        expect((JSON.parse(text) as ErrorBody).code).toBe('unauthorized');
        expect(text).not.toContain(created.title);
      }

      expect(await aTaskCount()).toBe(before);
    });

    it('lists only the tasks of the calling account, for two accounts in turn', async () => {
      const owner = await anAccount('isolation-owner@example.com');
      const other = await anAccount('isolation-other@example.com');
      const mine = await call('POST', TASKS, { title: 'Mine' }, `Bearer ${owner.token}`);
      const theirs = await call('POST', TASKS, { title: 'Theirs' }, `Bearer ${other.token}`);

      expect(mine.status).toBe(201);
      expect(theirs.status).toBe(201);

      const mineId = ((await mine.json()) as TaskBody).id;
      const theirsId = ((await theirs.json()) as TaskBody).id;
      const ownerPage = await call('GET', TASKS, undefined, `Bearer ${owner.token}`);
      const otherPage = await call('GET', TASKS, undefined, `Bearer ${other.token}`);

      expect(ownerPage.status).toBe(200);
      expect(otherPage.status).toBe(200);

      const ownerBody = (await ownerPage.json()) as PageBody;
      const otherBody = (await otherPage.json()) as PageBody;

      expect(ownerBody.items.map((item) => item.id)).toEqual([mineId]);
      expect(otherBody.items.map((item) => item.id)).toEqual([theirsId]);

      const listing = routes.find((route) => route.path === TASKS && route.method === 'GET');

      if (listing === undefined) {
        throw new Error('the catalogue holds no listing route');
      }

      exercised.add(routeName(listing));
    });

    it('exercises every route the catalogue says is a task route', () => {
      expect(routes.length).toBeGreaterThan(0);
      expect(new Set(exercised)).toEqual(new Set(routes.map(routeName)));
    });
  });

  describe('the capability switched off', () => {
    it('answers a classification with the fallback and records it in the history', async () => {
      const created = await createTask({ title: 'A task to classify' });
      const classified = await call('POST', `${TASKS}/${created.id}/classify`, undefined, `Bearer ${token}`);
      const body = (await classified.json()) as { classification: { category: string; model: string } };

      expect(classified.status).toBe(200);
      expect(body.classification.category).toBe('other');
      expect(body.classification.model).toBe('');

      const history = await call('GET', `${TASKS}/${created.id}/classifications`, undefined, `Bearer ${token}`);
      const historyBody = (await history.json()) as { items: unknown[]; total: number };

      expect(history.status).toBe(200);
      expect(historyBody.total).toBe(1);
    });
  });
});

describe('the read routes with the database unreachable', () => {
  let service: RunningService;

  beforeAll(async () => {
    ensureBuilt();
    service = await startService(await freePort(), { DATABASE_PORT: String(await freePort()) });
  }, 120_000);

  afterAll(async () => {
    await service?.stop();
  });

  it('answers 500 with the internal-error code and tells the caller nothing about the database', async () => {
    const token = new JwtService({ secret: TEST_JWT_SECRET }).sign(
      { sub: '7c9e6679-7425-40de-944b-e07fc1f90ae7', email: 'ada@example.com' },
      { algorithm: 'HS256', expiresIn: 900 },
    );

    const calls = [
      { method: 'GET', path: TASKS },
      { method: 'GET', path: `${TASKS}/${UNKNOWN_ID}` },
      { method: 'POST', path: `${TASKS}/${UNKNOWN_ID}/classify` },
    ];

    for (const call of calls) {
      const response = await fetch(`http://127.0.0.1:${service.port}${call.path}`, {
        method: call.method,
        headers: { authorization: `Bearer ${token}` },
      });

      expect(response.status).toBe(500);

      const text = await response.text();
      expect(text).toContain('internal_error');
      expect(text).not.toContain('at ');
      expect(text).not.toContain('SELECT');
      expect(text).not.toContain('a-test-password');
    }
  });
});
