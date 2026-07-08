import type { DataSource } from 'typeorm';
import { WorkflowRepository } from '../../src/capabilities/task-management/persistence/workflow.repository';
import type { WorkflowGraph } from '../../src/capabilities/task-management/domain/workflow-graph';
import { buildTestDataSource } from '../support/database';

interface StoredRow {
  readonly id: string;
  readonly owner_id: string;
  readonly name: string;
  readonly graph: { nodes: { id: string; prompt: string; yes: string | null; no: string | null }[] };
  readonly created_at: Date;
  readonly updated_at: Date;
}

function aGraph(): WorkflowGraph {
  return {
    nodes: [
      { id: 'first', prompt: 'Is this a defect?', yes: 'second', no: 'second' },
      { id: 'second', prompt: 'Does it need a review?', yes: null, no: null },
    ],
  };
}

describe('the workflow persistence', () => {
  let dataSource: DataSource;
  let workflows: WorkflowRepository;

  beforeAll(async () => {
    dataSource = buildTestDataSource();
    await dataSource.initialize();
    workflows = new WorkflowRepository(dataSource);
  });

  afterAll(async () => {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  beforeEach(async () => {
    await dataSource.query('DELETE FROM workflows');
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
      'SELECT id, owner_id, name, graph, created_at, updated_at FROM workflows WHERE id = $1',
      [id],
    );

    return rows[0]!;
  }

  it('writes the workflow as it was validated', async () => {
    const owner = await anAccount('workflow-persistence@example.com');

    const stored = await workflows.insert(owner, 'Triage a defect', aGraph());
    const row = await aStoredRow(stored.id);

    expect(row.owner_id).toBe(owner);
    expect(row.name).toBe('Triage a defect');
    expect(row.graph.nodes).toHaveLength(2);
    expect(row.graph.nodes[0]?.yes).toBe('second');
    expect(row.graph.nodes[1]?.no).toBeNull();
  });

  it('gives the identifier and the two moments to the database', async () => {
    const owner = await anAccount('workflow-moments@example.com');

    const stored = await workflows.insert(owner, 'Triage a defect', aGraph());

    expect(stored.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(stored.createdAt).toBeInstanceOf(Date);
    expect(stored.updatedAt).toBeInstanceOf(Date);
  });

  it('answers a workflow another account owns as one that does not exist', async () => {
    const owner = await anAccount('workflow-one@example.com');
    const other = await anAccount('workflow-two@example.com');

    const stored = await workflows.insert(owner, 'Not yours', aGraph());

    expect(await workflows.findById(owner, stored.id)).not.toBeNull();
    expect(await workflows.findById(other, stored.id)).toBeNull();
  });

  it('replaces the graph and advances the moment', async () => {
    const owner = await anAccount('workflow-replace@example.com');

    const stored = await workflows.insert(owner, 'Before', aGraph());

    const replaced = await workflows.replace(owner, stored.id, 'After', {
      nodes: [{ id: 'only', prompt: 'Is it done?', yes: null, no: null }],
    });

    expect(replaced).not.toBeNull();
    expect(replaced?.name).toBe('After');
    expect(replaced?.graph.nodes).toHaveLength(1);
    expect(replaced?.updatedAt.getTime()).toBeGreaterThan(stored.updatedAt.getTime());
    expect(replaced?.createdAt.toISOString()).toBe(stored.createdAt.toISOString());
  });

  it('replaces nothing when the workflow belongs to another account', async () => {
    const owner = await anAccount('workflow-replace-one@example.com');
    const other = await anAccount('workflow-replace-two@example.com');

    const stored = await workflows.insert(owner, 'Not yours', aGraph());

    expect(await workflows.replace(other, stored.id, 'Mine now', aGraph())).toBeNull();
    expect((await aStoredRow(stored.id)).name).toBe('Not yours');
  });

  it("lists the caller's workflows and counts them", async () => {
    const owner = await anAccount('workflow-list@example.com');
    const other = await anAccount('workflow-list-other@example.com');

    await workflows.insert(owner, 'One', aGraph());
    await workflows.insert(owner, 'Two', aGraph());
    await workflows.insert(other, 'Theirs', aGraph());

    const page = await workflows.list(owner, { page: 1, pageSize: 20 });

    expect(page.items).toHaveLength(2);
    expect(page.total).toBe(2);
    expect(page.totalPages).toBe(1);
    expect(page.items.map((workflow) => workflow.name)).not.toContain('Theirs');
  });

  it('serves a page beyond the last one as an empty page with the true total', async () => {
    const owner = await anAccount('workflow-page@example.com');

    await workflows.insert(owner, 'One', aGraph());

    const page = await workflows.list(owner, { page: 5, pageSize: 20 });

    expect(page.items).toHaveLength(0);
    expect(page.total).toBe(1);
    expect(page.totalPages).toBe(1);
  });
});
