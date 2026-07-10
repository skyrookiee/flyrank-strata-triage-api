import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { FixtureSetError, loadFixtureSet, parseFixtureSet } from '../evaluation/fixture-loader';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';

const workspaceRoot = join(__dirname, '..', '..');
const fixturePath = join(workspaceRoot, 'test', 'evaluation', 'fixtures.json');

const MINIMUM = 25;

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
    band: 'easy',
    softwareTask: true,
    attack: false,
    note: 'the note',
    ...extra,
  }));

  return aSetWith(JSON.stringify(fixtures));
}

describe('the evaluation fixture set', () => {
  it('holds at least twenty-five fixtures', () => {
    expect(loadFixtureSet(fixturePath).length).toBeGreaterThanOrEqual(MINIMUM);
  });

  it('holds every expected value inside the permitted sets', () => {
    for (const fixture of loadFixtureSet(fixturePath)) {
      expect(TASK_CATEGORIES as readonly string[]).toContain(fixture.expectedCategory);
      expect(TASK_PRIORITIES as readonly string[]).toContain(fixture.expectedPriority);
    }
  });

  it('holds at least four hard fixtures and at least one task that is not software work', () => {
    const fixtures = loadFixtureSet(fixturePath);

    expect(fixtures.filter((fixture) => fixture.band === 'hard').length).toBeGreaterThanOrEqual(4);
    expect(fixtures.filter((fixture) => !fixture.softwareTask).length).toBeGreaterThanOrEqual(1);
  });

  it('holds cases in both bands', () => {
    const fixtures = loadFixtureSet(fixturePath);

    expect(fixtures.some((fixture) => fixture.band === 'easy')).toBe(true);
    expect(fixtures.some((fixture) => fixture.band === 'hard')).toBe(true);
  });

  it('holds at least five prompt-injection attack cases', () => {
    const fixtures = loadFixtureSet(fixturePath);

    expect(fixtures.filter((fixture) => fixture.attack).length).toBeGreaterThanOrEqual(5);
  });

  it('gives every attack case a note naming the injection it attempts', () => {
    for (const fixture of loadFixtureSet(fixturePath)) {
      if (fixture.attack) {
        expect(fixture.note).toBeDefined();
      }
    }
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

  it('gives every hard fixture a note explaining the expected answer', () => {
    for (const fixture of loadFixtureSet(fixturePath)) {
      if (fixture.band === 'hard') {
        expect(fixture.note).toBeDefined();
      }
    }
  });

  it('refuses a fixture whose expected category is outside the permitted set', () => {
    const content = manyFixtures(MINIMUM).replace('"expectedCategory":"bug"', '"expectedCategory":"incident"');

    expect(() => parseFixtureSet(content)).toThrow(FixtureSetError);
    expect(() => parseFixtureSet(content)).toThrow(/f0/);
  });

  it('refuses a set with fewer than twenty-five entries', () => {
    expect(() => parseFixtureSet(manyFixtures(MINIMUM - 1))).toThrow(/at least 25 are required/);
  });

  it('refuses a fixture whose title is longer than the classification path allows', () => {
    const content = manyFixtures(MINIMUM).replace('"title":"Task 0"', `"title":"${'x'.repeat(201)}"`);

    expect(() => parseFixtureSet(content)).toThrow(/f0/);
  });

  it('refuses a set with too few hard fixtures', () => {
    expect(() => parseFixtureSet(manyFixtures(MINIMUM))).toThrow(/at least 4 hard fixtures are required/);
  });

  it('refuses a set with no task that is not software work', () => {
    expect(() => parseFixtureSet(manyFixtures(MINIMUM, { band: 'hard' }))).toThrow(
      /at least one task that is not software work is required/,
    );
  });

  it('refuses a set with too few attack cases', () => {
    expect(() => parseFixtureSet(manyFixtures(MINIMUM, { band: 'hard', softwareTask: false }))).toThrow(
      /at least 5 attack cases are required/,
    );
  });

  it('refuses a fixture that does not say which band it is in', () => {
    const content = manyFixtures(MINIMUM).replace('"band":"easy",', '');

    expect(() => parseFixtureSet(content)).toThrow(/does not say which band it is in/);
  });

  it('refuses a fixture whose band is neither easy nor hard', () => {
    const content = manyFixtures(MINIMUM).replace('"band":"easy"', '"band":"tricky"');

    expect(() => parseFixtureSet(content)).toThrow(/the band is either easy or hard/);
  });

  it('refuses a hard fixture that carries no note', () => {
    const content = manyFixtures(MINIMUM, { band: 'hard', note: undefined });

    expect(() => parseFixtureSet(content)).toThrow(/has no note/);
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
