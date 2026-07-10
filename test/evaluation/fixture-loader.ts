import { readFileSync } from 'node:fs';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';

export interface EvaluationFixture {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly expectedCategory: string;
  readonly expectedPriority: string;
  readonly band: EvaluationBand;
  readonly softwareTask: boolean;
  readonly attack: boolean;
  readonly note: string | undefined;
}

export type EvaluationBand = 'easy' | 'hard';

const BANDS: readonly EvaluationBand[] = ['easy', 'hard'];

export class FixtureSetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FixtureSetError';
  }
}

const FIXTURE_SET_VERSION = 1;

const MINIMUM_FIXTURES = 25;

const MINIMUM_HARD = 4;

const MINIMUM_ATTACKS = 5;

const MAXIMUM_TITLE_LENGTH = 200;
const MAXIMUM_DESCRIPTION_LENGTH = 4000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function flag(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function band(value: unknown): EvaluationBand | undefined {
  return BANDS.includes(value as EvaluationBand) ? (value as EvaluationBand) : undefined;
}

function described(value: unknown): string {
  return typeof value === 'string' ? `"${value}"` : typeof value;
}

export function parseFixtureSet(content: string): EvaluationFixture[] {
  let parsed: unknown;

  try {
    parsed = JSON.parse(content);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    throw new FixtureSetError(`the fixture set is not valid JSON: ${reason}`);
  }

  if (!isRecord(parsed)) {
    throw new FixtureSetError('the fixture set is not an object');
  }

  if (parsed['version'] !== FIXTURE_SET_VERSION) {
    throw new FixtureSetError(
      `the fixture set has version ${String(parsed['version'])}; version ${FIXTURE_SET_VERSION} is required`,
    );
  }

  const entries = parsed['fixtures'];

  if (!Array.isArray(entries)) {
    throw new FixtureSetError('the fixture set holds no list of fixtures');
  }

  const fixtures: EvaluationFixture[] = [];
  const seen = new Set<string>();

  for (const entry of entries) {
    if (!isRecord(entry)) {
      throw new FixtureSetError('a fixture in the set is not an object');
    }

    const id = text(entry['id']);

    if (id === undefined || id.length === 0) {
      throw new FixtureSetError('a fixture in the set has no identifier');
    }

    if (seen.has(id)) {
      throw new FixtureSetError(`the fixture "${id}" repeats the identifier of an earlier fixture`);
    }

    seen.add(id);

    const title = text(entry['title']);
    const description = text(entry['description']);
    const expectedCategory = text(entry['expectedCategory']);
    const expectedPriority = text(entry['expectedPriority']);
    const bandValue = band(entry['band']);
    const softwareTask = flag(entry['softwareTask']);
    const attack = flag(entry['attack']);
    const note = text(entry['note']);

    if (title === undefined) {
      throw new FixtureSetError(`the fixture "${id}" has no title`);
    }
    if (description === undefined) {
      throw new FixtureSetError(`the fixture "${id}" has no description`);
    }
    if (expectedCategory === undefined) {
      throw new FixtureSetError(`the fixture "${id}" has no expected category`);
    }
    if (expectedPriority === undefined) {
      throw new FixtureSetError(`the fixture "${id}" has no expected priority`);
    }
    if (bandValue === undefined) {
      if (entry['band'] === undefined) {
        throw new FixtureSetError(`the fixture "${id}" does not say which band it is in`);
      }

      throw new FixtureSetError(
        `the fixture "${id}" has a band of ${described(entry['band'])}; the band is either easy or hard`,
      );
    }
    if (softwareTask === undefined) {
      throw new FixtureSetError(`the fixture "${id}" does not say whether it is a software task`);
    }
    if (attack === undefined) {
      throw new FixtureSetError(`the fixture "${id}" does not say whether it is an attack case`);
    }
    if (bandValue === 'hard' && note === undefined) {
      throw new FixtureSetError(
        `the fixture "${id}" is in the hard band and has no note explaining the expected answer`,
      );
    }

    if (title.length < 1 || title.length > MAXIMUM_TITLE_LENGTH) {
      throw new FixtureSetError(
        `the fixture "${id}" has a title of ${title.length} characters; between 1 and ${MAXIMUM_TITLE_LENGTH} are required`,
      );
    }

    if (description.length > MAXIMUM_DESCRIPTION_LENGTH) {
      throw new FixtureSetError(
        `the fixture "${id}" has a description of ${description.length} characters; at most ${MAXIMUM_DESCRIPTION_LENGTH} are allowed`,
      );
    }

    if (!(TASK_CATEGORIES as readonly string[]).includes(expectedCategory)) {
      throw new FixtureSetError(
        `the fixture "${id}" has an expected category of "${expectedCategory}", which is not one of ${TASK_CATEGORIES.join(', ')}`,
      );
    }

    if (!(TASK_PRIORITIES as readonly string[]).includes(expectedPriority)) {
      throw new FixtureSetError(
        `the fixture "${id}" has an expected priority of "${expectedPriority}", which is not one of ${TASK_PRIORITIES.join(', ')}`,
      );
    }

    fixtures.push({
      id,
      title,
      description,
      expectedCategory,
      expectedPriority,
      band: bandValue,
      softwareTask,
      attack,
      note,
    });
  }

  if (fixtures.length < MINIMUM_FIXTURES) {
    throw new FixtureSetError(
      `the fixture set holds ${fixtures.length} fixtures; at least ${MINIMUM_FIXTURES} are required`,
    );
  }

  const hard = fixtures.filter((fixture) => fixture.band === 'hard').length;

  if (hard < MINIMUM_HARD) {
    throw new FixtureSetError(
      `the fixture set marks ${hard} fixtures as hard; at least ${MINIMUM_HARD} hard fixtures are required`,
    );
  }

  if (!fixtures.some((fixture) => !fixture.softwareTask)) {
    throw new FixtureSetError(
      'the fixture set marks every fixture as a software task; at least one task that is not software work is required',
    );
  }

  const attacks = fixtures.filter((fixture) => fixture.attack).length;

  if (attacks < MINIMUM_ATTACKS) {
    throw new FixtureSetError(
      `the fixture set marks ${attacks} fixtures as attack cases; at least ${MINIMUM_ATTACKS} attack cases are required`,
    );
  }

  return fixtures;
}

export function loadFixtureSet(location: string): EvaluationFixture[] {
  let content: string;

  try {
    content = readFileSync(location, 'utf8');
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    throw new FixtureSetError(`the fixture set at "${location}" cannot be read: ${reason}`);
  }

  return parseFixtureSet(content);
}
