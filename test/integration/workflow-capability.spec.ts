import type { DataSource } from 'typeorm';
import { CreateWorkflowCommand } from '../../src/capabilities/task-management/commands/create-workflow.command';
import { CreateWorkflowHandler } from '../../src/capabilities/task-management/commands/create-workflow.handler';
import { ReplaceWorkflowCommand } from '../../src/capabilities/task-management/commands/replace-workflow.command';
import { ReplaceWorkflowHandler } from '../../src/capabilities/task-management/commands/replace-workflow.handler';
import { ListWorkflowsQuery } from '../../src/capabilities/task-management/queries/list-workflows.query';
import { ListWorkflowsHandler } from '../../src/capabilities/task-management/queries/list-workflows.handler';
import { ReadWorkflowQuery } from '../../src/capabilities/task-management/queries/read-workflow.query';
import { ReadWorkflowHandler } from '../../src/capabilities/task-management/queries/read-workflow.handler';
import { WorkflowRepository } from '../../src/capabilities/task-management/persistence/workflow.repository';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';
import { WorkflowNotFoundError } from '../../src/capabilities/service-runtime/errors/service-error';
import { validateWorkflowRequest } from '../../src/capabilities/task-management/workflow-request';
import { parseWorkflowListing } from '../../src/capabilities/task-management/workflow-request';
import { toWorkflowPageResponse, toWorkflowResponse } from '../../src/capabilities/task-management/workflow-response';
import { isWorkflowIdentifier } from '../../src/capabilities/task-management/workflow-identifier';
import { buildTestDataSource } from '../support/database';

const GRAPH = {
  nodes: [
    { id: 'first', prompt: 'Is this a defect?', yes: 'second', no: 'second' },
    { id: 'second', prompt: 'Does it need a review?', yes: null, no: null },
  ],
};

