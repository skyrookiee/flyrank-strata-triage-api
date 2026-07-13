import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();

function read(relative: string): string {
  return readFileSync(join(workspaceRoot, relative), 'utf8');
}

describe('the container check', () => {
  it('runs the container in the environment the deployment runs it in', () => {
    const documented = /^NODE_ENV=(.+)$/m.exec(read('.env.example'))?.[1]?.trim();
    const used = /'NODE_ENV=([a-z]+)'/.exec(read('tools/container-check.mjs'))?.[1];

    expect(documented).toBe('development');
    expect(used).toBe(documented);
  });
});
