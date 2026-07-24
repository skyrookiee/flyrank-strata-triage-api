import { buildTestDataSource, truncateTestDatabase } from '../support/database';

const EXPECTED_COLUMNS: Record<string, string[]> = {
  users: ['id', 'email', 'password_hash', 'created_at', 'updated_at'],
  tasks: [
    'id',
    'owner_id',
    'title',
    'description',
    'status',
    'priority',
    'category',
    'created_at',
    'updated_at',
    'due_at',
    'completed_at',
    'archived_at',
  ],
  ai_classifications: [
    'id',
    'task_id',
    'status',
    'category',
    'priority',
    'confidence',
    'reason',
    'suggested_labels',
    'failure_reason',
    'model',
    'prompt_version',
    'provider_request_id',
    'input_tokens',
    'output_tokens',
    'duration_ms',
    'repair_count',
    'created_at',
  ],
};

const EXPECTED_INDEXES = [
  'users_email_lower_key',
  'tasks_owner_created_idx',
  'tasks_owner_status_idx',
  'tasks_owner_category_idx',
  'tasks_owner_priority_idx',
  'tasks_owner_due_idx',
  'tasks_owner_open_idx',
  'ai_classifications_task_created_idx',
  'ai_classifications_created_idx',
];

interface ColumnRow {
  readonly table_name: string;
  readonly column_name: string;
  readonly data_type: string;
  readonly character_maximum_length: number | null;
  readonly numeric_precision: number | null;
  readonly numeric_scale: number | null;
}

