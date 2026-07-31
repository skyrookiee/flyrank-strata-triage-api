import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { Response } from 'supertest';
import { DataSource } from 'typeorm';
import { RateLimiter } from '../../src/capabilities/ai-triage/limits/rate-limiter';
import { createAccount } from '../support/account';
import { TEST_JWT_SECRET } from '../support/example-environment';
import { registerTaskApplication } from '../support/task-application';

const TASKS = '/api/v1/tasks';
const ME = '/api/v1/auth/me';
const UNKNOWN_ID = '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f';
const MAXIMUM_BODY_BYTES = 65_536;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TASK_MEMBERS = [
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
];
const PAGE_MEMBERS = ['items', 'page', 'pageSize', 'total', 'totalPages'];

const ENVELOPE_MEMBERS = ['code', 'details', 'message', 'path', 'requestId', 'statusCode', 'timestamp'];

interface TaskBody {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: string;
  readonly priority: string | null;
  readonly category: string | null;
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

interface Account {
  readonly id: string;
  readonly email: string;
  readonly token: string;
}

interface TaskRow {
  readonly id: string;
  readonly owner_id: string;
  readonly title: string;
  readonly description: string;
  readonly status: string;
  readonly priority: string | null;
  readonly category: string | null;
  readonly created_at: Date;
  readonly updated_at: Date;
}

const NEGATIVE_PARAMETERS: [string, string][] = [
  ['pageSize=101', 'pageSize'],
  ['page=0', 'page'],
  ['status=opened', 'status'],
  ['category=ui-polish', 'category'],
  ['priority=urgent', 'priority'],
  ['unsupported=1', 'unsupported'],
];

describe('the task journey over HTTP', () => {
  const started = registerTaskApplication();
  let accounts = 0;

  async function call(method: string, path: string, body?: unknown, credential?: string): Promise<Response> {
    const agent = request(started().server);
    let pending = agent.get(path);

    if (method === 'POST') {
      pending = agent.post(path);
    } else if (method === 'PATCH') {
      pending = agent.patch(path);
    } else if (method === 'DELETE') {
      pending = agent.delete(path);
    } else if (method !== 'GET') {
      throw new Error(`the method "${method}" is not one this suite sends`);
    }

    if (body !== undefined) {
      pending.set('content-type', 'application/json').send(body as object);
    }

    if (credential !== undefined) {
      pending.set('authorization', credential);
    }

    return pending;
  }

  async function anAccount(label: string): Promise<Account> {
    accounts += 1;
    const email = `journey-${label}-${accounts}@example.com`;
    const account = await createAccount(started().server, email);

    expect(account.registrationStatus).toBe(201);
    expect(account.loginStatus).toBe(200);
    expect((account.login as { tokenType: string }).tokenType).toBe('Bearer');

    return { id: account.id, email, token: account.token };
  }

  async function createTask(token: string, body: unknown): Promise<TaskBody> {
    const response = await call('POST', TASKS, body, `Bearer ${token}`);

    expect(response.status).toBe(201);

    return response.body as TaskBody;
  }

  function expectTask(body: unknown): TaskBody {
    expect(Object.keys(body as object).sort()).toEqual(TASK_MEMBERS);

    return body as TaskBody;
  }

  function expectEnvelope(response: Response, status: number, code: string, path?: string): ErrorBody {
    expect(response.status).toBe(status);
    expect(Object.keys(response.body).sort()).toEqual(ENVELOPE_MEMBERS);

    const body = response.body as ErrorBody;

    expect(body.statusCode).toBe(status);
    expect(body.code).toBe(code);
    expect(body.message.length).toBeGreaterThan(0);
    expect(body.timestamp.length).toBeGreaterThan(0);
    expect(body.requestId).toBe(response.headers['x-request-id']);

    if (path !== undefined) {
      expect(body.path).toBe(path);
    }

    return body;
  }

  function expectDetails(body: ErrorBody, fields: string[]): void {
    expect(body.details).not.toBeNull();
    expect(Array.isArray(body.details)).toBe(true);
    expect((body.details ?? []).map((detail) => detail.field).sort()).toEqual([...fields].sort());

    for (const detail of body.details ?? []) {
      expect(Object.keys(detail).sort()).toEqual(['field', 'message']);
      expect(detail.message.length).toBeGreaterThan(0);
    }
  }

  async function aTaskRow(id: string): Promise<TaskRow | undefined> {
    const rows = await started().app.get(DataSource).query<TaskRow[]>('SELECT * FROM tasks WHERE id = $1', [id]);

    return rows[0];
  }

  async function aTaskCount(ownerId: string): Promise<number> {
    const rows = await started()
      .app.get(DataSource)
      .query<{ count: string }[]>('SELECT count(*) FROM tasks WHERE owner_id = $1', [ownerId]);

    return Number(rows[0]?.count ?? 0);
  }

  async function afterTheClockHasMoved(past: string): Promise<void> {
    const mark = new Date(past).getTime();

    while (Date.now() <= mark) {
      await new Promise((resolve) => {
        setTimeout(resolve, 1);
      });
    }
  }

  describe('the session a caller begins with', () => {
    it('registers an account and logs in through the published routes', async () => {
      const account = await anAccount('session');

      const current = await call('GET', ME, undefined, `Bearer ${account.token}`);

      expect(current.status).toBe(200);
      expect(current.body.id).toBe(account.id);
      expect(current.body.email).toBe(account.email);
    });

    it('accepts the token the login route issued on every task route', async () => {
      const account = await anAccount('every-route');
      const credential = `Bearer ${account.token}`;

      const listing = await call('GET', TASKS, undefined, credential);
      const created = await call('POST', TASKS, { title: 'Accepted everywhere' }, credential);
      const taskId = (created.body as TaskBody).id;
      const read = await call('GET', `${TASKS}/${taskId}`, undefined, credential);
      const amended = await call('PATCH', `${TASKS}/${taskId}`, { title: 'Still accepted' }, credential);
      const deleted = await call('DELETE', `${TASKS}/${taskId}`, undefined, credential);

      expect([listing.status, created.status, read.status, amended.status, deleted.status]).toEqual([
        200, 201, 200, 200, 204,
      ]);
      expect(await aTaskCount(account.id)).toBe(0);
    });
  });

  describe('creating a task', () => {
    it('answers 201 with exactly the eight members and the contract defaults', async () => {
      const account = await anAccount('create');

      const response = await call(
        'POST',
        TASKS,
        { title: '  Checkout returns 500 on empty cart  ', description: 'The cart is empty' },
        `Bearer ${account.token}`,
      );

      expect(response.status).toBe(201);

      const task = expectTask(response.body);

      expect(task.id).toMatch(UUID);
      expect(task.title).toBe('Checkout returns 500 on empty cart');
      expect(task.description).toBe('The cart is empty');
      expect(task.status).toBe('open');
      expect(task.priority).toBeNull();
      expect(task.category).toBeNull();
      expect(task.createdAt).toBe(task.updatedAt);
      expect(Number.isNaN(Date.parse(task.createdAt))).toBe(false);
    });

    it('answers 201 with every submitted value', async () => {
      const account = await anAccount('create-values');

      const response = await call(
        'POST',
        TASKS,
        {
          title: 'A triage candidate',
          description: 'The provider has not seen it',
          status: 'in_progress',
          priority: 'high',
          category: 'bug',
        },
        `Bearer ${account.token}`,
      );

      expect(response.status).toBe(201);

      const task = expectTask(response.body);

      expect(task.status).toBe('in_progress');
      expect(task.priority).toBe('high');
      expect(task.category).toBe('bug');
    });

    it('answers 400 naming the title for a body with no title', async () => {
      const account = await anAccount('create-no-title');

      const response = await call('POST', TASKS, { description: 'A task with no title' }, `Bearer ${account.token}`);
      const body = expectEnvelope(response, 400, 'validation_failed', TASKS);

      expectDetails(body, ['title']);
      expect(await aTaskCount(account.id)).toBe(0);
    });

    it('answers 400 naming the title for a title of whitespace', async () => {
      const account = await anAccount('create-blank-title');

      const response = await call('POST', TASKS, { title: '   ' }, `Bearer ${account.token}`);
      const body = expectEnvelope(response, 400, 'validation_failed', TASKS);

      expectDetails(body, ['title']);
      expect(await aTaskCount(account.id)).toBe(0);
    });

    it('answers 400 naming the title for a title of two hundred and one characters', async () => {
      const account = await anAccount('create-long-title');

      const response = await call('POST', TASKS, { title: 'x'.repeat(201) }, `Bearer ${account.token}`);
      const body = expectEnvelope(response, 400, 'validation_failed', TASKS);

      expectDetails(body, ['title']);
      expect(await aTaskCount(account.id)).toBe(0);
    });

    it('answers 400 naming the status for a status outside the closed set', async () => {
      const account = await anAccount('create-unknown-status');

      const response = await call('POST', TASKS, { title: 'A title', status: 'archived' }, `Bearer ${account.token}`);
      const body = expectEnvelope(response, 400, 'validation_failed', TASKS);

      expectDetails(body, ['status']);
      expect(await aTaskCount(account.id)).toBe(0);
    });

    it('answers 400 naming the priority for a priority outside the closed set', async () => {
      const account = await anAccount('create-unknown-priority');

      const response = await call('POST', TASKS, { title: 'A title', priority: 'urgent' }, `Bearer ${account.token}`);
      const body = expectEnvelope(response, 400, 'validation_failed', TASKS);

      expectDetails(body, ['priority']);
      expect(await aTaskCount(account.id)).toBe(0);
    });

    it('answers 400 naming the category for a category outside the closed set', async () => {
      const account = await anAccount('create-unknown-category');

      const response = await call(
        'POST',
        TASKS,
        { title: 'A title', category: 'ui-polish' },
        `Bearer ${account.token}`,
      );
      const body = expectEnvelope(response, 400, 'validation_failed', TASKS);

      expectDetails(body, ['category']);
      expect(await aTaskCount(account.id)).toBe(0);
    });

    it('answers 400 naming the title and the status for a blank title and an unknown status', async () => {
      const account = await anAccount('create-two-problems');

      const response = await call('POST', TASKS, { title: '  ', status: 'archived' }, `Bearer ${account.token}`);
      const body = expectEnvelope(response, 400, 'validation_failed', TASKS);

      expectDetails(body, ['title', 'status']);
      expect(await aTaskCount(account.id)).toBe(0);
    });

    it('answers 400 naming all three fields in one response', async () => {
      const account = await anAccount('create-three-problems');

      const response = await call(
        'POST',
        TASKS,
        { title: 'A title', status: 'archived', priority: 'urgent', category: 'ui-polish' },
        `Bearer ${account.token}`,
      );
      const body = expectEnvelope(response, 400, 'validation_failed', TASKS);

      expectDetails(body, ['status', 'priority', 'category']);
      expect(await aTaskCount(account.id)).toBe(0);
    });

    it('answers 400 naming the owner member and creates no task', async () => {
      const account = await anAccount('create-owner-member');

      const response = await call(
        'POST',
        TASKS,
        { title: 'Claimed by someone', ownerId: account.id },
        `Bearer ${account.token}`,
      );
      const body = expectEnvelope(response, 400, 'validation_failed', TASKS);

      expectDetails(body, ['ownerId']);
      expect(await aTaskCount(account.id)).toBe(0);
    });

    it('answers 413 for a body that is larger than the configured maximum', async () => {
      const account = await anAccount('create-too-large');

      const response = await call(
        'POST',
        TASKS,
        { title: 'A title', description: 'x'.repeat(MAXIMUM_BODY_BYTES) },
        `Bearer ${account.token}`,
      );
      const body = expectEnvelope(response, 413, 'payload_too_large', TASKS);

      expect(body.details).toBeNull();
      expect(await aTaskCount(account.id)).toBe(0);
    });
  });

  describe('reading a task', () => {
    it('answers 200 with exactly the eight members for a task the caller owns', async () => {
      const account = await anAccount('read');
      const created = await createTask(account.token, { title: 'A task to read', description: 'With a description' });

      const response = await call('GET', `${TASKS}/${created.id}`, undefined, `Bearer ${account.token}`);

      expect(response.status).toBe(200);

      const task = expectTask(response.body);

      expect(task.id).toBe(created.id);
      expect(task.title).toBe('A task to read');
      expect(task.description).toBe('With a description');
    });

    it('answers 404 task_not_found for an identifier that never existed', async () => {
      const account = await anAccount('read-absent');

      const response = await call('GET', `${TASKS}/${UNKNOWN_ID}`, undefined, `Bearer ${account.token}`);
      const body = expectEnvelope(response, 404, 'task_not_found', `${TASKS}/${UNKNOWN_ID}`);

      expect(body.details).toBeNull();
    });
  });

  describe('amending a task', () => {
    it('answers 200 with the updated representation and a later updatedAt', async () => {
      const account = await anAccount('amend');
      const created = await createTask(account.token, { title: 'Before' });

      await afterTheClockHasMoved(created.createdAt);

      const response = await call(
        'PATCH',
        `${TASKS}/${created.id}`,
        { title: 'After', status: 'in_progress' },
        `Bearer ${account.token}`,
      );

      expect(response.status).toBe(200);

      const task = expectTask(response.body);

      expect(task.title).toBe('After');
      expect(task.status).toBe('in_progress');
      expect(task.createdAt).toBe(created.createdAt);
      expect(Date.parse(task.updatedAt)).toBeGreaterThan(Date.parse(created.updatedAt));
    });

    it('leaves the members it did not name alone', async () => {
      const account = await anAccount('amend-rest');
      const created = await createTask(account.token, {
        title: 'Keep the rest',
        description: 'Unchanged',
        priority: 'medium',
        category: 'chore',
      });

      const response = await call(
        'PATCH',
        `${TASKS}/${created.id}`,
        { title: 'Only the title changes' },
        `Bearer ${account.token}`,
      );

      expect(response.status).toBe(200);

      const task = expectTask(response.body);

      expect(task.title).toBe('Only the title changes');
      expect(task.description).toBe('Unchanged');
      expect(task.priority).toBe('medium');
      expect(task.category).toBe('chore');
      expect(task.status).toBe('open');
    });

    it('answers 200 with a cleared category', async () => {
      const account = await anAccount('amend-clear');
      const created = await createTask(account.token, { title: 'Has a category', category: 'bug' });

      const response = await call('PATCH', `${TASKS}/${created.id}`, { category: null }, `Bearer ${account.token}`);

      expect(response.status).toBe(200);
      expect(expectTask(response.body).category).toBeNull();
    });

    it('answers 200 when a done task is reopened', async () => {
      const account = await anAccount('amend-reopen');
      const created = await createTask(account.token, { title: 'Done once', status: 'done' });

      const response = await call('PATCH', `${TASKS}/${created.id}`, { status: 'open' }, `Bearer ${account.token}`);

      expect(response.status).toBe(200);
      expect(expectTask(response.body).status).toBe('open');
    });

    it('answers 400 for a body that names no updatable field', async () => {
      const account = await anAccount('amend-nothing');
      const created = await createTask(account.token, { title: 'Unchanged' });

      const response = await call('PATCH', `${TASKS}/${created.id}`, {}, `Bearer ${account.token}`);
      const body = expectEnvelope(response, 400, 'validation_failed', `${TASKS}/${created.id}`);

      expectDetails(body, ['body']);
    });

    it('answers 400 naming the member that cannot be updated', async () => {
      const account = await anAccount('amend-id');
      const created = await createTask(account.token, { title: 'Unchanged' });

      const response = await call(
        'PATCH',
        `${TASKS}/${created.id}`,
        { id: '7c9e6679-7425-40de-944b-e07fc1f90ae7' },
        `Bearer ${account.token}`,
      );
      const body = expectEnvelope(response, 400, 'validation_failed', `${TASKS}/${created.id}`);

      expectDetails(body, ['id']);
    });

    it('leaves the task untouched when the amendment is refused', async () => {
      const account = await anAccount('amend-refused');
      const created = await createTask(account.token, { title: 'Untouched' });

      const response = await call('PATCH', `${TASKS}/${created.id}`, { title: '   ' }, `Bearer ${account.token}`);

      expect(response.status).toBe(400);

      const after = await call('GET', `${TASKS}/${created.id}`, undefined, `Bearer ${account.token}`);
      const task = expectTask(after.body);

      expect(task.title).toBe('Untouched');
      expect(task.updatedAt).toBe(created.updatedAt);
    });
  });

  describe('deleting a task', () => {
    it('answers 204 with an empty body', async () => {
      const account = await anAccount('delete');
      const created = await createTask(account.token, { title: 'To delete' });

      const response = await call('DELETE', `${TASKS}/${created.id}`, undefined, `Bearer ${account.token}`);

      expect(response.status).toBe(204);
      expect(response.text).toBe('');
      expect(await aTaskCount(account.id)).toBe(0);
    });

    it('answers 204 and then 404 task_not_found for a task that is deleted twice', async () => {
      const account = await anAccount('delete-twice');
      const created = await createTask(account.token, { title: 'Deleted once' });

      const first = await call('DELETE', `${TASKS}/${created.id}`, undefined, `Bearer ${account.token}`);
      const second = await call('DELETE', `${TASKS}/${created.id}`, undefined, `Bearer ${account.token}`);

      expect(first.status).toBe(204);
      expect(first.text).toBe('');
      expectEnvelope(second, 404, 'task_not_found', `${TASKS}/${created.id}`);
    });
  });

  describe('listing the tasks', () => {
    it('answers 200 with the page envelope and the tasks newest first', async () => {
      const account = await anAccount('listing');
      const first = await createTask(account.token, { title: 'The first task' });

      await afterTheClockHasMoved(first.createdAt);

      const second = await createTask(account.token, { title: 'The second task' });

      await afterTheClockHasMoved(second.createdAt);

      const third = await createTask(account.token, { title: 'The third task' });

      const response = await call('GET', TASKS, undefined, `Bearer ${account.token}`);

      expect(response.status).toBe(200);
      expect(Object.keys(response.body).sort()).toEqual(PAGE_MEMBERS);

      const page = response.body as PageBody;

      expect(page.items.map((item) => item.id)).toEqual([third.id, second.id, first.id]);
      expect(page.page).toBe(1);
      expect(page.pageSize).toBe(20);
      expect(page.total).toBe(3);
      expect(page.totalPages).toBe(1);

      for (const item of page.items) {
        expectTask(item);
      }
    });

    it('answers 200 with only the tasks that match the status filter', async () => {
      const account = await anAccount('filter-status');
      const open = await createTask(account.token, { title: 'Still open', status: 'open' });

      await createTask(account.token, { title: 'Already done', status: 'done' });
      await createTask(account.token, { title: 'Under way', status: 'in_progress' });

      const response = await call('GET', `${TASKS}?status=open`, undefined, `Bearer ${account.token}`);

      expect(response.status).toBe(200);

      const page = response.body as PageBody;

      expect(page.items.map((item) => item.id)).toEqual([open.id]);
      expect(page.total).toBe(1);
      expect(page.totalPages).toBe(1);
    });

    it('answers 200 with only the tasks that match the category filter', async () => {
      const account = await anAccount('filter-category');
      const bug = await createTask(account.token, { title: 'A bug', category: 'bug' });

      await createTask(account.token, { title: 'A feature', category: 'feature' });
      await createTask(account.token, { title: 'No category' });

      const response = await call('GET', `${TASKS}?category=bug`, undefined, `Bearer ${account.token}`);

      expect(response.status).toBe(200);

      const page = response.body as PageBody;

      expect(page.items.map((item) => item.id)).toEqual([bug.id]);
      expect(page.total).toBe(1);
      expect(page.totalPages).toBe(1);
    });

    it('answers 200 with only the tasks that match the priority filter', async () => {
      const account = await anAccount('filter-priority');
      const high = await createTask(account.token, { title: 'Important', priority: 'high' });

      await createTask(account.token, { title: 'Lowly', priority: 'low' });
      await createTask(account.token, { title: 'No priority' });

      const response = await call('GET', `${TASKS}?priority=high`, undefined, `Bearer ${account.token}`);

      expect(response.status).toBe(200);

      const page = response.body as PageBody;

      expect(page.items.map((item) => item.id)).toEqual([high.id]);
      expect(page.total).toBe(1);
      expect(page.totalPages).toBe(1);
    });

    it('answers 200 with the tasks that match two filters together', async () => {
      const account = await anAccount('filter-two');
      const both = await createTask(account.token, {
        title: 'Open and a bug',
        status: 'open',
        category: 'bug',
      });

      await createTask(account.token, { title: 'Open and a feature', status: 'open', category: 'feature' });
      await createTask(account.token, { title: 'Done and a bug', status: 'done', category: 'bug' });

      const response = await call('GET', `${TASKS}?status=open&category=bug`, undefined, `Bearer ${account.token}`);

      expect(response.status).toBe(200);

      const page = response.body as PageBody;

      expect(page.items.map((item) => item.id)).toEqual([both.id]);
      expect(page.total).toBe(1);
      expect(page.totalPages).toBe(1);
    });

    it('answers 200 with only the task that matches a search term', async () => {
      const account = await anAccount('filter-search');
      const checkout = await createTask(account.token, { title: 'Checkout returns 500 on empty cart' });

      await createTask(account.token, { title: 'Rename the logo' });

      const response = await call('GET', `${TASKS}?search=checkout`, undefined, `Bearer ${account.token}`);

      expect(response.status).toBe(200);

      const page = response.body as PageBody;

      expect(page.items.map((item) => item.id)).toEqual([checkout.id]);
      expect(page.total).toBe(1);
      expect(page.totalPages).toBe(1);
    });

    it('answers 200 with twenty distinct tasks out of twenty-five over two pages', async () => {
      const account = await anAccount('pages');

      for (let index = 0; index < 25; index += 1) {
        await createTask(account.token, { title: `Task number ${index}` });
      }

      const first = await call('GET', `${TASKS}?page=1&pageSize=10`, undefined, `Bearer ${account.token}`);
      const second = await call('GET', `${TASKS}?page=2&pageSize=10`, undefined, `Bearer ${account.token}`);

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);

      const firstPage = first.body as PageBody;
      const secondPage = second.body as PageBody;
      const ids = [...firstPage.items.map((item) => item.id), ...secondPage.items.map((item) => item.id)];

      expect(firstPage.items).toHaveLength(10);
      expect(secondPage.items).toHaveLength(10);
      expect(ids).toHaveLength(20);
      expect(new Set(ids).size).toBe(20);
      expect(firstPage.total).toBe(25);
      expect(secondPage.total).toBe(25);
      expect(firstPage.totalPages).toBe(3);
      expect(secondPage.totalPages).toBe(3);
    });

    it('answers 200 with an empty page and the true total for a page beyond the last one', async () => {
      const account = await anAccount('beyond');
      await createTask(account.token, { title: 'The first task' });
      await createTask(account.token, { title: 'The second task' });
      await createTask(account.token, { title: 'The third task' });

      const response = await call('GET', `${TASKS}?page=99&pageSize=10`, undefined, `Bearer ${account.token}`);

      expect(response.status).toBe(200);

      const page = response.body as PageBody;

      expect(page.items).toEqual([]);
      expect(page.page).toBe(99);
      expect(page.pageSize).toBe(10);
      expect(page.total).toBe(3);
      expect(page.totalPages).toBe(1);
    });

    it('answers 200 with an empty page, a total of zero and no pages for an account with no tasks', async () => {
      const account = await anAccount('empty-listing');

      const response = await call('GET', TASKS, undefined, `Bearer ${account.token}`);

      expect(response.status).toBe(200);

      const page = response.body as PageBody;

      expect(page.items).toEqual([]);
      expect(page.total).toBe(0);
      expect(page.totalPages).toBe(0);
    });

    it.each(NEGATIVE_PARAMETERS)(
      'answers 400 naming %s as the offending parameter and never an empty page',
      async (query, field) => {
        const account = await anAccount(`negative-${field}`);
        await createTask(account.token, { title: 'A task a wrong parameter would have hidden' });

        const response = await call('GET', `${TASKS}?${query}`, undefined, `Bearer ${account.token}`);
        const body = expectEnvelope(response, 400, 'validation_failed', TASKS);

        expectDetails(body, [field]);
        expect(Object.keys(response.body)).not.toContain('items');
      },
    );
  });

  describe('the credential a task route demands', () => {
    const routes: [string, string, unknown][] = [
      ['GET', TASKS, undefined],
      ['POST', TASKS, { title: 'A task that must not be created' }],
      ['GET', `${TASKS}/${UNKNOWN_ID}`, undefined],
      ['PATCH', `${TASKS}/${UNKNOWN_ID}`, { title: 'A title' }],
      ['DELETE', `${TASKS}/${UNKNOWN_ID}`, undefined],
    ];

    it('answers 401 unauthorized for a request that carries no credential', async () => {
      const account = await anAccount('no-credential');
      const before = await aTaskCount(account.id);

      for (const [method, path, body] of routes) {
        const response = await call(method, path, body);
        const envelope = expectEnvelope(response, 401, 'unauthorized', path);

        expect(envelope.details).toBeNull();
      }

      expect(await aTaskCount(account.id)).toBe(before);
    });

    it('answers 401 unauthorized for a malformed credential', async () => {
      const account = await anAccount('malformed-credential');
      const before = await aTaskCount(account.id);

      for (const [method, path, body] of routes) {
        const response = await call(method, path, body, 'Bearer not-a-token');
        const envelope = expectEnvelope(response, 401, 'unauthorized', path);

        expect(envelope.details).toBeNull();
      }

      expect(await aTaskCount(account.id)).toBe(before);
    });

    it('answers 401 unauthorized for an expired credential', async () => {
      const account = await anAccount('expired-credential');
      const expired = new JwtService({ secret: TEST_JWT_SECRET }).sign(
        { sub: account.id, email: account.email },
        { algorithm: 'HS256', expiresIn: -60 },
      );
      const before = await aTaskCount(account.id);

      for (const [method, path, body] of routes) {
        const response = await call(method, path, body, `Bearer ${expired}`);
        const envelope = expectEnvelope(response, 401, 'unauthorized', path);

        expect(envelope.details).toBeNull();
      }

      expect(await aTaskCount(account.id)).toBe(before);
    });
  });

  describe('the boundary between two accounts', () => {
    it("answers another account's task exactly as it answers an identifier that never existed", async () => {
      const owner = await anAccount('owner');
      const stranger = await anAccount('stranger');
      const created = await createTask(owner.token, { title: 'Owned by someone else' });

      const routes: [string, string, unknown][] = [
        ['GET', `${TASKS}/${created.id}`, undefined],
        ['PATCH', `${TASKS}/${created.id}`, { title: 'Taken over' }],
        ['DELETE', `${TASKS}/${created.id}`, undefined],
      ];

      for (const [method, path, body] of routes) {
        const onTheOther = await call(method, path, body, `Bearer ${stranger.token}`);
        const onTheAbsent = await call(method, path.replace(created.id, UNKNOWN_ID), body, `Bearer ${stranger.token}`);

        expect(onTheOther.status).toBe(404);
        expect(onTheOther.status).toBe(onTheAbsent.status);
        expect(onTheOther.body.code).toBe(onTheAbsent.body.code);
        expect(onTheOther.body.message).toBe(onTheAbsent.body.message);
        expect(onTheOther.body.details).toEqual(onTheAbsent.body.details);
      }
    });

    it('answers 404 task_not_found, and neither 401 nor 403, for a valid token of another account', async () => {
      const owner = await anAccount('owner');
      const stranger = await anAccount('stranger');
      const created = await createTask(owner.token, { title: 'Owned by someone else' });

      const response = await call('GET', `${TASKS}/${created.id}`, undefined, `Bearer ${stranger.token}`);

      expect(response.status).toBe(404);
      expect(response.body.code).toBe('task_not_found');
    });

    it('leaves the row unchanged when another account amends it', async () => {
      const owner = await anAccount('owner');
      const stranger = await anAccount('stranger');
      const created = await createTask(owner.token, { title: 'Untouched' });

      const response = await call(
        'PATCH',
        `${TASKS}/${created.id}`,
        { title: 'Taken over' },
        `Bearer ${stranger.token}`,
      );

      expect(response.status).toBe(404);

      const after = await call('GET', `${TASKS}/${created.id}`, undefined, `Bearer ${owner.token}`);
      const task = expectTask(after.body);

      expect(task.title).toBe('Untouched');
      expect(task.updatedAt).toBe(created.updatedAt);

      const row = await aTaskRow(created.id);

      expect(row?.updated_at.getTime()).toBe(new Date(created.updatedAt).getTime());
      expect(row?.title).toBe('Untouched');
    });

    it('leaves the task in the listing and the total unchanged when another account deletes it', async () => {
      const owner = await anAccount('owner');
      const stranger = await anAccount('stranger');
      const created = await createTask(owner.token, { title: 'Not theirs to delete' });

      const response = await call('DELETE', `${TASKS}/${created.id}`, undefined, `Bearer ${stranger.token}`);

      expect(response.status).toBe(404);

      const listing = await call('GET', TASKS, undefined, `Bearer ${owner.token}`);
      const page = listing.body as PageBody;

      expect(page.items.map((item) => item.id)).toEqual([created.id]);
      expect(page.total).toBe(1);
    });

    it('takes the task out of the listing and lowers the total by one when the owner deletes it', async () => {
      const owner = await anAccount('owner');
      const kept = await createTask(owner.token, { title: 'Kept' });
      const removed = await createTask(owner.token, { title: 'Removed' });

      const before = await call('GET', TASKS, undefined, `Bearer ${owner.token}`);

      expect((before.body as PageBody).total).toBe(2);

      const deleted = await call('DELETE', `${TASKS}/${removed.id}`, undefined, `Bearer ${owner.token}`);

      expect(deleted.status).toBe(204);
      expect(deleted.text).toBe('');

      const after = await call('GET', TASKS, undefined, `Bearer ${owner.token}`);
      const page = after.body as PageBody;

      expect(page.items.map((item) => item.id)).toEqual([kept.id]);
      expect(page.total).toBe(1);
    });
  });

  describe('the envelope every failure carries', () => {
    it('answers 404 route_not_found for a path the service does not expose', async () => {
      const account = await anAccount('unknown-path');

      const response = await call('GET', '/api/v1/tasks-that-do-not-exist', undefined, `Bearer ${account.token}`);

      expectEnvelope(response, 404, 'route_not_found', '/api/v1/tasks-that-do-not-exist');
    });

    it('answers 405 method_not_allowed for a path that exists under another method', async () => {
      const account = await anAccount('wrong-method');

      const response = await call('DELETE', TASKS, undefined, `Bearer ${account.token}`);

      expectEnvelope(response, 405, 'method_not_allowed', TASKS);
    });

    it('carries exactly the seven members and the identifier in the header for every failure', async () => {
      const account = await anAccount('envelope');
      const created = await createTask(account.token, { title: 'A task to fail about' });

      const failures = [
        await call('GET', `${TASKS}/${UNKNOWN_ID}`, undefined, `Bearer ${account.token}`),
        await call('POST', TASKS, { title: '   ' }, `Bearer ${account.token}`),
        await call('GET', TASKS, undefined),
        await call('GET', '/api/v1/tasks-that-do-not-exist', undefined, `Bearer ${account.token}`),
        await call('DELETE', TASKS, undefined, `Bearer ${account.token}`),
        await call('GET', `${TASKS}/${created.id}`, undefined, 'Bearer not-a-token'),
      ];

      for (const failure of failures) {
        expect(Object.keys(failure.body).sort()).toEqual(ENVELOPE_MEMBERS);
        expect(failure.body.requestId).toBe(failure.headers['x-request-id']);
        expect(failure.body.requestId.length).toBeGreaterThan(0);
      }
    });

    it('carries null details and not an empty array for a failure that is not a refusal of a field', async () => {
      const account = await anAccount('null-details');
      const created = await createTask(account.token, { title: 'A task to fail about' });

      const failures = [
        await call('GET', `${TASKS}/${UNKNOWN_ID}`, undefined, `Bearer ${account.token}`),
        await call('GET', TASKS, undefined),
        await call('DELETE', TASKS, undefined, `Bearer ${account.token}`),
        await call('GET', `${TASKS}/${created.id}`, undefined, 'Bearer not-a-token'),
      ];

      for (const failure of failures) {
        expect(failure.body.details).toBeNull();
      }
    });
  });

  describe('the rows the journey left behind', () => {
    it('stores the task under the account that created it, with the undetermined values left null', async () => {
      const account = await anAccount('rows');
      const created = await createTask(account.token, { title: 'Stored plainly' });

      const row = await aTaskRow(created.id);

      expect(row?.owner_id).toBe(account.id);
      expect(row?.title).toBe('Stored plainly');
      expect(row?.status).toBe('open');
      expect(row?.priority).toBeNull();
      expect(row?.category).toBeNull();
      expect(row?.description).toBe('');
    });

    it('leaves the description of no task null', async () => {
      await anAccount('rows-description');

      const rows = await started()
        .app.get(DataSource)
        .query<{ count: string }[]>('SELECT count(*) FROM tasks WHERE description IS NULL');

      expect(Number(rows[0]?.count ?? 0)).toBe(0);
    });
  });

  describe('the task surface with the database unreachable', () => {
    it('answers 500 with the internal-error code and tells the caller nothing about the database', async () => {
      const account = await anAccount('database-unreachable');
      const dataSource = started().app.get(DataSource);

      await dataSource.destroy();

      try {
        const response = await call('POST', TASKS, { title: 'A task nobody will read' }, `Bearer ${account.token}`);
        const body = expectEnvelope(response, 500, 'internal_error', TASKS);

        expect(body.details).toBeNull();
        expect(response.text).not.toContain('SELECT');
        expect(response.text).not.toContain('a-test-password');
      } finally {
        await dataSource.initialize();
      }
    });
  });

  describe('the task surface and the provider', () => {
    it('makes no provider call, so no provider failure can reach the task journey', () => {
      expect(started().provider.requests()).toEqual([]);
    });
  });

  describe('the classification another account may not ask for', () => {
    it("refuses another account's task before the provider is called, the budget is spent or an attempt row is written", async () => {
      const owner = await anAccount('classification-owner');
      const stranger = await anAccount('classification-stranger');
      const task = await createTask(owner.token, { title: 'A task the stranger may not classify' });

      const response = await call('POST', `${TASKS}/${task.id}/classify`, {}, `Bearer ${stranger.token}`);

      expect(response.status).toBe(404);
      expect((response.body as ErrorBody).code).toBe('task_not_found');

      expect(started().provider.requests()).toHaveLength(0);
      expect(started().app.get(RateLimiter).trackedAccounts()).toBe(0);

      const dataSource = started().app.get(DataSource);
      const rows = await dataSource.query('SELECT count(*) FROM ai_classifications WHERE task_id = $1', [task.id]);

      expect(Number(rows[0]?.count ?? 0)).toBe(0);
    });
  });
});
