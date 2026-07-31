import type { DataSource } from 'typeorm';
import { buildListingStatements } from '../../src/capabilities/task-management/persistence/task-statements';
import type { TaskListing } from '../../src/capabilities/task-management/persistence/task-statements';
import { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';
import { buildTestDataSource } from '../support/database';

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

function byByteOrder(left: string, right: string): number {
  if (left < right) {
    return -1;
  }

  if (left > right) {
    return 1;
  }

  return 0;
}

describe('the task persistence', () => {
  let dataSource: DataSource;
  let tasks: TaskRepository;

  beforeAll(async () => {
    dataSource = buildTestDataSource();
    await dataSource.initialize();
    tasks = new TaskRepository(dataSource);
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

  async function aStoredRow(id: string): Promise<StoredRow> {
    const rows = await dataSource.query<StoredRow[]>(
      'SELECT id, owner_id, title, description, status, priority, category, created_at, updated_at FROM tasks WHERE id = $1',
      [id],
    );

    return rows[0]!;
  }

  describe('creating a task', () => {
    it('persists the owner, the default status, both unset columns and the empty description', async () => {
      const owner = await anAccount('create@example.com');

      const created = await tasks.insert({
        ownerId: owner,
        title: 'Checkout returns 500 on empty cart',
        now: new Date(),
      });
      const row = await aStoredRow(created.id);

      expect(row.owner_id).toBe(owner);
      expect(row.status).toBe('open');
      expect(row.priority).toBeNull();
      expect(row.category).toBeNull();
      expect(row.description).toBe('');
      expect(row.created_at).toBeInstanceOf(Date);
      expect(row.updated_at).toBeInstanceOf(Date);
      expect(created.ownerId).toBe(owner);
      expect(created.status).toBe('open');
    });

    it('stores the values the caller supplied', async () => {
      const owner = await anAccount('create-values@example.com');

      const created = await tasks.insert({
        ownerId: owner,
        title: 'Rename the logo',
        description: 'The new brand is in the assets folder',
        status: 'in_progress',
        priority: 'high',
        category: 'chore',
        now: new Date(),
      });
      const row = await aStoredRow(created.id);

      expect(row.title).toBe('Rename the logo');
      expect(row.description).toBe('The new brand is in the assets folder');
      expect(row.status).toBe('in_progress');
      expect(row.priority).toBe('high');
      expect(row.category).toBe('chore');
    });

    it('joins a transaction the caller opens, and a rolled-back transaction leaves no row', async () => {
      const owner = await anAccount('create-transaction@example.com');

      const committed = await dataSource.transaction(async (manager) =>
        tasks.insert({ ownerId: owner, title: 'Written in a transaction', now: new Date() }, manager),
      );

      await expect(tasks.findById(owner, committed.id)).resolves.toEqual(committed);

      await expect(
        dataSource.transaction(async (manager) => {
          await tasks.insert(
            { ownerId: owner, title: 'Written in a rolled back transaction', now: new Date() },
            manager,
          );

          throw new Error('the transaction is rolled back');
        }),
      ).rejects.toThrow('the transaction is rolled back');

      const rows = await dataSource.query<{ count: string }[]>('SELECT count(*) FROM tasks WHERE owner_id = $1', [
        owner,
      ]);

      expect(rows[0]?.count).toBe('1');
    });

    it('refuses a value the domain refuses and writes no row', async () => {
      const owner = await anAccount('create-refused@example.com');

      await expect(tasks.insert({ ownerId: owner, title: 'a'.repeat(201), now: new Date() })).rejects.toBeInstanceOf(
        ValidationFailedError,
      );
      await expect(tasks.insert({ ownerId: owner, title: '   ', now: new Date() })).rejects.toBeInstanceOf(
        ValidationFailedError,
      );
      await expect(
        tasks.insert({ ownerId: owner, title: 'A task', description: 'a'.repeat(4001), now: new Date() }),
      ).rejects.toBeInstanceOf(ValidationFailedError);
      await expect(
        tasks.insert({ ownerId: owner, title: 'A task', status: 'archived', now: new Date() }),
      ).rejects.toBeInstanceOf(ValidationFailedError);

      const rows = await dataSource.query<{ count: string }[]>('SELECT count(*) FROM tasks WHERE owner_id = $1', [
        owner,
      ]);

      expect(rows[0]?.count).toBe('0');
    });

    it('refuses a write that bypasses the application with a value outside the enumeration', async () => {
      const owner = await anAccount('create-enumeration@example.com');

      await expect(
        dataSource.query("INSERT INTO tasks (owner_id, title, status) VALUES ($1, 'A task', 'archived')", [owner]),
      ).rejects.toThrow(/task_status/);
    });
  });

  describe('loading a task', () => {
    it('returns the task as it is stored', async () => {
      const owner = await anAccount('load@example.com');
      const created = await tasks.insert({
        ownerId: owner,
        title: 'A task',
        description: 'A body',
        status: 'in_progress',
        priority: 'medium',
        category: 'research',
        now: new Date(),
      });

      const loaded = await tasks.findById(owner, created.id);

      expect(loaded).toEqual(created);
      expect(loaded?.ownerId).toBe(owner);
      expect(loaded?.createdAt).toEqual(created.createdAt);
      expect(loaded?.updatedAt).toEqual(created.updatedAt);
    });

    it('returns nothing for a task another account owns', async () => {
      const owner = await anAccount('load-owner@example.com');
      const other = await anAccount('load-other@example.com');
      const created = await tasks.insert({ ownerId: owner, title: 'A task', now: new Date() });

      await expect(tasks.findById(other, created.id)).resolves.toBeNull();
    });

    it('returns nothing for an identifier that does not exist', async () => {
      const owner = await anAccount('load-missing@example.com');

      await expect(tasks.findById(owner, '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f')).resolves.toBeNull();
    });
  });

  describe('listing the tasks', () => {
    it('returns the newest first and reports the total', async () => {
      const owner = await anAccount('list@example.com');
      const created = [];
      const moments: Date[] = [];

      for (let index = 0; index < 25; index += 1) {
        created.push(await tasks.insert({ ownerId: owner, title: `Task ${index}`, now: new Date() }));
        moments.push(new Date(Date.UTC(2026, 0, 1) + index * 1_000));
      }

                                                                             
                                                                            
                                                         
      for (const [index, task] of created.entries()) {
        await dataSource.query('UPDATE tasks SET created_at = $2 WHERE id = $1', [task.id, moments[index]]);
      }

      const page = await tasks.list(owner, { page: 1, pageSize: 20 });
      const expected = created
        .map((task, index) => ({ id: task.id, moment: moments[index]!.getTime() }))
        .sort((left, right) => right.moment - left.moment || byByteOrder(left.id, right.id));

      expect(page.total).toBe(25);
      expect(page.totalPages).toBe(2);
      expect(page.items).toHaveLength(20);
      expect(page.items.map((item) => item.id)).toEqual(expected.slice(0, 20).map((item) => item.id));
    });

    it('applies the status filter on its own', async () => {
      const owner = await anAccount('filter-status@example.com');
      const open = await tasks.insert({ ownerId: owner, title: 'An open task', now: new Date() });
      await tasks.insert({ ownerId: owner, title: 'A done task', status: 'done', now: new Date() });
      await tasks.insert({ ownerId: owner, title: 'Another done task', status: 'done', now: new Date() });

      const page = await tasks.list(owner, { status: 'open', page: 1, pageSize: 20 });

      expect(page.items.map((item) => item.id)).toEqual([open.id]);
      expect(page.total).toBe(1);
    });

    it('applies the category filter on its own', async () => {
      const owner = await anAccount('filter-category@example.com');
      const bug = await tasks.insert({ ownerId: owner, title: 'A defect', category: 'bug', now: new Date() });
      await tasks.insert({ ownerId: owner, title: 'A chore', category: 'chore', now: new Date() });

      const page = await tasks.list(owner, { category: 'bug', page: 1, pageSize: 20 });

      expect(page.items.map((item) => item.id)).toEqual([bug.id]);
      expect(page.total).toBe(1);
    });

    it('applies the priority filter on its own', async () => {
      const owner = await anAccount('filter-priority@example.com');
      const high = await tasks.insert({ ownerId: owner, title: 'An urgent task', priority: 'high', now: new Date() });
      await tasks.insert({ ownerId: owner, title: 'A quiet task', priority: 'low', now: new Date() });

      const page = await tasks.list(owner, { priority: 'high', page: 1, pageSize: 20 });

      expect(page.items.map((item) => item.id)).toEqual([high.id]);
      expect(page.total).toBe(1);
    });

    it('applies two filters together and keeps only the rows that satisfy both', async () => {
      const owner = await anAccount('filter-both@example.com');
      const both = await tasks.insert({
        ownerId: owner,
        title: 'An open defect',
        status: 'open',
        category: 'bug',
        now: new Date(),
      });
      await tasks.insert({
        ownerId: owner,
        title: 'An open chore',
        status: 'open',
        category: 'chore',
        now: new Date(),
      });
      await tasks.insert({ ownerId: owner, title: 'A done defect', status: 'done', category: 'bug', now: new Date() });

      const page = await tasks.list(owner, { status: 'open', category: 'bug', page: 1, pageSize: 20 });

      expect(page.items.map((item) => item.id)).toEqual([both.id]);
      expect(page.total).toBe(1);
    });

    it('finds the tasks whose title or description matches the search term', async () => {
      const owner = await anAccount('search@example.com');
      const byTitle = await tasks.insert({
        ownerId: owner,
        title: 'Checkout returns 500 on empty cart',
        now: new Date(),
      });
      const byDescription = await tasks.insert({
        ownerId: owner,
        title: 'Rename the logo',
        description: 'The checkout page needs the new logo',
        now: new Date(),
      });
      await tasks.insert({ ownerId: owner, title: 'Write the release notes', now: new Date() });

      const page = await tasks.list(owner, { search: 'checkout', page: 1, pageSize: 20 });

      expect(page.items.map((item) => item.id).sort()).toEqual([byTitle.id, byDescription.id].sort());
      expect(page.total).toBe(2);
    });

    it('returns an empty page and the full total for a page beyond the last one', async () => {
      const owner = await anAccount('page@example.com');

      for (let index = 0; index < 3; index += 1) {
        await tasks.insert({ ownerId: owner, title: `Task ${index}`, now: new Date() });
      }

      const page = await tasks.list(owner, { page: 99, pageSize: 10 });

      expect(page.items).toHaveLength(0);
      expect(page.total).toBe(3);
      expect(page.totalPages).toBe(1);
    });

    it('lists only the tasks of the calling account', async () => {
      const owner = await anAccount('mine@example.com');
      const other = await anAccount('theirs@example.com');

      for (let index = 0; index < 3; index += 1) {
        await tasks.insert({ ownerId: owner, title: `Mine ${index}`, now: new Date() });
      }
      await tasks.insert({ ownerId: other, title: 'Theirs', now: new Date() });

      const page = await tasks.list(owner, { page: 1, pageSize: 20 });

      expect(page.total).toBe(3);
      expect(page.items).toHaveLength(3);
      expect(page.items.every((item) => item.ownerId === owner)).toBe(true);
    });

    it('orders two tasks that share a creation timestamp by the identifier', async () => {
      const owner = await anAccount('tie@example.com');
      const createdAt = '2026-10-25T09:14:02.771Z';
      const inserted = await dataSource.query<{ id: string }[]>(
        "INSERT INTO tasks (owner_id, title, created_at, updated_at) VALUES ($1, 'First', $2, $2), ($1, 'Second', $2, $2) RETURNING id",
        [owner, createdAt],
      );
      const identifiers = inserted.map((row) => row.id).sort(byByteOrder);

      const first = await tasks.list(owner, { page: 1, pageSize: 1 });
      const second = await tasks.list(owner, { page: 2, pageSize: 1 });

      expect(first.items.map((item) => item.id)).toEqual([identifiers[0]]);
      expect(second.items.map((item) => item.id)).toEqual([identifiers[1]]);
      expect(first.total).toBe(2);
    });

    it('keeps a null priority null through the round trip', async () => {
      const owner = await anAccount('null-priority@example.com');
      const created = await tasks.insert({ ownerId: owner, title: 'A task', now: new Date() });

      const loaded = await tasks.findById(owner, created.id);
      const listed = await tasks.list(owner, { page: 1, pageSize: 20 });
      const row = await aStoredRow(created.id);

      expect(loaded?.priority).toBeNull();
      expect(listed.items[0]?.priority).toBeNull();
      expect(row.priority).toBeNull();
    });

    it('keeps the empty description the empty string', async () => {
      const owner = await anAccount('empty-description@example.com');
      const created = await tasks.insert({ ownerId: owner, title: 'A task', now: new Date() });

      const loaded = await tasks.findById(owner, created.id);
      const row = await aStoredRow(created.id);

      expect(loaded?.description).toBe('');
      expect(row.description).toBe('');
    });
  });

  describe('amending a task', () => {
    it('writes the changed column and advances the update timestamp', async () => {
      const owner = await anAccount('amend@example.com');
      const created = await tasks.insert({
        ownerId: owner,
        title: 'Original',
        description: 'A body',
        now: new Date(),
      });

      await new Promise((resolve) => setTimeout(resolve, 5));
      const amended = await tasks.update(owner, created.id, [{ field: 'status', value: 'in_progress' }]);
      const row = await aStoredRow(created.id);

      expect(amended?.status).toBe('in_progress');
      expect(amended?.title).toBe('Original');
      expect(amended?.description).toBe('A body');
      expect(amended?.priority).toBeNull();
      expect(amended?.category).toBeNull();
      expect(amended?.updatedAt.getTime()).toBeGreaterThan(created.updatedAt.getTime());
      expect(row.status).toBe('in_progress');
      expect(row.updated_at.getTime()).toBe(amended?.updatedAt.getTime());
    });

    it('keeps a null category and a null priority null when the task is written back', async () => {
      const owner = await anAccount('written-back@example.com');
      const created = await tasks.insert({ ownerId: owner, title: 'A task', now: new Date() });

      await tasks.update(owner, created.id, [
        { field: 'title', value: created.title },
        { field: 'description', value: created.description },
        { field: 'status', value: created.status },
        { field: 'priority', value: null },
        { field: 'category', value: null },
      ]);
      const row = await aStoredRow(created.id);

      expect(row.category).toBeNull();
      expect(row.priority).toBeNull();
    });

    it('clears the category when the caller sets it to null', async () => {
      const owner = await anAccount('clear@example.com');
      const created = await tasks.insert({
        ownerId: owner,
        title: 'A task',
        category: 'bug',
        priority: 'high',
        now: new Date(),
      });

      const amended = await tasks.update(owner, created.id, [{ field: 'category', value: null }]);
      const row = await aStoredRow(created.id);

      expect(amended?.category).toBeNull();
      expect(amended?.priority).toBe('high');
      expect(row.category).toBeNull();
      expect(row.priority).toBe('high');
    });

    it('refuses an amendment the domain refuses and leaves the row untouched', async () => {
      const owner = await anAccount('amend-refused@example.com');
      const created = await tasks.insert({
        ownerId: owner,
        title: 'Original',
        description: 'A body',
        now: new Date(),
      });

      await expect(tasks.update(owner, created.id, [{ field: 'status', value: 'archived' }])).rejects.toBeInstanceOf(
        ValidationFailedError,
      );
      await expect(
        tasks.update(owner, created.id, [{ field: 'title', value: 'a'.repeat(201) }]),
      ).rejects.toBeInstanceOf(ValidationFailedError);
      await expect(
        tasks.update(owner, created.id, [{ field: 'description', value: 'a'.repeat(4001) }]),
      ).rejects.toBeInstanceOf(ValidationFailedError);

      const row = await aStoredRow(created.id);

      expect(row.status).toBe('open');
      expect(row.title).toBe('Original');
      expect(row.description).toBe('A body');
      expect(row.updated_at.getTime()).toBe(created.updatedAt.getTime());
    });

    it("refuses another account's amendment and changes nothing", async () => {
      const owner = await anAccount('amend-owner@example.com');
      const other = await anAccount('amend-other@example.com');
      const created = await tasks.insert({ ownerId: owner, title: 'Original', now: new Date() });

      const amended = await tasks.update(other, created.id, [{ field: 'status', value: 'done' }]);
      const row = await aStoredRow(created.id);

      expect(amended).toBeNull();
      expect(row.status).toBe('open');
      expect(row.updated_at.getTime()).toBe(created.updatedAt.getTime());
    });
  });

  describe('deleting a task', () => {
    it('removes the row and reports the number of rows', async () => {
      const owner = await anAccount('delete@example.com');
      const created = await tasks.insert({ ownerId: owner, title: 'A task', now: new Date() });

      await expect(tasks.delete(owner, created.id)).resolves.toBe(1);
      await expect(tasks.findById(owner, created.id)).resolves.toBeNull();
    });

    it('removes the classification records with the task', async () => {
      const owner = await anAccount('delete-cascade@example.com');
      const created = await tasks.insert({ ownerId: owner, title: 'A task', now: new Date() });
      await dataSource.query(
        "INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version) VALUES ($1, 'success', 'bug', 'high', 0.5, 'because', 'model', 'prompt')",
        [created.id],
      );

      await expect(tasks.delete(owner, created.id)).resolves.toBe(1);

      const records = await dataSource.query<{ id: string }[]>('SELECT id FROM ai_classifications WHERE task_id = $1', [
        created.id,
      ]);

      expect(records).toHaveLength(0);
    });

    it("refuses another account's delete and leaves the task", async () => {
      const owner = await anAccount('delete-owner@example.com');
      const other = await anAccount('delete-other@example.com');
      const created = await tasks.insert({ ownerId: owner, title: 'A task', now: new Date() });

      await expect(tasks.delete(other, created.id)).resolves.toBe(0);

      const row = await aStoredRow(created.id);

      expect(row.id).toBe(created.id);
    });

    it('removes the task and its classification records with the account that owns it', async () => {
      const owner = await anAccount('account-cascade@example.com');
      const created = await tasks.insert({ ownerId: owner, title: 'A task', now: new Date() });
      await dataSource.query(
        "INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version) VALUES ($1, 'success', 'bug', 'high', 0.5, 'because', 'model', 'prompt')",
        [created.id],
      );

      await dataSource.query('DELETE FROM users WHERE id = $1', [owner]);

      const rows = await dataSource.query<{ id: string }[]>('SELECT id FROM tasks WHERE id = $1', [created.id]);
      const records = await dataSource.query<{ id: string }[]>('SELECT id FROM ai_classifications WHERE task_id = $1', [
        created.id,
      ]);

      expect(rows).toHaveLength(0);
      expect(records).toHaveLength(0);
    });
  });

  describe('the indexes the listing is served by', () => {
    it('gives the tasks table the four documented indexes', async () => {
      const rows = await dataSource.query<{ indexname: string; definition: string }[]>(
        "SELECT indexname, indexdef AS definition FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'tasks'",
      );
      const definitions = new Map(rows.map((row) => [row.indexname, row.definition]));

      expect(definitions.get('tasks_owner_created_idx')).toContain('(owner_id, created_at DESC, id)');
      expect(definitions.get('tasks_owner_status_idx')).toContain('(owner_id, status)');
      expect(definitions.get('tasks_owner_category_idx')).toContain('(owner_id, category)');
      expect(definitions.get('tasks_owner_priority_idx')).toContain('(owner_id, priority)');
    });

    it('plans each of the four listing shapes as a walk of an owner-leading index', async () => {
      const owner = await anAccount('index@example.com');
      const queryRunner = dataSource.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.startTransaction();

      try {
        await queryRunner.query('SET LOCAL enable_seqscan = off');

        const shapes: TaskListing[] = [
          { page: 1, pageSize: 20 },
          { status: 'open', page: 1, pageSize: 20 },
          { category: 'bug', page: 1, pageSize: 20 },
          { priority: 'high', page: 1, pageSize: 20 },
        ];

        for (const shape of shapes) {
          const statements = buildListingStatements(owner, shape);
          const plan = await queryRunner.query(`EXPLAIN ${statements.page.sql}`, statements.page.parameters);
          const text = (plan as { 'QUERY PLAN': string }[]).map((row) => row['QUERY PLAN']).join('\n');

          expect(text).toMatch(/Index (Only )?Scan using tasks_owner_\w+_idx/);
        }
      } finally {
        await queryRunner.rollbackTransaction();
        await queryRunner.release();
      }
    });
  });

  describe('when the database is unreachable', () => {
    it('fails the creation instead of reporting a task that was not written', async () => {
      const unreachable = buildTestDataSource();
      await unreachable.initialize();
      await unreachable.destroy();

      const repository = new TaskRepository(unreachable);

      await expect(
        repository.insert({
          ownerId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
          title: 'A task',
          now: new Date(),
        }),
      ).rejects.toBeDefined();
    });
  });
});
