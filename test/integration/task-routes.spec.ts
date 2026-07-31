import type { INestApplication } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { createApplication } from '../support/application';

const PASSWORD = 'a-long-enough-password';
const TASKS = '/api/v1/tasks';

interface StoredRow {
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

interface TaskBody {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: string;
  readonly done: boolean;
  readonly priority: string | null;
  readonly category: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

interface ErrorBody {
  readonly code: string;
  readonly message: string;
  readonly details: { field: string; message: string }[] | null;
}

interface PageBody {
  readonly items: TaskBody[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly totalPages: number;
}

describe('the task routes against the database', () => {
  let app: INestApplication;
  let commandBus: CommandBus;
  let dataSource: DataSource;
  let tokens: TokenService;
  let owner: string;
  let other: string;

  beforeAll(async () => {
    app = await createApplication();
    commandBus = app.get(CommandBus);
    dataSource = app.get(DataSource);
    tokens = app.get(TokenService);
    owner = await anAccount('owner@example.com');
    other = await anAccount('other@example.com');
  });

  afterAll(async () => {
    await app.close();
  });

  async function anAccount(email: string): Promise<string> {
    const account = await commandBus.execute<{ id: string }>(new RegisterAccountCommand(email, PASSWORD));

    return account.id;
  }

  function credentialOf(account: string): string {
    return `Bearer ${tokens.issue({ id: account, email: 'ada@example.com' }).accessToken}`;
  }

  async function createTask(account: string, body: object): Promise<TaskBody> {
    const response = await request(app.getHttpServer())
      .post(TASKS)
      .set('authorization', credentialOf(account))
      .send(body);

    expect(response.status).toBe(201);

    return response.body as TaskBody;
  }

  async function aStoredRow(id: string): Promise<StoredRow | undefined> {
    const rows = await dataSource.query<StoredRow[]>(
      'SELECT id, owner_id, title, description, status, priority, category, created_at, updated_at FROM tasks WHERE id = $1',
      [id],
    );

    return rows[0];
  }

  async function aTaskCount(): Promise<number> {
    const rows = await dataSource.query<{ count: string }[]>('SELECT count(*) FROM tasks');

    return Number(rows[0]?.count ?? 0);
  }

  describe('creating a task', () => {
    it('persists the task under the calling account and answers the persisted values', async () => {
      const created = await createTask(owner, {
        title: 'Checkout returns 500 on empty cart',
        description: 'Reproduced on staging',
        status: 'in_progress',
        priority: 'high',
        category: 'bug',
      });
      const row = await aStoredRow(created.id);

      expect(row?.owner_id).toBe(owner);
      expect(row?.title).toBe('Checkout returns 500 on empty cart');
      expect(row?.description).toBe('Reproduced on staging');
      expect(row?.status).toBe('in_progress');
      expect(row?.priority).toBe('high');
      expect(row?.category).toBe('bug');
      expect(created.status).toBe('in_progress');
      expect(created.priority).toBe('high');
      expect(created.category).toBe('bug');
      expect(created.createdAt).toBe(row?.created_at.toISOString());
      expect(created.updatedAt).toBe(row?.updated_at.toISOString());
    });

    it('stores the empty description and the default status when the caller names neither', async () => {
      const created = await createTask(owner, { title: 'Rename the logo' });
      const row = await aStoredRow(created.id);

      expect(row?.description).toBe('');
      expect(row?.status).toBe('open');
      expect(row?.priority).toBeNull();
      expect(row?.category).toBeNull();
      expect(created.description).toBe('');
      expect(created.status).toBe('open');
      expect(created.priority).toBeNull();
      expect(created.category).toBeNull();
    });

    it('writes no row for a title of two hundred and one characters and names the field', async () => {
      const before = await aTaskCount();

      const response = await request(app.getHttpServer())
        .post(TASKS)
        .set('authorization', credentialOf(owner))
        .send({ title: 'a'.repeat(201) });

      expect(response.status).toBe(400);

      const body = response.body as ErrorBody;
      expect(body.code).toBe('validation_failed');
      expect(body.details?.map((detail) => detail.field)).toContain('title');
      expect(await aTaskCount()).toBe(before);
    });

    it('writes no row for a body that carries an owner member and names it', async () => {
      const before = await aTaskCount();

      const response = await request(app.getHttpServer())
        .post(TASKS)
        .set('authorization', credentialOf(owner))
        .send({ title: 'A task', ownerId: other });

      expect(response.status).toBe(400);

      const body = response.body as ErrorBody;
      expect(body.details?.map((detail) => detail.field)).toContain('ownerId');
      expect(await aTaskCount()).toBe(before);
    });
  });

  describe('amending a task', () => {
    it('advances the update timestamp and leaves every other column alone', async () => {
      const created = await createTask(owner, {
        title: 'Original',
        description: 'A body',
        status: 'open',
        priority: 'high',
        category: 'bug',
      });
      const before = await aStoredRow(created.id);

      await new Promise((resolve) => setTimeout(resolve, 5));
      const response = await request(app.getHttpServer())
        .patch(`${TASKS}/${created.id}`)
        .set('authorization', credentialOf(owner))
        .send({ status: 'in_progress' });
      const after = await aStoredRow(created.id);

      expect(response.status).toBe(200);
      expect(response.body.status).toBe('in_progress');
      expect(after?.status).toBe('in_progress');
      expect(after?.title).toBe(before?.title);
      expect(after?.description).toBe(before?.description);
      expect(after?.priority).toBe(before?.priority);
      expect(after?.category).toBe(before?.category);
      expect(after?.created_at.getTime()).toBe(before?.created_at.getTime());
      expect(after?.updated_at.getTime()).toBeGreaterThan(before?.updated_at.getTime() ?? 0);
    });

    it('clears the category when the caller sets it to null', async () => {
      const created = await createTask(owner, { title: 'A task', category: 'bug', priority: 'high' });

      const response = await request(app.getHttpServer())
        .patch(`${TASKS}/${created.id}`)
        .set('authorization', credentialOf(owner))
        .send({ category: null });
      const row = await aStoredRow(created.id);

      expect(response.status).toBe(200);
      expect(response.body.category).toBeNull();
      expect(row?.category).toBeNull();
      expect(row?.priority).toBe('high');
    });

    it('leaves the category alone when the caller does not name it', async () => {
      const created = await createTask(owner, { title: 'Original', category: 'bug' });

      await request(app.getHttpServer())
        .patch(`${TASKS}/${created.id}`)
        .set('authorization', credentialOf(owner))
        .send({ title: 'A better title' });
      const row = await aStoredRow(created.id);

      expect(row?.title).toBe('A better title');
      expect(row?.category).toBe('bug');
    });

    it('keeps a null category null when the caller amends another member', async () => {
      const created = await createTask(owner, { title: 'Original' });

      await request(app.getHttpServer())
        .patch(`${TASKS}/${created.id}`)
        .set('authorization', credentialOf(owner))
        .send({ title: 'A better title' });
      const row = await aStoredRow(created.id);

      expect(row?.category).toBeNull();
      expect(row?.priority).toBeNull();
    });

    it('stores the empty description when the caller clears it', async () => {
      const created = await createTask(owner, { title: 'A task', description: 'A body' });

      await request(app.getHttpServer())
        .patch(`${TASKS}/${created.id}`)
        .set('authorization', credentialOf(owner))
        .send({ description: null });
      const row = await aStoredRow(created.id);

      expect(row?.description).toBe('');
    });

    it('refuses a body that names no updatable field and writes nothing', async () => {
      const created = await createTask(owner, { title: 'Original', status: 'open' });
      const before = await aStoredRow(created.id);

      const response = await request(app.getHttpServer())
        .patch(`${TASKS}/${created.id}`)
        .set('authorization', credentialOf(owner))
        .send({});

      expect(response.status).toBe(400);
      expect((response.body as ErrorBody).code).toBe('validation_failed');

      const after = await aStoredRow(created.id);
      expect(after?.status).toBe(before?.status);
      expect(after?.title).toBe(before?.title);
      expect(after?.updated_at.getTime()).toBe(before?.updated_at.getTime());
    });

    it('leaves the task exactly as it was when the amendment breaks the rules', async () => {
      const created = await createTask(owner, { title: 'Original', status: 'open' });
      const before = await aStoredRow(created.id);

      const response = await request(app.getHttpServer())
        .patch(`${TASKS}/${created.id}`)
        .set('authorization', credentialOf(owner))
        .send({ status: 'archived', title: '  ' });

      expect(response.status).toBe(400);

      const body = response.body as ErrorBody;
      expect(body.details?.map((detail) => detail.field).sort()).toEqual(['status', 'title']);

      const after = await aStoredRow(created.id);
      expect(after).toEqual(before);
    });

    it("refuses another account's amendment and changes nothing", async () => {
      const created = await createTask(owner, { title: 'Original' });
      const before = await aStoredRow(created.id);

      const response = await request(app.getHttpServer())
        .patch(`${TASKS}/${created.id}`)
        .set('authorization', credentialOf(other))
        .send({ status: 'done' });

      expect(response.status).toBe(404);
      expect((response.body as ErrorBody).code).toBe('task_not_found');

      const after = await aStoredRow(created.id);
      expect(after?.status).toBe(before?.status);
      expect(after?.updated_at.getTime()).toBe(before?.updated_at.getTime());
    });

    it('answers task_not_found for an identifier that does not exist', async () => {
      const response = await request(app.getHttpServer())
        .patch(`${TASKS}/1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f`)
        .set('authorization', credentialOf(owner))
        .send({ status: 'done' });

      expect(response.status).toBe(404);
      expect((response.body as ErrorBody).code).toBe('task_not_found');
    });

    it('answers task_not_found for an identifier that is not an identifier', async () => {
      const response = await request(app.getHttpServer())
        .patch(`${TASKS}/not-an-identifier`)
        .set('authorization', credentialOf(owner))
        .send({ status: 'done' });

      expect(response.status).toBe(404);
      expect((response.body as ErrorBody).code).toBe('task_not_found');
    });
  });

  describe('replacing a task', () => {
    it('writes the replacement and derives done from the status', async () => {
      const created = await createTask(owner, {
        title: 'Original title',
        description: 'Original body',
        priority: 'low',
        category: 'chore',
      });

      const response = await request(app.getHttpServer())
        .put(`${TASKS}/${created.id}`)
        .set('authorization', credentialOf(owner))
        .send({ title: 'The replacement', description: 'New body', status: 'done', done: true });

      expect(response.status).toBe(200);

      const body = response.body as TaskBody;
      expect(body.title).toBe('The replacement');
      expect(body.description).toBe('New body');
      expect(body.status).toBe('done');
      expect(body.done).toBe(true);
      expect(body.priority).toBeNull();
      expect(body.category).toBeNull();

      const row = await aStoredRow(created.id);
      expect(row?.title).toBe('The replacement');
      expect(row?.status).toBe('done');
    });

    it('accepts done alone and refuses a replacement with no title', async () => {
      const created = await createTask(owner, { title: 'A task' });

      const made = await request(app.getHttpServer())
        .put(`${TASKS}/${created.id}`)
        .set('authorization', credentialOf(owner))
        .send({ title: 'A task', done: true });

      expect(made.status).toBe(200);
      expect((made.body as TaskBody).done).toBe(true);

      const refused = await request(app.getHttpServer())
        .put(`${TASKS}/${created.id}`)
        .set('authorization', credentialOf(owner))
        .send({ description: 'No title' });

      expect(refused.status).toBe(400);
      expect((refused.body as ErrorBody).details?.map((detail) => detail.field)).toContain('title');
    });
  });

  describe('deleting a task', () => {
    it('removes the row and its classification records', async () => {
      const created = await createTask(owner, { title: 'A task' });
      await dataSource.query(
        "INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version) VALUES ($1, 'success', 'bug', 'high', 0.5, 'because', 'model', 'prompt')",
        [created.id],
      );

      const response = await request(app.getHttpServer())
        .delete(`${TASKS}/${created.id}`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(204);
      expect(response.text).toBe('');

      expect(await aStoredRow(created.id)).toBeUndefined();

      const records = await dataSource.query<{ id: string }[]>('SELECT id FROM ai_classifications WHERE task_id = $1', [
        created.id,
      ]);
      expect(records).toHaveLength(0);
    });

    it("refuses another account's delete and leaves the task", async () => {
      const created = await createTask(owner, { title: 'A task' });

      const response = await request(app.getHttpServer())
        .delete(`${TASKS}/${created.id}`)
        .set('authorization', credentialOf(other));

      expect(response.status).toBe(404);
      expect((response.body as ErrorBody).code).toBe('task_not_found');
      expect(await aStoredRow(created.id)).toBeDefined();
    });

    it('answers task_not_found for an identifier that does not exist', async () => {
      const response = await request(app.getHttpServer())
        .delete(`${TASKS}/1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(404);
      expect((response.body as ErrorBody).code).toBe('task_not_found');
    });

    it('answers task_not_found for an identifier that is not an identifier', async () => {
      const response = await request(app.getHttpServer())
        .delete(`${TASKS}/not-an-identifier`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(404);
      expect((response.body as ErrorBody).code).toBe('task_not_found');
    });
  });

  describe('reading a task', () => {
    it('answers 200 with the task as it is stored', async () => {
      const created = await createTask(owner, {
        title: 'Checkout returns 500 on empty cart',
        description: 'Reproduced on staging',
        status: 'in_progress',
        priority: 'high',
        category: 'bug',
      });
      const row = await aStoredRow(created.id);

      const response = await request(app.getHttpServer())
        .get(`${TASKS}/${created.id}`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(200);

      const body = response.body as TaskBody;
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
      expect(body.title).toBe(row?.title);
      expect(body.description).toBe(row?.description);
      expect(body.status).toBe(row?.status);
      expect(body.priority).toBe(row?.priority);
      expect(body.category).toBe(row?.category);
      expect(body.createdAt).toBe(row?.created_at.toISOString());
      expect(body.updatedAt).toBe(row?.updated_at.toISOString());
    });

    it("answers task_not_found for another account's task, with the body an unknown identifier gets", async () => {
      const created = await createTask(owner, { title: 'A task' });

      const response = await request(app.getHttpServer())
        .get(`${TASKS}/${created.id}`)
        .set('authorization', credentialOf(other));
      const unknown = await request(app.getHttpServer())
        .get(`${TASKS}/1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f`)
        .set('authorization', credentialOf(other));

      expect(response.status).toBe(404);

      const body = response.body as ErrorBody;
      const answer = unknown.body as ErrorBody;
      expect(body.code).toBe('task_not_found');
      expect(body.message).toBe(answer.message);
      expect(body.details).toEqual(answer.details);
      expect(response.text).not.toContain(other);
    });

    it('answers task_not_found for an identifier that is not an identifier', async () => {
      const response = await request(app.getHttpServer())
        .get(`${TASKS}/not-an-identifier`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(404);
      expect((response.body as ErrorBody).code).toBe('task_not_found');
    });
  });

  describe('listing the tasks', () => {
    let registered = 0;

    async function anIsolatedAccount(): Promise<string> {
      registered += 1;

      return anAccount(`isolated-${registered}@example.com`);
    }

    async function aStoredTask(
      account: string,
      title: string,
      overrides: {
        description?: string;
        status?: string;
        priority?: string | null;
        category?: string | null;
        createdAt?: string;
      } = {},
    ): Promise<StoredRow> {
      const rows = await dataSource.query<StoredRow[]>(
        'INSERT INTO tasks (owner_id, title, description, status, priority, category, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $7) RETURNING id, owner_id, title, description, status, priority, category, created_at, updated_at',
        [
          account,
          title,
          overrides.description ?? '',
          overrides.status ?? 'open',
          overrides.priority ?? null,
          overrides.category ?? null,
          overrides.createdAt ?? '2026-10-25T09:00:00.000Z',
        ],
      );

      return rows[0] as StoredRow;
    }

    async function aPage(account: string, query: string): Promise<PageBody> {
      const response = await request(app.getHttpServer())
        .get(`${TASKS}${query}`)
        .set('authorization', credentialOf(account));

      expect(response.status).toBe(200);

      return response.body as PageBody;
    }

    it('answers the tasks newest first and the total that counts them', async () => {
      const account = await anIsolatedAccount();
      const oldest = await aStoredTask(account, 'The oldest task', { createdAt: '2026-10-25T09:00:00.000Z' });
      const middle = await aStoredTask(account, 'The middle task', { createdAt: '2026-10-25T10:00:00.000Z' });
      const newest = await aStoredTask(account, 'The newest task', { createdAt: '2026-10-25T11:00:00.000Z' });

      const page = await aPage(account, '');

      expect(page.page).toBe(1);
      expect(page.pageSize).toBe(20);
      expect(page.total).toBe(3);
      expect(page.totalPages).toBe(1);
      expect(page.items.map((item) => item.id)).toEqual([newest.id, middle.id, oldest.id]);
    });

    it('answers only the tasks that match the status filter', async () => {
      const account = await anIsolatedAccount();
      const open = await aStoredTask(account, 'An open task', { status: 'open' });
      await aStoredTask(account, 'A done task', { status: 'done' });

      const page = await aPage(account, '?status=open');

      expect(page.items.map((item) => item.id)).toEqual([open.id]);
      expect(page.total).toBe(1);
    });

    it('answers only the tasks that match the category filter', async () => {
      const account = await anIsolatedAccount();
      const defect = await aStoredTask(account, 'A defect', { category: 'bug' });
      await aStoredTask(account, 'A chore', { category: 'chore' });

      const page = await aPage(account, '?category=bug');

      expect(page.items.map((item) => item.id)).toEqual([defect.id]);
      expect(page.total).toBe(1);
    });

    it('answers only the tasks that match the priority filter', async () => {
      const account = await anIsolatedAccount();
      const urgent = await aStoredTask(account, 'An urgent task', { priority: 'high' });
      await aStoredTask(account, 'A quiet task', { priority: 'low' });

      const page = await aPage(account, '?priority=high');

      expect(page.items.map((item) => item.id)).toEqual([urgent.id]);
      expect(page.total).toBe(1);
    });

    it('answers only the tasks that satisfy both filters', async () => {
      const account = await anIsolatedAccount();
      const both = await aStoredTask(account, 'An open defect', { status: 'open', category: 'bug' });
      await aStoredTask(account, 'An open chore', { status: 'open', category: 'chore' });
      await aStoredTask(account, 'A done defect', { status: 'done', category: 'bug' });

      const page = await aPage(account, '?status=open&category=bug');

      expect(page.items.map((item) => item.id)).toEqual([both.id]);
      expect(page.total).toBe(1);
    });

    it('answers the tasks whose title or description matches the search term', async () => {
      const account = await anIsolatedAccount();
      const byTitle = await aStoredTask(account, 'Checkout returns 500 on empty cart');
      const byDescription = await aStoredTask(account, 'Rename the logo', {
        description: 'The checkout page needs it',
      });
      const neither = await aStoredTask(account, 'Write the release notes');

      const page = await aPage(account, '?search=checkout');

      expect(page.items.map((item) => item.id).sort()).toEqual([byTitle.id, byDescription.id].sort());
      expect(page.items.map((item) => item.id)).not.toContain(neither.id);
      expect(page.total).toBe(2);
    });

    it('matches the search term literally, and not as a pattern', async () => {
      const account = await anIsolatedAccount();
      const percentage = await aStoredTask(account, 'The 50% discount ends today');
      const underscore = await aStoredTask(account, 'Rename_the_logo');
      const neither = await aStoredTask(account, 'Checkout returns 500 on empty cart');

      const withPercentage = await aPage(account, `?search=${encodeURIComponent('50%')}`);
      const withUnderscore = await aPage(account, `?search=${encodeURIComponent('_')}`);

      expect(withPercentage.items.map((item) => item.id)).toEqual([percentage.id]);
      expect(withPercentage.items.map((item) => item.id)).not.toContain(neither.id);
      expect(withPercentage.total).toBe(1);
      expect(withUnderscore.items.map((item) => item.id)).toEqual([underscore.id]);
      expect(withUnderscore.items.map((item) => item.id)).not.toContain(neither.id);
      expect(withUnderscore.total).toBe(1);
    });

    it('answers an empty page and the true total for a page beyond the last one', async () => {
      const account = await anIsolatedAccount();
      await aStoredTask(account, 'A task');

      const page = await aPage(account, '?page=99');

      expect(page.items).toEqual([]);
      expect(page.total).toBe(1);
      expect(page.totalPages).toBe(1);
    });

    it('serves a page size of one hundred', async () => {
      const account = await anIsolatedAccount();
      await aStoredTask(account, 'A task');

      const page = await aPage(account, '?pageSize=100');

      expect(page.pageSize).toBe(100);
      expect(page.total).toBe(1);
    });

    it('refuses a page size of one hundred and one before the query runs', async () => {
      const account = await anIsolatedAccount();

      const response = await request(app.getHttpServer())
        .get(`${TASKS}?pageSize=101`)
        .set('authorization', credentialOf(account));

      expect(response.status).toBe(400);

      const body = response.body as ErrorBody;
      expect(body.code).toBe('validation_failed');
      expect(body.details?.map((detail) => detail.field)).toEqual(['pageSize']);
    });

    it('lists only the tasks of the calling account', async () => {
      const account = await anIsolatedAccount();
      const stranger = await anIsolatedAccount();

      await aStoredTask(account, 'Mine');
      await aStoredTask(stranger, 'Theirs');

      const page = await aPage(account, '');

      expect(page.total).toBe(1);
      expect(page.items.map((item) => item.title)).toEqual(['Mine']);
    });
  });

  describe('the service with its database closed', () => {
    it('answers 500 with the internal-error code on the read routes', async () => {
      await dataSource.destroy();

      try {
        const listed = await request(app.getHttpServer()).get(TASKS).set('authorization', credentialOf(owner));
        const read = await request(app.getHttpServer())
          .get(`${TASKS}/1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f`)
          .set('authorization', credentialOf(owner));

        expect(listed.status).toBe(500);
        expect((listed.body as ErrorBody).code).toBe('internal_error');
        expect(read.status).toBe(500);
        expect((read.body as ErrorBody).code).toBe('internal_error');
        expect(listed.text).not.toContain('at ');
        expect(listed.text).not.toContain('SELECT');
      } finally {
        await dataSource.initialize();
      }
    });

    it('answers 500 with the internal-error code rather than pretending the caller was wrong', async () => {
      await dataSource.destroy();

      try {
        const response = await request(app.getHttpServer())
          .post(TASKS)
          .set('authorization', credentialOf(owner))
          .send({ title: 'A task' });

        expect(response.status).toBe(500);
        expect((response.body as ErrorBody).code).toBe('internal_error');
        expect(response.text).not.toContain('ECONNREFUSED');
        expect(response.text).not.toContain('at ');
      } finally {
        await dataSource.initialize();
      }
    });

    it('leaves the task exactly as it was when the amendment cannot be issued', async () => {
      const created = await createTask(owner, { title: 'Original', status: 'open' });

      await dataSource.destroy();

      try {
        const response = await request(app.getHttpServer())
          .patch(`${TASKS}/${created.id}`)
          .set('authorization', credentialOf(owner))
          .send({ status: 'done' });

        expect(response.status).toBe(500);
        expect((response.body as ErrorBody).code).toBe('internal_error');
      } finally {
        await dataSource.initialize();
      }

      const row = await aStoredRow(created.id);
      expect(row?.status).toBe('open');
      expect(row?.title).toBe('Original');
    });
  });
});
