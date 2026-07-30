import type { DataSource } from 'typeorm';
import {
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from '../../src/capabilities/task-management/domain/task-values';
import { TASK_COLUMNS, toTask, toValues } from '../../src/capabilities/task-management/persistence/task-mapping';
import type { TaskRow } from '../../src/capabilities/task-management/persistence/task-mapping';
import {
  buildListingStatements,
  buildUpdateStatement,
} from '../../src/capabilities/task-management/persistence/task-statements';
import { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';

const OWNER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const OTHER_OWNER = '0b6a1f3e-2c8b-4a71-9d55-6f0c2b6f9a11';
const TASK_ID = '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f';
const TITLE = 'Checkout returns 500 on empty cart';
const T0 = new Date('2026-10-25T09:14:02.771Z');
const T1 = new Date('2026-10-25T09:15:40.208Z');

interface RecordedStatement {
  readonly sql: string;
  readonly parameters: readonly unknown[];
}

class RecordingDataSource {
  readonly statements: RecordedStatement[] = [];

  constructor(private readonly answers: readonly unknown[][] = []) {}

  query(sql: string, parameters: unknown[] = []): Promise<unknown> {
    this.statements.push({ sql, parameters });

    return Promise.resolve(this.answers[this.statements.length - 1] ?? []);
  }
}

function aRepository(answers: readonly unknown[][] = []): {
  readonly repository: TaskRepository;
  readonly dataSource: RecordingDataSource;
} {
  const dataSource = new RecordingDataSource(answers);

  return { repository: new TaskRepository(dataSource as unknown as DataSource), dataSource };
}

function aRow(overrides: Partial<TaskRow> = {}): TaskRow {
  return {
    id: TASK_ID,
    owner_id: OWNER,
    title: TITLE,
    description: '',
    status: 'open',
    priority: null,
    category: null,
    due_at: null,
    completed_at: null,
    archived_at: null,
    created_at: T0,
    updated_at: T0,
    ...overrides,
  };
}

describe('the task persistence', () => {
  describe('the mapping between a row and a task', () => {
    it('keeps every status, priority and category as it is stored', () => {
      for (const status of TASK_STATUSES) {
        for (const priority of TASK_PRIORITIES) {
          for (const category of TASK_CATEGORIES) {
            const task = toTask(aRow({ status, priority, category }));

            expect(task.status).toBe(status);
            expect(task.priority).toBe(priority);
            expect(task.category).toBe(category);
          }
        }
      }
    });

    it('keeps a null priority and a null category null', () => {
      const task = toTask(aRow({ priority: null, category: null }));

      expect(task.priority).toBeNull();
      expect(task.category).toBeNull();
    });

    it('keeps the empty description the empty string', () => {
      expect(toTask(aRow({ description: '' })).description).toBe('');
    });

    it('carries the identifier, the owner and the two timestamps', () => {
      const task = toTask(aRow({ updated_at: T1 }));

      expect(task.id).toBe(TASK_ID);
      expect(task.ownerId).toBe(OWNER);
      expect(task.createdAt).toBe(T0);
      expect(task.updatedAt).toBe(T1);
    });

    it('writes the task back as the values the row holds', () => {
      for (const status of TASK_STATUSES) {
        for (const priority of TASK_PRIORITIES) {
          for (const category of TASK_CATEGORIES) {
            const values = toValues(toTask(aRow({ status, priority, category })));

            expect(values.owner_id).toBe(OWNER);
            expect(values.title).toBe(TITLE);
            expect(values.description).toBe('');
            expect(values.status).toBe(status);
            expect(values.priority).toBe(priority);
            expect(values.category).toBe(category);
          }
        }
      }
    });

    it('names the columns the statements read', () => {
      expect(TASK_COLUMNS).toBe(
        'id, owner_id, title, description, status, priority, category, due_at, completed_at, archived_at, created_at, updated_at',
      );
    });
  });

  describe('the listing statement', () => {
    it('reads the tasks that are late', () => {
      const statements = buildListingStatements(OWNER, {
        status: null,
        category: null,
        priority: null,
        due: 'overdue',
        search: null,
        page: 1,
        pageSize: 20,
      });

      expect(statements.page.sql).toContain('due_at < now()');
      expect(statements.count.sql).toContain('due_at < now()');
    });

    it('reads the tasks that are coming', () => {
      const statements = buildListingStatements(OWNER, {
        status: null,
        category: null,
        priority: null,
        due: 'upcoming',
        search: null,
        page: 1,
        pageSize: 20,
      });

      expect(statements.page.sql).toContain('due_at >= now()');
    });

    it('reads the tasks that are in hand', () => {
      const statements = buildListingStatements(OWNER, {
        status: null,
        category: null,
        priority: null,
        due: null,
        archived: null,
        search: null,
        page: 1,
        pageSize: 20,
      });

      expect(statements.page.sql).toContain('archived_at IS NULL');
    });

    it('reads the tasks that were put away', () => {
      const statements = buildListingStatements(OWNER, {
        status: null,
        category: null,
        priority: null,
        due: null,
        archived: true,
        search: null,
        page: 1,
        pageSize: 20,
      });

      expect(statements.page.sql).toContain('archived_at IS NOT NULL');
    });

    it('reads the tasks in the order the caller names', () => {
      const statements = buildListingStatements(OWNER, {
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

      expect(statements.page.sql).toContain('due_at ASC NULLS LAST');
    });

    it('reads the tasks newest first when the caller names no order', () => {
      const statements = buildListingStatements(OWNER, {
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

      expect(statements.page.sql).toContain('created_at DESC');
      expect(statements.page.sql).not.toContain('NULLS LAST');
    });

    it('reads the tasks with no date they are due', () => {
      const statements = buildListingStatements(OWNER, {
        status: null,
        category: null,
        priority: null,
        due: 'none',
        search: null,
        page: 1,
        pageSize: 20,
      });

      expect(statements.page.sql).toContain('due_at IS NULL');
    });
  });

  describe('the update statement', () => {
    it('writes the status and the timestamp when only the status is named', () => {
      const statement = buildUpdateStatement(TASK_ID, OWNER, [{ field: 'status', value: 'in_progress' }]);

      expect(statement.sql).toBe(
        `WITH amended AS (UPDATE tasks SET status = $3, completed_at = NULL, updated_at = GREATEST(now(), updated_at + INTERVAL '1 millisecond') WHERE id = $1 AND owner_id = $2 RETURNING ${TASK_COLUMNS}) SELECT * FROM amended`,
      );
      expect(statement.parameters).toEqual([TASK_ID, OWNER, 'in_progress']);
    });

    it('keeps the moment the task was finished when the task becomes done', () => {
      const statement = buildUpdateStatement(TASK_ID, OWNER, [{ field: 'status', value: 'done' }]);

      expect(statement.sql).toContain('completed_at = now()');
    });

    it('puts the task away when the caller says it is put away', () => {
      const statement = buildUpdateStatement(TASK_ID, OWNER, [{ field: 'archived', value: true }]);

      expect(statement.sql).toContain('archived_at = now()');
      expect(statement.parameters).toEqual([TASK_ID, OWNER]);
    });

    it('takes the task out of the drawer when the caller says it is not put away', () => {
      const statement = buildUpdateStatement(TASK_ID, OWNER, [{ field: 'archived', value: false }]);

      expect(statement.sql).toContain('archived_at = NULL');
    });

    it('refuses a putting away that is neither true nor false', () => {
      expect(() => buildUpdateStatement(TASK_ID, OWNER, [{ field: 'archived', value: 'yes' }])).toThrow(
        ValidationFailedError,
      );
    });

    it('writes the category and the timestamp when only the category is named', () => {
      const statement = buildUpdateStatement(TASK_ID, OWNER, [{ field: 'category', value: 'bug' }]);

      expect(statement.sql).toBe(
        `WITH amended AS (UPDATE tasks SET category = $3, updated_at = GREATEST(now(), updated_at + INTERVAL '1 millisecond') WHERE id = $1 AND owner_id = $2 RETURNING ${TASK_COLUMNS}) SELECT * FROM amended`,
      );
      expect(statement.parameters).toEqual([TASK_ID, OWNER, 'bug']);
    });

    it('writes the date the task is due', () => {
      const statement = buildUpdateStatement(TASK_ID, OWNER, [{ field: 'dueAt', value: '2026-10-21T12:00:00.000Z' }]);

      expect(statement.sql).toContain('due_at = $3');
      expect(statement.parameters[2]).toBeInstanceOf(Date);
      expect((statement.parameters[2] as Date).toISOString()).toBe('2026-10-21T12:00:00.000Z');
    });

    it('writes a task with no date it is due as a null', () => {
      const statement = buildUpdateStatement(TASK_ID, OWNER, [{ field: 'dueAt', value: null }]);

      expect(statement.sql).toContain('due_at = $3');
      expect(statement.parameters).toEqual([TASK_ID, OWNER, null]);
    });

    it('writes a cleared category as a null', () => {
      const statement = buildUpdateStatement(TASK_ID, OWNER, [{ field: 'category', value: null }]);

      expect(statement.sql).toContain('category = $3');
      expect(statement.parameters).toEqual([TASK_ID, OWNER, null]);
    });

    it('writes the category and the priority together with the timestamp', () => {
      const statement = buildUpdateStatement(TASK_ID, OWNER, [
        { field: 'category', value: 'chore' },
        { field: 'priority', value: 'high' },
      ]);

      expect(statement.sql).toBe(
        `WITH amended AS (UPDATE tasks SET category = $3, priority = $4, updated_at = GREATEST(now(), updated_at + INTERVAL '1 millisecond') WHERE id = $1 AND owner_id = $2 RETURNING ${TASK_COLUMNS}) SELECT * FROM amended`,
      );
      expect(statement.parameters).toEqual([TASK_ID, OWNER, 'chore', 'high']);
    });

    it('leaves the columns the caller did not name out of the statement', () => {
      const statement = buildUpdateStatement(TASK_ID, OWNER, [{ field: 'status', value: 'done' }]);

      expect(statement.sql).not.toContain('title =');
      expect(statement.sql).not.toContain('description =');
      expect(statement.sql).not.toContain('priority =');
      expect(statement.sql).not.toContain('category =');
    });

    it('writes the title trimmed and the description cleared as the domain holds them', () => {
      const statement = buildUpdateStatement(TASK_ID, OWNER, [
        { field: 'title', value: '  A new title  ' },
        { field: 'description', value: null },
      ]);

      expect(statement.parameters).toEqual([TASK_ID, OWNER, 'A new title', '']);
    });

    it('refuses a change the domain refuses and names the field', () => {
      expect(() => buildUpdateStatement(TASK_ID, OWNER, [{ field: 'status', value: 'archived' }])).toThrow(
        ValidationFailedError,
      );
    });

    it('refuses a change that names a field the task does not have', () => {
      expect(() => buildUpdateStatement(TASK_ID, OWNER, [{ field: 'ownerId', value: OTHER_OWNER }])).toThrow(
        ValidationFailedError,
      );
    });

    it('names every offending change in one refusal', () => {
      try {
        buildUpdateStatement(TASK_ID, OWNER, [
          { field: 'status', value: 'archived' },
          { field: 'title', value: 'a'.repeat(201) },
        ]);
        throw new Error('the amendment was built but a refusal was expected');
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationFailedError);
        expect((error as ValidationFailedError).details?.map((detail) => detail.field).sort()).toEqual([
          'status',
          'title',
        ]);
      }
    });
  });

  describe('the listing statements', () => {
    it('leads the predicate with the owner', () => {
      const statements = buildListingStatements(OWNER, { page: 1, pageSize: 20 });

      expect(statements.page.sql).toContain('WHERE owner_id = $1');
      expect(statements.count.sql).toContain('WHERE owner_id = $1');
      expect(statements.page.parameters[0]).toBe(OWNER);
      expect(statements.count.parameters[0]).toBe(OWNER);
    });

    it('gives the page and the count the same predicate', () => {
      const statements = buildListingStatements(OWNER, {
        status: 'open',
        category: 'bug',
        priority: 'high',
        search: 'checkout',
        page: 2,
        pageSize: 10,
      });

      const predicate = statements.page.sql
        .slice(statements.page.sql.indexOf('WHERE'), statements.page.sql.indexOf('ORDER BY'))
        .trim();

      expect(predicate).toContain('status = $2');
      expect(predicate).toContain('category = $3');
      expect(predicate).toContain('priority = $4');
      expect(predicate).toContain('title ILIKE $5');
      expect(statements.count.sql).toContain(predicate);
    });

    it('adds no predicate for a filter the caller did not supply', () => {
      const statements = buildListingStatements(OWNER, { page: 1, pageSize: 20 });

      expect(statements.page.sql).not.toContain('status =');
      expect(statements.page.sql).not.toContain('category =');
      expect(statements.page.sql).not.toContain('priority =');
      expect(statements.page.sql).not.toContain('ILIKE');
    });

    it('searches the title and the description with the same term', () => {
      const statements = buildListingStatements(OWNER, { search: 'checkout', page: 1, pageSize: 20 });

      expect(statements.page.sql).toContain("(title ILIKE $2 ESCAPE '\\' OR description ILIKE $2 ESCAPE '\\')");
      expect(statements.page.parameters[1]).toBe('%checkout%');
    });

    it('escapes the characters a pattern would read as wildcards', () => {
      const statements = buildListingStatements(OWNER, { search: '50%_', page: 1, pageSize: 20 });

      expect(statements.page.parameters[1]).toBe('%50\\%\\_%');
    });

    it('truncates the search term to two hundred characters', () => {
      const statements = buildListingStatements(OWNER, { search: 'a'.repeat(250), page: 1, pageSize: 20 });

      expect(statements.page.parameters[1]).toBe(`%${'a'.repeat(200)}%`);
    });

    it('truncates a search term of three hundred characters to two hundred before it reaches the statement', () => {
      const statements = buildListingStatements(OWNER, { search: 'a'.repeat(300), page: 1, pageSize: 20 });

      expect(statements.page.parameters[1]).toBe(`%${'a'.repeat(200)}%`);
      expect(statements.count.parameters[1]).toBe(`%${'a'.repeat(200)}%`);
    });

    it('orders by the creation time descending with the identifier', () => {
      const statements = buildListingStatements(OWNER, { page: 1, pageSize: 20 });

      expect(statements.page.sql).toContain('ORDER BY created_at DESC, id');
      expect(statements.count.sql).not.toContain('ORDER BY');
    });

    it('skips the rows of the pages before the one that was asked for', () => {
      const statements = buildListingStatements(OWNER, { page: 3, pageSize: 10 });

      expect(statements.page.parameters.slice(-2)).toEqual([10, 20]);
    });

    it('bounds the page and the page size at one', () => {
      const statements = buildListingStatements(OWNER, { page: 0, pageSize: 0 });

      expect(statements.page.parameters.slice(-2)).toEqual([1, 0]);
    });
  });

  describe('the repository', () => {
    it('inserts the columns the caller supplied and returns the stored row', async () => {
      const { repository, dataSource } = aRepository([[aRow()]]);

      const task = await repository.insert({ ownerId: OWNER, title: TITLE, now: T0 });

      expect(dataSource.statements[0]?.sql).toBe(
        `INSERT INTO tasks (owner_id, title, description, status, priority, category, due_at) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${TASK_COLUMNS}`,
      );
      expect(dataSource.statements[0]?.parameters).toEqual([OWNER, TITLE, '', 'open', null, null, null]);
      expect(task.id).toBe(TASK_ID);
      expect(task.ownerId).toBe(OWNER);
    });

    it('issues no statement when the domain refuses the creation', async () => {
      const { repository, dataSource } = aRepository();

      await expect(repository.insert({ ownerId: OWNER, title: 'a'.repeat(201), now: T0 })).rejects.toBeInstanceOf(
        ValidationFailedError,
      );
      await expect(repository.insert({ ownerId: OWNER, title: '   ', now: T0 })).rejects.toBeInstanceOf(
        ValidationFailedError,
      );

      expect(dataSource.statements).toHaveLength(0);
    });

    it('fails when the database returns no row for the inserted task', async () => {
      const { repository } = aRepository([[]]);

      await expect(repository.insert({ ownerId: OWNER, title: TITLE, now: T0 })).rejects.toThrow(/no row/);
    });

    it('loads a task with the owner in the predicate', async () => {
      const { repository, dataSource } = aRepository([[aRow()]]);

      const task = await repository.findById(OWNER, TASK_ID);

      expect(dataSource.statements[0]?.sql).toBe(`SELECT ${TASK_COLUMNS} FROM tasks WHERE id = $1 AND owner_id = $2`);
      expect(dataSource.statements[0]?.parameters).toEqual([TASK_ID, OWNER]);
      expect(task?.id).toBe(TASK_ID);
    });

    it('returns nothing for a task another account owns', async () => {
      const { repository } = aRepository([[]]);

      await expect(repository.findById(OTHER_OWNER, TASK_ID)).resolves.toBeNull();
    });

    it('lists the page and the count with the same predicate', async () => {
      const { repository, dataSource } = aRepository([[aRow()], [{ total: '1' }]]);

      const page = await repository.list(OWNER, { page: 1, pageSize: 20 });

      expect(dataSource.statements).toHaveLength(2);
      expect(dataSource.statements[0]?.sql).toContain('WHERE owner_id = $1');
      expect(dataSource.statements[1]?.sql).toContain('WHERE owner_id = $1');
      expect(page.items).toHaveLength(1);
      expect(page.page).toBe(1);
      expect(page.pageSize).toBe(20);
      expect(page.total).toBe(1);
      expect(page.totalPages).toBe(1);
    });

    it('reports no total when the count returns no row', async () => {
      const { repository } = aRepository([[], []]);

      const page = await repository.list(OWNER, { page: 1, pageSize: 20 });

      expect(page.total).toBe(0);
      expect(page.totalPages).toBe(0);
    });

    it.each([
      [0, 0],
      [1, 1],
      [20, 1],
      [25, 2],
    ])('reports %i total pages for a total of %i at a page size of twenty', async (total, totalPages) => {
      const { repository } = aRepository([[], [{ total: String(total) }]]);

      const page = await repository.list(OWNER, { page: 1, pageSize: 20 });

      expect(page.total).toBe(total);
      expect(page.totalPages).toBe(totalPages);
    });

    it('writes the amendment and the timestamp in one statement', async () => {
      const { repository, dataSource } = aRepository([[aRow({ status: 'in_progress', updated_at: T1 })]]);

      const task = await repository.update(OWNER, TASK_ID, [{ field: 'status', value: 'in_progress' }]);

      expect(dataSource.statements).toHaveLength(1);
      expect(dataSource.statements[0]?.sql).toContain('updated_at = GREATEST(now()');
      expect(dataSource.statements[0]?.sql).toContain('WHERE id = $1 AND owner_id = $2');
      expect(task?.status).toBe('in_progress');
      expect(task?.updatedAt).toBe(T1);
    });

    it('reports no amendment when the statement matched no row', async () => {
      const { repository } = aRepository([[]]);

      await expect(repository.update(OTHER_OWNER, TASK_ID, [{ field: 'status', value: 'done' }])).resolves.toBeNull();
    });

    it('issues no statement when the domain refuses the amendment', async () => {
      const { repository, dataSource } = aRepository();

      await expect(
        repository.update(OWNER, TASK_ID, [{ field: 'title', value: 'a'.repeat(201) }]),
      ).rejects.toBeInstanceOf(ValidationFailedError);

      expect(dataSource.statements).toHaveLength(0);
    });

    it('removes the row and reports the number of rows', async () => {
      const { repository, dataSource } = aRepository([[{ affected: '1' }]]);

      await expect(repository.delete(OWNER, TASK_ID)).resolves.toBe(1);
      expect(dataSource.statements[0]?.sql).toBe(
        'WITH removed AS (DELETE FROM tasks WHERE id = $1 AND owner_id = $2 RETURNING id) SELECT count(*) AS affected FROM removed',
      );
      expect(dataSource.statements[0]?.parameters).toEqual([TASK_ID, OWNER]);
    });

    it('reports no row removed for a task another account owns', async () => {
      const { repository } = aRepository([[]]);

      await expect(repository.delete(OTHER_OWNER, TASK_ID)).resolves.toBe(0);
    });
  });
});
