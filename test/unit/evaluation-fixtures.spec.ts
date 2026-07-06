import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { FixtureSetError, loadFixtureSet, parseFixtureSet } from '../evaluation/fixture-loader';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';

const workspaceRoot = join(__dirname, '..', '..');
const fixturePath = join(workspaceRoot, 'test', 'evaluation', 'fixtures.json');

function aSetWith(fixtures: string): string {
  return JSON.stringify({
    version: 1,
    fixtures: JSON.parse(fixtures) as unknown[],
  });
}

function manyFixtures(count: number, extra: Record<string, unknown> = {}): string {
  const fixtures = Array.from({ length: count }, (_, index) => ({
    id: `f${index}`,
    title: `Task ${index}`,
    description: `The description of task ${index}`,
    expectedCategory: 'bug',
    expectedPriority: 'medium',
    ambiguous: false,
    softwareTask: true,
    ...extra,
  }));

  return aSetWith(JSON.stringify(fixtures));
}

describe('the evaluation fixture set', () => {
  it('holds at least twenty fixtures', () => {
    expect(loadFixtureSet(fixturePath).length).toBeGreaterThanOrEqual(20);
  });

  it('holds every expected value inside the permitted sets', () => {
    for (const fixture of loadFixtureSet(fixturePath)) {
      expect(TASK_CATEGORIES as readonly string[]).toContain(fixture.expectedCategory);
      expect(TASK_PRIORITIES as readonly string[]).toContain(fixture.expectedPriority);
    }
  });

  it('holds at least four ambiguous fixtures and at least one task that is not software work', () => {
    const fixtures = loadFixtureSet(fixturePath);

    expect(fixtures.filter((fixture) => fixture.ambiguous).length).toBeGreaterThanOrEqual(4);
    expect(fixtures.filter((fixture) => !fixture.softwareTask).length).toBeGreaterThanOrEqual(1);
  });

  it('covers every category and every priority', () => {
    const fixtures = loadFixtureSet(fixturePath);

    for (const category of TASK_CATEGORIES) {
      expect(fixtures.some((fixture) => fixture.expectedCategory === category)).toBe(true);
    }
    for (const priority of TASK_PRIORITIES) {
      expect(fixtures.some((fixture) => fixture.expectedPriority === priority)).toBe(true);
    }
  });

  it('gives every ambiguous fixture a note explaining the expected answer', () => {
    for (const fixture of loadFixtureSet(fixturePath)) {
      if (fixture.ambiguous) {
        expect(fixture.note).toBeDefined();
      }
    }
  });

  it('refuses a fixture whose expected category is outside the permitted set', () => {
    const content = manyFixtures(20).replace('"expectedCategory":"bug"', '"expectedCategory":"incident"');

    expect(() => parseFixtureSet(content)).toThrow(FixtureSetError);
    expect(() => parseFixtureSet(content)).toThrow(/f0/);
  });

  it('refuses a set with fewer than twenty entries', () => {
    expect(() => parseFixtureSet(manyFixtures(19))).toThrow(/at least 20 are required/);
  });

  it('refuses a fixture whose title is longer than the classification path allows', () => {
    const content = manyFixtures(20).replace('"title":"Task 0"', `"title":"${'x'.repeat(201)}"`);

    expect(() => parseFixtureSet(content)).toThrow(/f0/);
  });

  it('refuses a set with too few ambiguous fixtures', () => {
    expect(() => parseFixtureSet(manyFixtures(20))).toThrow(/at least 4 are required/);
  });

  it('refuses a set with no task that is not software work', () => {
    expect(() => parseFixtureSet(manyFixtures(20, { ambiguous: true }))).toThrow(
      /at least one task that is not software work is required/,
    );
  });

  it('refuses a set whose version is not the one the loader reads', () => {
    expect(() => parseFixtureSet(JSON.stringify({ version: 2, fixtures: [] }))).toThrow(/version 1 is required/);
  });
});

describe('the evaluation harness and the three test projects', () => {
  it('is not collected by any of the three projects', () => {
    const evaluationDirectory = join(workspaceRoot, 'test', 'evaluation');
    const config = readFileSync(join(workspaceRoot, 'jest.config.js'), 'utf8');

    expect(collectableSpecs(evaluationDirectory)).toEqual([]);

    expect(config).toContain('<rootDir>/test/${name}');
    expect(config).toContain('<rootDir>/test/support');
    expect(config).not.toContain('test/evaluation');
  });

  it('is not part of the coverage measurement', () => {
    const config = readFileSync(join(workspaceRoot, 'jest.config.js'), 'utf8');

    expect(config).toContain("const collectCoverageFrom = ['src/**/*.ts'");
    expect(config).not.toContain('test/evaluation/**/*.ts');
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
