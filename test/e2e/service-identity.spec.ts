import { join } from 'node:path';
import { anApplicationCopy, hideTheManifests, remove } from '../support/application-copy';
import { ensureBuilt, runServiceUntilExit } from '../support/compiled-service';

describe('the service refuses to start when it cannot say which version it is', () => {
  beforeAll(() => {
    ensureBuilt();
  }, 120_000);

  it('exits with a non-zero status and names the manifest that carries no version', async () => {
    const root = anApplicationCopy('version-without-a-version', { name: 'strata-version-probe', private: true });

    try {
      const result = await runServiceUntilExit({}, { cwd: root });

      expect(result.code).not.toBe(0);
      expect(result.output).toContain('carries no version');
      expect(result.output).toContain(join(root, 'package.json'));
    } finally {
      remove(root);
    }
  }, 60_000);

  it('exits with a non-zero status and names the directory it looked above', async () => {
    const root = anApplicationCopy('version-without-a-manifest');

    try {
      const result = await runServiceUntilExit({ NODE_OPTIONS: hideTheManifests(root) }, { cwd: root });

      expect(result.code).not.toBe(0);
      expect(result.output).toContain('no package manifest was found above');
      expect(result.output).toContain(join(root, 'dist', 'capabilities', 'service-runtime'));
    } finally {
      remove(root);
    }
  }, 60_000);
});
