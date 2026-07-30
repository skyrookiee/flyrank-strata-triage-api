import type { DataSource } from 'typeorm';
import { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import { buildTestDataSource } from '../support/database';

describe('the listing in the order the caller names', () => {
  let dataSource: DataSource;
  let tasks: TaskRepository;

  beforeAll(async () => {
    dataSource = await buildTestDataSource().initialize();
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

    return (rows[0] as { id: string }).id;
  }

  async function aTask(of: string, title: string, dueAt: string | null, createdAt: string): Promise<void> {
    const rows = await dataSource.query<{ id: string }[]>(
      `INSERT INTO tasks (owner_id, title, description, status, priority, due_at, created_at)
       VALUES ($1, $2, 'A body', 'open', 'medium', $3, $4)
       RETURNING id`,
      [of, title, dueAt, createdAt],
    );

    await dataSource.query('UPDATE tasks SET created_at = $2 WHERE id = $1', [
      (rows[0] as { id: string }).id,
      createdAt,
    ]);
  }

  it('reads the tasks that are due first, and a task with no date comes last', async () => {
    const account = await anAccount('listing-order-due@example.com');

    await aTask(account, 'A task that is due last', '2026-11-20T12:00:00.000Z', '2026-10-01T12:00:00.000Z');
    await aTask(account, 'A task that is due first', '2026-10-10T12:00:00.000Z', '2026-10-01T12:00:00.000Z');
    await aTask(account, 'A task with no date', null, '2026-10-01T12:00:00.000Z');

    const page = await tasks.list(account, {
      status: null,
      category: null,
      priority: null,
      due: null,
      archived: null,
      search: null,
      sort: 'due',
      page: 1,
      pageSize: 20,
    });

    const titles = page.items.map((task) => task.title);

    expect(titles[0]).toBe('A task that is due first');
    expect(titles[titles.length - 1]).toBe('A task with no date');
  });

  it('reads the tasks that were made last when the caller names no order', async () => {
    const account = await anAccount('listing-order-created@example.com');

    await aTask(account, 'A task made last', '2026-11-20T12:00:00.000Z', '2026-10-05T12:00:00.000Z');
    await aTask(account, 'A task made first', '2026-10-10T12:00:00.000Z', '2026-10-02T12:00:00.000Z');

    const page = await tasks.list(account, {
      status: null,
      category: null,
      priority: null,
      due: null,
      archived: null,
      search: null,
      sort: null,
      page: 1,
      pageSize: 20,
    });

    const titles = page.items.map((task) => task.title);

    expect(titles[0]).toBe('A task made last');
    expect(titles[titles.length - 1]).toBe('A task made first');
  });
});
