import type { DataSource } from 'typeorm';
import { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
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

interface RecordedStatement {
  readonly sql: string;
  readonly parameters: readonly unknown[];
}

class RecordingDataSource {
  readonly statements: RecordedStatement[] = [];

  constructor(private readonly inner: DataSource) {}

  query(sql: string, parameters?: unknown[]): Promise<unknown> {
    this.statements.push({ sql, parameters: parameters ?? [] });

    return this.inner.query(sql, parameters);
  }
}

describe('the task ownership isolation against the database', () => {
  let dataSource: DataSource;
  let recorder: RecordingDataSource;
  let tasks: TaskRepository;

  beforeAll(async () => {
    dataSource = buildTestDataSource();
    await dataSource.initialize();
    recorder = new RecordingDataSource(dataSource);
    tasks = new TaskRepository(recorder as unknown as DataSource);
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

  async function aStoredRow(id: string): Promise<StoredRow | undefined> {
    const rows = await dataSource.query<StoredRow[]>(
      'SELECT id, owner_id, title, description, status, priority, category, created_at, updated_at FROM tasks WHERE id = $1',
      [id],
    );

    return rows[0];
  }

  async function aClassification(taskId: string): Promise<void> {
    await dataSource.query(
      "INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version) VALUES ($1, 'success', 'bug', 'high', 0.5, 'because', 'model', 'prompt')",
      [taskId],
    );
  }

  async function theClassificationRecords(taskId: string): Promise<unknown[]> {
    return dataSource.query('SELECT id FROM ai_classifications WHERE task_id = $1', [taskId]);
  }

  describe('reading a task another account owns', () => {
    it('reads no row and leaves the row untouched', async () => {
      const owner = await anAccount('load-owner@example.com');
      const other = await anAccount('load-other@example.com');
      const created = await tasks.insert({ ownerId: owner, title: 'Original', description: 'A body', now: new Date() });
      const before = await aStoredRow(created.id);
      recorder.statements.length = 0;

      const loaded = await tasks.findById(other, created.id);
      const after = await aStoredRow(created.id);

      expect(loaded).toBeNull();
      expect(after).toEqual(before);
      expect(recorder.statements[0]?.parameters).toEqual([created.id, other]);
    });
  });

  describe('amending a task another account owns', () => {
    it('writes no row and leaves every column untouched, the timestamp included', async () => {
      const owner = await anAccount('amend-owner@example.com');
      const other = await anAccount('amend-other@example.com');
      const created = await tasks.insert({ ownerId: owner, title: 'Original', description: 'A body', now: new Date() });
      const before = await aStoredRow(created.id);
      recorder.statements.length = 0;

      const amended = await tasks.update(other, created.id, [{ field: 'status', value: 'done' }], new Date());
      const after = await aStoredRow(created.id);

      expect(amended).toBeNull();
      expect(after).toEqual(before);
      expect(after?.updated_at.getTime()).toBe(before?.updated_at.getTime());
      expect(recorder.statements[0]?.sql).toContain('WHERE id = $1 AND owner_id = $2');
      expect(recorder.statements[0]?.parameters.slice(0, 2)).toEqual([created.id, other]);
    });
  });

  describe('deleting a task another account owns', () => {
    it('removes no row and leaves the task and its classification records in place', async () => {
      const owner = await anAccount('delete-owner@example.com');
      const other = await anAccount('delete-other@example.com');
      const created = await tasks.insert({ ownerId: owner, title: 'Original', now: new Date() });
      await aClassification(created.id);
      const before = await aStoredRow(created.id);
      recorder.statements.length = 0;

      const removed = await tasks.delete(other, created.id);
      const after = await aStoredRow(created.id);
      const records = await theClassificationRecords(created.id);

      expect(removed).toBe(0);
      expect(after).toEqual(before);
      expect(records).toHaveLength(1);
      expect(recorder.statements[0]?.sql).toContain('WHERE id = $1 AND owner_id = $2');
      expect(recorder.statements[0]?.parameters).toEqual([created.id, other]);
    });
  });

  describe('listing the tasks of an account', () => {
    it("hands the calling account to the statement and lists no other account's task", async () => {
      const owner = await anAccount('list-owner@example.com');
      const other = await anAccount('list-other@example.com');
      const mine = await tasks.insert({ ownerId: owner, title: 'Mine', now: new Date() });
      await tasks.insert({ ownerId: other, title: 'Theirs', now: new Date() });
      recorder.statements.length = 0;

      const page = await tasks.list(owner, { page: 1, pageSize: 20 });

      expect(page.items.map((task) => task.id)).toEqual([mine.id]);
      expect(page.total).toBe(1);
      expect(recorder.statements[0]?.sql).toContain('WHERE owner_id = $1');
      expect(recorder.statements[0]?.parameters[0]).toBe(owner);
      expect(recorder.statements[1]?.sql).toContain('WHERE owner_id = $1');
      expect(recorder.statements[1]?.parameters[0]).toBe(owner);
    });
  });
});
