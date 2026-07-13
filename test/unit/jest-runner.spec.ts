import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const MARKER = 'STRATA_RUNNER_PROBE';
const WORKSPACE = join(__dirname, '..', '..');

describe('the test runner', () => {
  it('runs the suite it was asked for, and no other', () => {
    if (process.env[MARKER] === '1') {
      return;
    }

    const result = spawnSync(
      process.execPath,
      [join(WORKSPACE, 'tools', 'jest-project.mjs'), 'unit', '--testPathPattern', 'source-hygiene', '--listTests'],
      {
        cwd: WORKSPACE,
        encoding: 'utf8',
        env: { ...process.env, [MARKER]: '1' },
      },
    );

    expect(result.stdout).toContain('source-hygiene.spec.ts');
    expect(result.stdout).not.toContain('PASS unit test/unit/');
    expect(result.stdout).not.toContain('FAIL unit test/unit/');
  });
});