async function withDataSource<T>(
  work: (dataSource: Awaited<ReturnType<typeof buildTestDataSource>>) => Promise<T>,
): Promise<T> {
  const dataSource = buildTestDataSource();

  try {
    await dataSource.initialize();
    return await work(dataSource);
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

async function insertTask(dataSource: Awaited<ReturnType<typeof buildTestDataSource>>, email: string): Promise<string> {
  const owner = await dataSource.query<{ id: string }[]>(
    "INSERT INTO users (email, password_hash) VALUES ($1, 'hash') RETURNING id",
    [email],
  );
  const task = await dataSource.query<{ id: string }[]>(
    'INSERT INTO tasks (owner_id, title) VALUES ($1, $2) RETURNING id',
    [owner[0]!.id, 'a task'],
  );

  return task[0]!.id;
}

describe('the migrated schema', () => {
  it('holds the three tables', async () => {
    const tables = await withDataSource(async (dataSource) => {
      const rows = await dataSource.query<{ tablename: string }[]>(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('users', 'tasks', 'ai_classifications') ORDER BY tablename",
      );
      return rows.map((row) => row.tablename);
    });

    expect(tables).toEqual(['ai_classifications', 'tasks', 'users']);
  });

  it('gives each table exactly the documented columns', async () => {
    const columns = await withDataSource(async (dataSource) => {
      const rows = await dataSource.query<ColumnRow[]>(
        "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('users', 'tasks', 'ai_classifications') ORDER BY table_name, ordinal_position",
      );

      const collected: Record<string, string[]> = {};
      for (const row of rows) {
        collected[row.table_name] = [...(collected[row.table_name] ?? []), row.column_name];
      }
      return collected;
    });

    expect(columns).toEqual(EXPECTED_COLUMNS);
  });

  it('gives the columns their documented types', async () => {
    const columns = await withDataSource(async (dataSource) => {
      return dataSource.query<ColumnRow[]>(
        "SELECT table_name, column_name, data_type, character_maximum_length, numeric_precision, numeric_scale FROM information_schema.columns WHERE table_schema = 'public' AND ((table_name = 'tasks' AND column_name IN ('id', 'title', 'description', 'created_at')) OR (table_name = 'ai_classifications' AND column_name IN ('id', 'confidence', 'suggested_labels', 'repair_count')) OR (table_name = 'users' AND column_name IN ('id', 'email'))) ORDER BY table_name, ordinal_position",
      );
    });

    const named = new Map(columns.map((row) => [`${row.table_name}.${row.column_name}`, row]));

    expect(named.get('users.id')?.data_type).toBe('uuid');
    expect(named.get('users.email')?.character_maximum_length).toBe(320);
    expect(named.get('tasks.title')?.character_maximum_length).toBe(200);
    expect(named.get('tasks.description')?.data_type).toBe('text');
    expect(named.get('tasks.created_at')?.data_type).toBe('timestamp with time zone');
    expect(named.get('ai_classifications.confidence')?.numeric_precision).toBe(4);
    expect(named.get('ai_classifications.confidence')?.numeric_scale).toBe(3);
    expect(named.get('ai_classifications.suggested_labels')?.data_type).toBe('ARRAY');
    expect(named.get('ai_classifications.repair_count')?.data_type).toBe('smallint');
  });

  it('holds the four enumerations with the documented values in order', async () => {
    const enumerations = await withDataSource(async (dataSource) => {
      return dataSource.query<{ name: string; values: string }[]>(
        "SELECT t.typname AS name, string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) AS values FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' GROUP BY t.typname ORDER BY t.typname",
      );
    });

    expect(enumerations).toEqual([
      { name: 'ai_run_status', values: 'success,repaired,failed' },
      { name: 'task_category', values: 'bug,feature,chore,research,other' },
      { name: 'task_priority', values: 'low,medium,high' },
      { name: 'task_status', values: 'open,in_progress,done' },
    ]);
  });

  it('holds the documented indexes', async () => {
    const indexes = await withDataSource(async (dataSource) => {
      const rows = await dataSource.query<{ indexname: string }[]>(
        "SELECT indexname FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname",
      );
      return rows.map((row) => row.indexname);
    });

    for (const index of EXPECTED_INDEXES) {
      expect(indexes).toContain(index);
    }
  });

  it('refuses a second account with the same address in a different case', async () => {
    await withDataSource(async (dataSource) => {
      await dataSource.query("INSERT INTO users (email, password_hash) VALUES ('ada@example.com', 'hash')");

      await expect(
        dataSource.query("INSERT INTO users (email, password_hash) VALUES ('ADA@example.com', 'hash')"),
      ).rejects.toThrow(/users_email_lower_key/);
    });
  });

  it('refuses a blank title and accepts a title of two hundred characters', async () => {
    await withDataSource(async (dataSource) => {
      const owner = await dataSource.query<{ id: string }[]>(
        "INSERT INTO users (email, password_hash) VALUES ('grace@example.com', 'hash') RETURNING id",
      );

      await expect(
        dataSource.query("INSERT INTO tasks (owner_id, title) VALUES ($1, '   ')", [owner[0]!.id]),
      ).rejects.toThrow(/tasks_title_not_blank/);

      const accepted = await dataSource.query<{ title: string }[]>(
        'INSERT INTO tasks (owner_id, title) VALUES ($1, $2) RETURNING title',
        [owner[0]!.id, 't'.repeat(200)],
      );

      expect(accepted).toHaveLength(1);
    });
  });

  it('refuses a title of two hundred and one characters', async () => {
    await withDataSource(async (dataSource) => {
      const owner = await dataSource.query<{ id: string }[]>(
        "INSERT INTO users (email, password_hash) VALUES ('linus@example.com', 'hash') RETURNING id",
      );

      await expect(
        dataSource.query('INSERT INTO tasks (owner_id, title) VALUES ($1, $2)', [owner[0]!.id, 't'.repeat(201)]),
      ).rejects.toThrow(/value too long/);
    });
  });

  it('refuses a classification that is failed and carries a category', async () => {
    await withDataSource(async (dataSource) => {
      const task = await insertTask(dataSource, 'alan@example.com');

      await expect(
        dataSource.query(
          "INSERT INTO ai_classifications (task_id, status, category, failure_reason, model, prompt_version) VALUES ($1, 'failed', 'bug', 'the provider refused', 'model', 'prompt')",
          [task],
        ),
      ).rejects.toThrow(/ai_classifications_result_consistent/);
    });
  });

  it('refuses a classification whose confidence is above one', async () => {
    await withDataSource(async (dataSource) => {
      const task = await insertTask(dataSource, 'margaret@example.com');

      await expect(
        dataSource.query(
          "INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version) VALUES ($1, 'success', 'bug', 'high', 1.4, 'because', 'model', 'prompt')",
          [task],
        ),
      ).rejects.toThrow(/ai_classifications_result_consistent/);
    });
  });

  it('keeps a stored confidence of three decimal places', async () => {
    await withDataSource(async (dataSource) => {
      const task = await insertTask(dataSource, 'edsger@example.com');

      const rows = await dataSource.query<{ confidence: string }[]>(
        "INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version) VALUES ($1, 'success', 'bug', 'high', 0.980, 'because', 'model', 'prompt') RETURNING confidence",
        [task],
      );

      expect(rows[0]!.confidence).toBe('0.980');
    });
  });

  it('removes a classification with the task it belongs to', async () => {
    await withDataSource(async (dataSource) => {
      const task = await insertTask(dataSource, 'barbara@example.com');
      await dataSource.query(
        "INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version) VALUES ($1, 'success', 'bug', 'high', 0.5, 'because', 'model', 'prompt')",
        [task],
      );

      await dataSource.query('DELETE FROM tasks WHERE id = $1', [task]);

      const rows = await dataSource.query<{ id: string }[]>('SELECT id FROM ai_classifications WHERE task_id = $1', [
        task,
      ]);
      expect(rows).toHaveLength(0);
    });
  });

  it('removes the tasks of an account with the account', async () => {
    await withDataSource(async (dataSource) => {
      const owner = await dataSource.query<{ id: string }[]>(
        "INSERT INTO users (email, password_hash) VALUES ('katherine@example.com', 'hash') RETURNING id",
      );

      await dataSource.query("INSERT INTO tasks (owner_id, title) VALUES ($1, 'a task')", [owner[0]!.id]);
      await dataSource.query('DELETE FROM users WHERE id = $1', [owner[0]!.id]);

      const rows = await dataSource.query<{ id: string }[]>('SELECT id FROM tasks WHERE owner_id = $1', [owner[0]!.id]);
      expect(rows).toHaveLength(0);
    });
  });

  it('empties the three tables with the truncation helper and leaves them usable', async () => {
    await withDataSource(async (dataSource) => {
      const owner = await dataSource.query<{ id: string }[]>(
        "INSERT INTO users (email, password_hash) VALUES ('hedy@example.com', 'hash') RETURNING id",
      );
      const task = await dataSource.query<{ id: string }[]>(
        'INSERT INTO tasks (owner_id, title) VALUES ($1, $2) RETURNING id',
        [owner[0]!.id, 'a task'],
      );
      await dataSource.query(
        "INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version) VALUES ($1, 'success', 'bug', 'high', 0.5, 'because', 'model', 'prompt')",
        [task[0]!.id],
      );
    });

    await truncateTestDatabase();

    await withDataSource(async (dataSource) => {
      for (const table of ['users', 'tasks', 'ai_classifications']) {
        const rows = await dataSource.query<{ id: string }[]>(`SELECT id FROM ${table}`);
        expect(rows).toHaveLength(0);
      }

      const inserted = await dataSource.query<{ id: string }[]>(
        "INSERT INTO users (email, password_hash) VALUES ('after@example.com', 'hash') RETURNING id",
      );

      expect(inserted).toHaveLength(1);
    });
  });
});
