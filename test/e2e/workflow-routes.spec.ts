import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { registerTaskApplication } from '../support/task-application';

const PASSWORD = 'a-long-enough-password';
const WORKFLOWS = '/api/v1/workflows';

interface NodeBody {
  readonly id: string;
  readonly prompt: string;
  readonly yes: string | null;
  readonly no: string | null;
}

interface WorkflowBody {
  readonly id: string;
  readonly name: string;
  readonly graph: { readonly nodes: readonly NodeBody[] };
  readonly createdAt: string;
  readonly updatedAt: string;
}

interface PageBody {
  readonly items: readonly WorkflowBody[];
  readonly total: number;
}

interface ErrorBody {
  readonly code: string;
  readonly message: string;
  readonly details: { field: string; message: string }[] | null;
}

function aGraph(): object {
  return {
    nodes: [
      { id: 'first', prompt: 'Is this a defect?', yes: 'second', no: 'second' },
      { id: 'second', prompt: 'Does it need a review?', yes: null, no: null },
    ],
  };
}

const application = registerTaskApplication();

describe('the workflow routes over HTTP', () => {
  let commandBus: CommandBus;
  let tokens: TokenService;
  let owner: string;
  let other: string;

  beforeAll(() => {
    const { app } = application();
    commandBus = app.get(CommandBus);
    tokens = app.get(TokenService);
  });

  beforeAll(async () => {
    owner = await anAccount('workflow-owner@example.com');
    other = await anAccount('workflow-other@example.com');
  });

  async function anAccount(email: string): Promise<string> {
    const account = await commandBus.execute<{ id: string }>(new RegisterAccountCommand(email, PASSWORD));

    return account.id;
  }

  function credentialOf(account: string): string {
    return `Bearer ${tokens.issue({ id: account, email: 'ada@example.com' }).accessToken}`;
  }

  async function create(account: string, body: object): Promise<request.Response> {
    return request(application().app.getHttpServer())
      .post(WORKFLOWS)
      .set('authorization', credentialOf(account))
      .send(body);
  }

  it('creates a workflow and answers with it and its identifier', async () => {
    const response = await create(owner, { name: 'Triage a defect', graph: aGraph() });

    expect(response.status).toBe(201);

    const body = response.body as WorkflowBody;

    expect(body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.name).toBe('Triage a defect');
    expect(body.graph.nodes).toHaveLength(2);
    expect(body.graph.nodes[0]?.yes).toBe('second');
    expect(body.graph.nodes[1]?.yes).toBeNull();
    expect(body.createdAt).toBeTruthy();
    expect(body.updatedAt).toBeTruthy();
  });

  it('gives the workflow to the account that created it', async () => {
    const response = await create(owner, { name: 'Owned by one account', graph: aGraph() });
    const body = response.body as WorkflowBody;

    const read = await request(application().app.getHttpServer())
      .get(`${WORKFLOWS}/${body.id}`)
      .set('authorization', credentialOf(owner));

    expect(read.status).toBe(200);
    expect((read.body as WorkflowBody).name).toBe('Owned by one account');
  });

  it('refuses a graph whose node has no YES edge and stores nothing', async () => {
    const before = await request(application().app.getHttpServer())
      .get(WORKFLOWS)
      .set('authorization', credentialOf(owner));

    const response = await create(owner, {
      name: 'A graph that cannot terminate',
      graph: {
        nodes: [
          { id: 'first', prompt: 'Is this a defect?', yes: null, no: 'second' },
          { id: 'second', prompt: 'Does it need a review?', yes: null, no: null },
        ],
      },
    });

    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).code).toBe('validation_failed');

    const after = await request(application().app.getHttpServer())
      .get(WORKFLOWS)
      .set('authorization', credentialOf(owner));

    expect((after.body as PageBody).total).toBe((before.body as PageBody).total);
  });

  it('refuses a graph in which every node leads onwards', async () => {
    const response = await create(owner, {
      name: 'A graph with no way to end',
      graph: {
        nodes: [
          { id: 'first', prompt: 'Is this a defect?', yes: 'second', no: 'second' },
          { id: 'second', prompt: 'Does it need a review?', yes: 'first', no: 'first' },
        ],
      },
    });

    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).code).toBe('validation_failed');
  });

  it("answers another account's workflow exactly as it answers one that does not exist", async () => {
    const created = await create(owner, { name: 'Not yours', graph: aGraph() });
    const body = created.body as WorkflowBody;

    const foreign = await request(application().app.getHttpServer())
      .get(`${WORKFLOWS}/${body.id}`)
      .set('authorization', credentialOf(other));
    const unknown = await request(application().app.getHttpServer())
      .get(`${WORKFLOWS}/1f0c9d2e-4c4a-4a5f-9f2a-2b6a3d5e7c81`)
      .set('authorization', credentialOf(other));

    expect(foreign.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect((foreign.body as ErrorBody).code).toBe('workflow_not_found');
    expect((foreign.body as ErrorBody).code).toBe((unknown.body as ErrorBody).code);
    expect((foreign.body as ErrorBody).message).toBe((unknown.body as ErrorBody).message);
    expect((foreign.body as ErrorBody).details).toEqual((unknown.body as ErrorBody).details);
  });

  it("lists the caller's workflows and no other account's", async () => {
    await create(owner, { name: 'Mine', graph: aGraph() });
    await create(other, { name: 'Theirs', graph: aGraph() });

    const listing = await request(application().app.getHttpServer())
      .get(WORKFLOWS)
      .set('authorization', credentialOf(owner));

    expect(listing.status).toBe(200);

    const page = listing.body as PageBody;

    expect(page.items.every((workflow) => workflow.name !== 'Theirs')).toBe(true);
    expect(page.items.some((workflow) => workflow.name === 'Mine')).toBe(true);
  });

  it('exports a workflow and replaces it with the same graph in a different order', async () => {
    const created = await create(owner, { name: 'Exported', graph: aGraph() });
    const body = created.body as WorkflowBody;

    const read = await request(application().app.getHttpServer())
      .get(`${WORKFLOWS}/${body.id}`)
      .set('authorization', credentialOf(owner));

    expect(read.status).toBe(200);

    const exported = (read.body as WorkflowBody).graph;
    const reversed = { nodes: [...exported.nodes].reverse() };

    const replaced = await request(application().app.getHttpServer())
      .put(`${WORKFLOWS}/${body.id}`)
      .set('authorization', credentialOf(owner))
      .send({ name: 'Exported and replaced', graph: reversed });

    expect(replaced.status).toBe(200);

    const after = replaced.body as WorkflowBody;

    expect(after.name).toBe('Exported and replaced');
    expect(after.graph.nodes[0]?.id).toBe('second');
    expect(after.graph.nodes[1]?.id).toBe('first');
  });

  it("refuses a replacement of another account's workflow", async () => {
    const created = await create(owner, { name: 'Not yours to replace', graph: aGraph() });
    const body = created.body as WorkflowBody;

    const response = await request(application().app.getHttpServer())
      .put(`${WORKFLOWS}/${body.id}`)
      .set('authorization', credentialOf(other))
      .send({ name: 'Mine now', graph: aGraph() });

    expect(response.status).toBe(404);
    expect((response.body as ErrorBody).code).toBe('workflow_not_found');
  });

  it('refuses a request with no credential', async () => {
    const response = await request(application().app.getHttpServer()).get(WORKFLOWS);

    expect(response.status).toBe(401);
    expect((response.body as ErrorBody).code).toBe('unauthorized');
  });
});
