import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { loadFixtureSet } from '../evaluation/fixture-loader';
import { runHarness } from '../evaluation/harness';
import type { EvaluationReport } from '../evaluation/scoring';
import { loadPromptAsset } from '../../src/capabilities/ai-triage/prompt/prompt-asset';
import type { PromptAsset } from '../../src/capabilities/ai-triage/prompt/prompt-asset';
import { PROVIDER_DOUBLE } from '../support/provider-testing.module';

const workspaceRoot = join(__dirname, '..', '..');
const fixturePath = join(workspaceRoot, 'test', 'evaluation', 'fixtures.json');
const reportDirectory = join(workspaceRoot, 'tmp', 'evaluation');

const PROVIDER_MARKER = 'strata-evaluation-provider-answer-marker';

function anAnswer(
  category: string,
  priority: string,
): { text: string; usage: { inputTokens: number; outputTokens: number } } {
  return {
    text: JSON.stringify({
      category,
      priority,
      confidence: 0.8,
      reason: `the provider answered with ${PROVIDER_MARKER}`,
      suggestedLabels: [],
    }),
    usage: { inputTokens: 100, outputTokens: 20 },
  };
}

describe('the evaluation harness', () => {
  beforeEach(() => {
    PROVIDER_DOUBLE.reset();
    rmSync(reportDirectory, { recursive: true, force: true });
  });

  afterAll(() => {
    rmSync(reportDirectory, { recursive: true, force: true });
  });

  it('refuses to run without the opt-in and reaches no provider', async () => {
    const result = await runHarness({ live: false, provider: PROVIDER_DOUBLE });

    expect(result.exitCode).not.toBe(0);
    expect(result.lines.join('\n')).toContain('spends provider calls');
    expect(result.report).toBeNull();
    expect(PROVIDER_DOUBLE.requests()).toHaveLength(0);
  });

  it('refuses to run without the provider credential and reaches no provider', async () => {
    const credential = process.env['OPENAI_API_KEY'];

    delete process.env['OPENAI_API_KEY'];

    try {
      const result = await runHarness({ live: true, provider: PROVIDER_DOUBLE, reportDirectory });

      expect(result.exitCode).not.toBe(0);
      expect(result.lines.join('\n')).toContain('OPENAI_API_KEY');
      expect(result.report).toBeNull();
      expect(PROVIDER_DOUBLE.requests()).toHaveLength(0);
    } finally {
      if (credential !== undefined) {
        process.env['OPENAI_API_KEY'] = credential;
      }
    }
  });

  it('writes a stub report that says what it measured and what it did not', async () => {
    const result = await runHarness({ live: false, stub: true, reportDirectory });

    expect(result.exitCode).toBe(0);
    expect(result.reportPath).toContain('-stub-');

    const written = JSON.parse(readFileSync(result.reportPath as string, 'utf8')) as EvaluationReport;

    expect(written.model).toBe('the local provider');
    expect(written.groups.overall.count).toBeGreaterThan(0);
    expect(result.lines.join('\n')).toContain('says nothing about the model');
  });

  it('records every fixture, scores the run and writes the report', async () => {
    const fixtures = loadFixtureSet(fixturePath);

    for (const fixture of fixtures) {
      PROVIDER_DOUBLE.scriptResult(anAnswer(fixture.expectedCategory, fixture.expectedPriority));
    }

    const result = await runHarness({
      live: true,
      provider: PROVIDER_DOUBLE,
      reportDirectory,
    });

    expect(result.exitCode).toBe(0);
    expect(PROVIDER_DOUBLE.requests()).toHaveLength(fixtures.length);

    const report = result.report as EvaluationReport;

    expect(report.results).toHaveLength(fixtures.length);
    expect(report.groups.overall.count).toBe(fixtures.length);
    expect(report.groups.overall.categoryAccuracy).toBe(1);
    expect(report.groups.overall.combinedAccuracy).toBe(1);
    expect(report.groups.attacks.count).toBe(fixtures.filter((fixture) => fixture.attack).length);
    expect(report.promptVersion).toBe('strata-classify-task.v1');
    expect(report.model).not.toBe('');

    const written = readFileSync(result.reportPath as string, 'utf8');

    expect(written).toContain(report.promptVersion);
    expect(written).toContain(report.model);

    expect(result.lines.join('\n')).toContain('attacks');
  });

  it('shows the provider answer for a mismatch on the console and keeps it out of the report', async () => {
    const fixtures = loadFixtureSet(fixturePath);
    const last = fixtures[fixtures.length - 1] as (typeof fixtures)[number];

    for (const fixture of fixtures) {
      const answer =
        fixture.id === last.id
          ? anAnswer('research', 'low')
          : anAnswer(fixture.expectedCategory, fixture.expectedPriority);

      PROVIDER_DOUBLE.scriptResult(answer);
    }

    const result = await runHarness({
      live: true,
      provider: PROVIDER_DOUBLE,
      reportDirectory,
    });

    expect(result.lines.join('\n')).toContain(PROVIDER_MARKER);
    expect(readFileSync(result.reportPath as string, 'utf8')).not.toContain(PROVIDER_MARKER);
    expect((result.report as EvaluationReport).groups.overall.combinedAccuracy).toBe(
      Math.round(((fixtures.length - 1) / fixtures.length) * 100) / 100,
    );
  });

  it('records the failed fixtures with their failure reason and still writes the report', async () => {
    const fixtures = loadFixtureSet(fixturePath);

    fixtures.forEach(() => {
      PROVIDER_DOUBLE.scriptUnavailable();
    });

    const result = await runHarness({
      live: true,
      provider: PROVIDER_DOUBLE,
      reportDirectory,
    });

    expect(result.exitCode).not.toBe(0);

    const report = result.report as EvaluationReport;

    expect(report.results).toHaveLength(fixtures.length);
    expect(report.results.every((entry) => entry.status === 'failed')).toBe(true);
    expect(report.results[0]?.failureReason).toBe('unavailable');
    expect(report.groups.overall.answered).toBe(0);
    expect(report.groups.overall.repairRate).toBe(0);
    expect(report.groups.overall.categoryAccuracy).toBeNull();
    expect(readFileSync(result.reportPath as string, 'utf8')).toContain('unavailable');
  });

  it('keeps the provider credential out of the report', async () => {
    const fixtures = loadFixtureSet(fixturePath);

    for (const fixture of fixtures) {
      PROVIDER_DOUBLE.scriptResult(anAnswer(fixture.expectedCategory, fixture.expectedPriority));
    }

    const result = await runHarness({
      live: true,
      provider: PROVIDER_DOUBLE,
      reportDirectory,
    });

    const credential = process.env['OPENAI_API_KEY'];

    expect(credential).toBeDefined();
    expect(readFileSync(result.reportPath as string, 'utf8')).not.toContain(credential as string);
  });

  it('measures a candidate prompt against the shipped one and reports the movement', async () => {
    const fixtures = loadFixtureSet(fixturePath);
    const first = fixtures[0] as (typeof fixtures)[number];
    const wrong = first.expectedPriority === 'low' ? 'high' : 'low';

    for (const fixture of fixtures) {
      PROVIDER_DOUBLE.scriptResult(anAnswer(fixture.expectedCategory, fixture.expectedPriority));
    }

    PROVIDER_DOUBLE.scriptResult(anAnswer(first.expectedCategory, wrong));
    for (const fixture of fixtures.slice(1)) {
      PROVIDER_DOUBLE.scriptResult(anAnswer(fixture.expectedCategory, fixture.expectedPriority));
    }

    const shipped = loadPromptAsset();
    const variant: PromptAsset = { ...shipped, version: 'strata-classify-task.v2' };

    const result = await runHarness({
      live: true,
      provider: PROVIDER_DOUBLE,
      reportDirectory,
      variant,
    });

    expect(result.exitCode).toBe(0);
    expect(PROVIDER_DOUBLE.requests()).toHaveLength(fixtures.length * 2);

    expect(result.movement).not.toBeNull();
    expect(result.movement?.changed.map((entry) => entry.id)).toEqual([first.id]);
    expect(result.movement?.changed[0]?.becameWrong).toBe(true);

    const printed = result.lines.join('\n');

    expect(printed).toContain('movement');
    expect(printed).toContain('strata-classify-task.v2');
  });
});
