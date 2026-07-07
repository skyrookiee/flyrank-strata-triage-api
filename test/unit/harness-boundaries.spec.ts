import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();

describe('the harnesses and the three test projects', () => {
  it('are not collected by any of the three projects', () => {
    const config = readFileSync(join(workspaceRoot, 'jest.config.js'), 'utf8');

    for (const name of ['evaluation', 'measurement', 'live']) {
      expect(collectableSpecs(join(workspaceRoot, 'test', name))).toEqual([]);
    }

    expect(config).toContain('<rootDir>/test/${name}');
    expect(config).toContain('<rootDir>/test/support');
    expect(config).not.toContain('test/evaluation');
    expect(config).not.toContain('test/measurement');
    expect(config).not.toContain('test/live');
  });

  it('are not part of the coverage measurement', () => {
    const config = readFileSync(join(workspaceRoot, 'jest.config.js'), 'utf8');

    expect(config).toContain("const collectCoverageFrom = ['src/**/*.ts'");
    expect(config).not.toContain('test/evaluation/**/*.ts');
    expect(config).not.toContain('test/measurement/**/*.ts');
    expect(config).not.toContain('test/live/**/*.ts');
  });

  it('are built into directories the runner never reads', () => {
    for (const name of ['dist-evaluation', 'dist-measurement', 'dist-live']) {
      expect(readFileSync(join(workspaceRoot, '.gitignore'), 'utf8')).toContain(`${name}/`);
    }
  });
});

function collectableSpecs(directory: string): string[] {
  const found: string[] = [];

  for (const entry of readdirSync(directory)) {
    const location = join(directory, entry);

    if (statSync(location).isDirectory()) {
      found.push(...collectableSpecs(location));
    } else if (entry.endsWith('.spec.ts')) {
      found.push(location);
    }
  }

  return found;
}
