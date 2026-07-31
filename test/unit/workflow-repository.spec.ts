import type { DataSource } from 'typeorm';
import { WorkflowRepository } from '../../src/capabilities/task-management/persistence/workflow.repository';

const GRAPH = {
  nodes: [{ id: 'first', prompt: 'Is this a defect?', yes: null, no: null }],
};

const ROW = {
  id: '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f',
  owner_id: '0d2f6a1c-1111-2222-3333-444455556666',
  name: 'The triage workflow',
  graph: GRAPH,
  created_at: '2026-10-01T00:00:00.000Z',
  updated_at: new Date('2026-10-02T00:00:00.000Z'),
};

function aRepository(results: readonly unknown[][]): { repository: WorkflowRepository; query: jest.Mock } {
  let call = 0;
  const query = jest.fn(() => Promise.resolve(results[call++] ?? []));

  return { repository: new WorkflowRepository({ query } as unknown as DataSource), query };
}

describe('the workflow repository', () => {
  it('inserts a workflow and reads the graph back', async () => {
    const { repository, query } = aRepository([[ROW]]);

    const workflow = await repository.insert(ROW.owner_id, ROW.name, GRAPH);

    expect(workflow.id).toBe(ROW.id);
    expect(workflow.graph).toEqual(GRAPH);
    expect(workflow.createdAt).toEqual(new Date('2026-10-01T00:00:00.000Z'));
    expect(workflow.updatedAt).toEqual(new Date('2026-10-02T00:00:00.000Z'));
    expect(query.mock.calls[0]?.[1]).toEqual([ROW.owner_id, ROW.name, JSON.stringify(GRAPH)]);
  });

  it('refuses an insert the database did not answer', async () => {
    const { repository } = aRepository([[]]);

    await expect(repository.insert(ROW.owner_id, ROW.name, GRAPH)).rejects.toThrow('no row');
  });

  it('reads one workflow, or nothing for another account', async () => {
    const found = aRepository([[ROW]]);
    expect((await found.repository.findById(ROW.owner_id, ROW.id))?.id).toBe(ROW.id);

    const missing = aRepository([[]]);
    expect(await missing.repository.findById(ROW.owner_id, ROW.id)).toBeNull();
  });

  it('lists a page and counts what it has', async () => {
    const { repository } = aRepository([[ROW], [{ total: '1' }]]);

    const page = await repository.list(ROW.owner_id, { page: 1, pageSize: 20 });

    expect(page.items).toHaveLength(1);
    expect(page.total).toBe(1);
    expect(page.totalPages).toBe(1);
  });

  it('replaces a workflow and answers nothing when it is not the caller’s', async () => {
    const replaced = aRepository([[{ ...ROW, name: 'The renamed workflow' }]]);

    const workflow = await replaced.repository.replace(ROW.owner_id, ROW.id, 'The renamed workflow', GRAPH);

    expect(workflow?.name).toBe('The renamed workflow');

    const missing = aRepository([[]]);
    expect(await missing.repository.replace(ROW.owner_id, ROW.id, 'The renamed workflow', GRAPH)).toBeNull();
  });
});
