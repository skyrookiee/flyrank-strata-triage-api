import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ensureBuilt, runServiceUntilExit } from '../support/compiled-service';

const workspaceRoot = join(__dirname, '..', '..');

function anApplicationCopy(name: string): string {
  const root = join(workspaceRoot, 'tmp', name);
  mkdirSync(root, { recursive: true });
  cpSync(join(workspaceRoot, 'dist'), join(root, 'dist'), { recursive: true });
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({ name: 'strata-asset-probe', version: '0.0.0', private: true }),
    'utf8',
  );

  return root;
}

function remove(root: string): void {
  rmSync(root, { recursive: true, force: true });
}

describe('the service refuses to start without a usable prompt asset', () => {
  beforeAll(() => {
    ensureBuilt();
  }, 120_000);

  it('exits with a non-zero status and names the location it looked at when the asset is absent', async () => {
    const root = anApplicationCopy('prompt-asset-absent');

    try {
      const result = await runServiceUntilExit({}, { cwd: root });

      expect(result.code).not.toBe(0);
      expect(result.output).toContain(join(root, 'prompts'));
      expect(result.output).not.toContain('"statusCode"');
    } finally {
      remove(root);
    }
  }, 60_000);

  it('exits with a non-zero status and names the location when the asset has no input section', async () => {
    const root = anApplicationCopy('prompt-asset-malformed');
    const directory = join(root, 'prompts');
    const file = join(directory, 'malformed.txt');
    mkdirSync(directory, { recursive: true });
    writeFileSync(file, '# Role\n\nClassify one task.\n', 'utf8');

    try {
      const result = await runServiceUntilExit({}, { cwd: root });

      expect(result.code).not.toBe(0);
      expect(result.output).toContain(file);
      expect(result.output).toContain('# Input');
      expect(result.output).not.toContain('"statusCode"');
    } finally {
      remove(root);
    }
  }, 60_000);

  it('exits with a non-zero status and names the missing placeholder when the input section is incomplete', async () => {
    const root = anApplicationCopy('prompt-asset-placeholder');
    const directory = join(root, 'prompts');
    const file = join(directory, 'incomplete.txt');
    mkdirSync(directory, { recursive: true });
    writeFileSync(file, '# Role\n\nThe title is written as `{{title}}`.\n\n# Input\ntitle: {{title}}\n', 'utf8');

    try {
      const result = await runServiceUntilExit({}, { cwd: root });

      expect(result.code).not.toBe(0);
      expect(result.output).toContain(file);
      expect(result.output).toContain('{{description}}');
      expect(result.output).not.toContain('"statusCode"');
    } finally {
      remove(root);
    }
  }, 60_000);
});
