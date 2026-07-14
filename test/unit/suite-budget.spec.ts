import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();

const EMPTIES_THE_DATABASE = /truncateTestDatabase\(/;

const DECLARES_A_BUDGET = /jest\.setTimeout\(\s*(\d[\d_]*)\s*\)/;

function setupFiles(): string[] {
  const found: string[] = [];

  for (const entry of readdirSync(join(workspaceRoot, 'test'), { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue;
    }

    const candidate = join(workspaceRoot, 'test', entry.name, 'setup.ts');

    if (existsSync(candidate)) {
      found.push(candidate);
    }
  }

  return found.sort();
}

function relativeToRepository(file: string): string {
  return file.slice(workspaceRoot.length + 1).replace(/\\/g, '/');
}

describe('the suites that talk to a real service', () => {
  it('are given a budget of their own', () => {
    const suites = setupFiles().filter((file) => EMPTIES_THE_DATABASE.test(readFileSync(file, 'utf8')));
    const without = suites
      .filter((file) => !DECLARES_A_BUDGET.test(readFileSync(file, 'utf8')))
      .map(relativeToRepository)
      .sort();

    expect(suites.map(relativeToRepository)).toEqual(['test/e2e/setup.ts', 'test/integration/setup.ts']);
    expect(without).toEqual([]);
  });
});
