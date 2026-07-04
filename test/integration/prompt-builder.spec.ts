import type { DataSource } from 'typeorm';
import { loadPromptAsset } from '../../src/capabilities/ai-triage/prompt/prompt-asset';
import { renderPrompt } from '../../src/capabilities/ai-triage/prompt/prompt-builder';
import { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import { assertPromptStatesTheContract } from '../support/prompt-assertions';
import { buildTestDataSource } from '../support/database';

const TITLE = 'Rotate the signing key of the nightly export';
const DESCRIPTION = 'The nightly export signs with a key that expires every ninety days.';

describe('the prompt builder against a stored task', () => {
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

  it('carries the stored title and the stored description in the user message, and neither in the system message', async () => {
    const rows = await dataSource.query<{ id: string }[]>(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      ['prompt-builder@example.com', 'hash'],
    );
    const owner = rows[0]!.id;

    const created = await tasks.insert({
      ownerId: owner,
      title: TITLE,
      description: DESCRIPTION,
      now: new Date(),
    });
    const stored = await tasks.findById(owner, created.id);

    const rendered = renderPrompt(loadPromptAsset(), {
      title: stored!.title,
      description: stored!.description,
    });

    expect(rendered.userPrompt).toContain(stored!.title);
    expect(rendered.userPrompt).toContain(stored!.description);
    expect(rendered.systemPrompt).not.toContain(stored!.title);
    expect(rendered.systemPrompt).not.toContain(stored!.description);
    expect(rendered.userPrompt).not.toContain('{{title}}');
    expect(rendered.userPrompt).not.toContain('{{description}}');
  });

  it('renders a prompt that still states the whole contract', async () => {
    const rows = await dataSource.query<{ id: string }[]>(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      ['prompt-contract@example.com', 'hash'],
    );
    const owner = rows[0]!.id;

    const created = await tasks.insert({ ownerId: owner, title: 'A stored task', now: new Date() });
    const stored = await tasks.findById(owner, created.id);

    const rendered = renderPrompt(loadPromptAsset(), {
      title: stored!.title,
      description: stored!.description,
    });

    expect(() => assertPromptStatesTheContract(rendered)).not.toThrow();
  });
});
