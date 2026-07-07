import { ATTEMPT_STATUSES } from '../../src/capabilities/ai-triage/attempts/attempt-mapping';
import {
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from '../../src/capabilities/task-management/domain/task-values';
import { buildTestDataSource } from '../support/database';
import { compareValueSets } from '../support/value-set-mapping';
import type { ValueSet } from '../support/value-set-mapping';

const SERVICE_SETS: readonly ValueSet[] = [
  { name: 'task_status', values: TASK_STATUSES },
  { name: 'task_priority', values: TASK_PRIORITIES },
  { name: 'task_category', values: TASK_CATEGORIES },
  { name: 'ai_run_status', values: ATTEMPT_STATUSES },
];

async function databaseValueSets(): Promise<ValueSet[]> {
  const dataSource = buildTestDataSource();

  try {
    await dataSource.initialize();

    const rows = await dataSource.query<{ name: string; values: string }[]>(
      "SELECT t.typname AS name, string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) AS values FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' GROUP BY t.typname ORDER BY t.typname",
    );

    return rows.map((row) => ({ name: row.name, values: row.values.split(',') }));
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

describe('the service value sets and the database enumerations', () => {
  it('finds four sets in the service and four in the database', async () => {
    const database = await databaseValueSets();

    expect(SERVICE_SETS.map((set) => set.name)).toEqual([
      'task_status',
      'task_priority',
      'task_category',
      'ai_run_status',
    ]);
    expect(database.map((set) => set.name)).toEqual(['ai_run_status', 'task_category', 'task_priority', 'task_status']);
  });

  it('finds the same values on both sides', async () => {
    const database = await databaseValueSets();

    expect(compareValueSets(SERVICE_SETS, database)).toEqual({
      refused: [],
      unused: [],
      absent: [],
      extra: [],
    });
  });

  it('reports nothing when two sides agree', () => {
    const sets: readonly ValueSet[] = [{ name: 'task_status', values: ['open', 'done'] }];

    expect(compareValueSets(sets, sets)).toEqual({ refused: [], unused: [], absent: [], extra: [] });
  });

  it('reports a value the service writes and the database does not hold', () => {
    const difference = compareValueSets(
      [{ name: 'task_category', values: ['bug', 'urgent'] }],
      [{ name: 'task_category', values: ['bug'] }],
    );

    expect(difference.refused).toEqual(['task_category.urgent']);
    expect(difference.unused).toEqual([]);
  });

  it('reports a value the database holds and the service never writes', () => {
    const difference = compareValueSets(
      [{ name: 'task_category', values: ['bug'] }],
      [{ name: 'task_category', values: ['bug', 'chore'] }],
    );

    expect(difference.unused).toEqual(['task_category.chore']);
    expect(difference.refused).toEqual([]);
  });

  it('reports a set the service names and the database does not have', () => {
    const difference = compareValueSets([{ name: 'task_priority', values: ['low'] }], []);

    expect(difference.absent).toEqual(['task_priority']);
    expect(difference.extra).toEqual([]);
  });

  it('reports a set the database has and the service does not name', () => {
    const difference = compareValueSets([], [{ name: 'task_priority', values: ['low'] }]);

    expect(difference.extra).toEqual(['task_priority']);
    expect(difference.absent).toEqual([]);
  });

  it('reports the value the live database holds when the compared service list is missing one', async () => {
    const database = await databaseValueSets();
    const withoutChore: readonly ValueSet[] = SERVICE_SETS.map((set) =>
      set.name === 'task_category' ? { name: set.name, values: set.values.filter((value) => value !== 'chore') } : set,
    );

    const difference = compareValueSets(withoutChore, database);

    expect(difference.unused).toEqual(['task_category.chore']);
  });
});