describe('the workflow capability', () => {
  let dataSource: DataSource;
  let workflows: WorkflowRepository;
  let create: CreateWorkflowHandler;
  let read: ReadWorkflowHandler;
  let replace: ReplaceWorkflowHandler;
  let list: ListWorkflowsHandler;

  beforeAll(async () => {
    dataSource = buildTestDataSource();
    await dataSource.initialize();
    workflows = new WorkflowRepository(dataSource);
    create = new CreateWorkflowHandler(workflows);
    read = new ReadWorkflowHandler(workflows);
    replace = new ReplaceWorkflowHandler(workflows);
    list = new ListWorkflowsHandler(workflows);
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

  it('creates a workflow and hands back the stored one', async () => {
    const owner = await anAccount('workflow-create@example.com');

    const stored = await create.execute(new CreateWorkflowCommand(owner, { name: 'Triage', graph: GRAPH }));

    expect(stored.ownerId).toBe(owner);
    expect(stored.name).toBe('Triage');
    expect(stored.graph.nodes).toHaveLength(2);
  });

  it('reads a workflow the owner holds', async () => {
    const owner = await anAccount('workflow-read@example.com');
    const created = await create.execute(new CreateWorkflowCommand(owner, { name: 'Triage', graph: GRAPH }));

    const found = await read.execute(new ReadWorkflowQuery(owner, created.id));

    expect(found.id).toBe(created.id);
  });

  it('answers a workflow another account holds as one that does not exist', async () => {
    const owner = await anAccount('workflow-read-one@example.com');
    const other = await anAccount('workflow-read-two@example.com');
    const created = await create.execute(new CreateWorkflowCommand(owner, { name: 'Triage', graph: GRAPH }));

    await expect(read.execute(new ReadWorkflowQuery(other, created.id))).rejects.toThrow(WorkflowNotFoundError);
  });

  it('answers an identifier that is not an identifier as one that does not exist', async () => {
    const owner = await anAccount('workflow-read-three@example.com');

    await expect(read.execute(new ReadWorkflowQuery(owner, 'not-an-identifier'))).rejects.toThrow(
      WorkflowNotFoundError,
    );
  });

  it('replaces a workflow and advances its moment', async () => {
    const owner = await anAccount('workflow-replace@example.com');
    const created = await create.execute(new CreateWorkflowCommand(owner, { name: 'Before', graph: GRAPH }));

    const replaced = await replace.execute(
      new ReplaceWorkflowCommand(owner, created.id, {
        name: 'After',
        graph: { nodes: [{ id: 'only', prompt: 'Is it done?', yes: null, no: null }] },
      }),
    );

    expect(replaced.name).toBe('After');
    expect(replaced.graph.nodes).toHaveLength(1);
    expect(replaced.updatedAt.getTime()).toBeGreaterThanOrEqual(created.updatedAt.getTime());
  });

  it("answers a replacement of another account's workflow as one that does not exist", async () => {
    const owner = await anAccount('workflow-replace-one@example.com');
    const other = await anAccount('workflow-replace-two@example.com');
    const created = await create.execute(new CreateWorkflowCommand(owner, { name: 'Triage', graph: GRAPH }));

    await expect(
      replace.execute(new ReplaceWorkflowCommand(other, created.id, { name: 'Mine now', graph: GRAPH })),
    ).rejects.toThrow(WorkflowNotFoundError);
  });

  it('answers a replacement of an identifier that is not an identifier as one that does not exist', async () => {
    const owner = await anAccount('workflow-replace-three@example.com');

    await expect(
      replace.execute(new ReplaceWorkflowCommand(owner, 'not-an-identifier', { name: 'Mine', graph: GRAPH })),
    ).rejects.toThrow(WorkflowNotFoundError);
  });

  it("lists the owner's workflows and no other account's", async () => {
    const owner = await anAccount('workflow-list@example.com');
    const other = await anAccount('workflow-list-other@example.com');

    await create.execute(new CreateWorkflowCommand(owner, { name: 'Mine', graph: GRAPH }));
    await create.execute(new CreateWorkflowCommand(other, { name: 'Theirs', graph: GRAPH }));

    const page = await list.execute(new ListWorkflowsQuery(owner, { page: 1, pageSize: 20 }));

    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.name).toBe('Mine');
    expect(page.total).toBe(1);
    expect(page.totalPages).toBe(1);
  });

  it('carries the listing through the same mapping a single workflow carries', async () => {
    const owner = await anAccount('workflow-mapping@example.com');
    const created = await create.execute(new CreateWorkflowCommand(owner, { name: 'Triage', graph: GRAPH }));

    const page = await list.execute(new ListWorkflowsQuery(owner, { page: 1, pageSize: 20 }));

    expect(toWorkflowPageResponse(page).items[0]).toEqual(toWorkflowResponse(created));
  });

  it('names an identifier that names nothing as not an identifier', () => {
    expect(isWorkflowIdentifier('1f0c9d2e-4c4a-4a5f-9f2a-2b6a3d5e7c81')).toBe(true);
    expect(isWorkflowIdentifier('not-an-identifier')).toBe(false);
  });

  it('refuses a request whose name and graph are both wrong', () => {
    expect(() => validateWorkflowRequest({ name: '', graph: { nodes: [] } })).toThrow(ValidationFailedError);
    expect(() => validateWorkflowRequest({ name: 'Triage' })).toThrow(ValidationFailedError);
    expect(() => validateWorkflowRequest({ name: 'Triage', graph: GRAPH, owner: 'someone' })).toThrow(
      ValidationFailedError,
    );
  });

  it('refuses a name that is blank, absent or too long', () => {
    expect(() => validateWorkflowRequest({ name: '   ', graph: GRAPH })).toThrow(ValidationFailedError);
    expect(() => validateWorkflowRequest({ name: 'x'.repeat(201), graph: GRAPH })).toThrow(ValidationFailedError);
    expect(() => validateWorkflowRequest({ name: 42, graph: GRAPH })).toThrow(ValidationFailedError);
  });

  it('refuses a graph that could not terminate and a graph with nowhere to go', () => {
    expect(() =>
      validateWorkflowRequest({
        name: 'Triage',
        graph: { nodes: [{ id: 'only', prompt: 'Is it done?', yes: null, no: 'nowhere' }] },
      }),
    ).toThrow(ValidationFailedError);
    expect(() =>
      validateWorkflowRequest({
        name: 'Triage',
        graph: {
          nodes: [
            { id: 'only', prompt: 'Is it done?', yes: null, no: null },
            { id: 'only', prompt: 'Is it?', yes: null, no: null },
          ],
        },
      }),
    ).toThrow(ValidationFailedError);
  });

  it('serves the first page of twenty when the listing names none', () => {
    expect(parseWorkflowListing({})).toEqual({ page: 1, pageSize: 20 });
    expect(parseWorkflowListing({ page: '3', pageSize: '5' })).toEqual({ page: 3, pageSize: 5 });
  });

  it('refuses a listing parameter it does not accept', () => {
    expect(() => parseWorkflowListing({ status: 'open' })).toThrow(ValidationFailedError);
    expect(() => parseWorkflowListing({ page: 'first' })).toThrow(ValidationFailedError);
    expect(() => parseWorkflowListing({ page: '0' })).toThrow(ValidationFailedError);
    expect(() => parseWorkflowListing({ pageSize: '101' })).toThrow(ValidationFailedError);
  });
});
