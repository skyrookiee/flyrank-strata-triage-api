import { scoreRun } from '../evaluation/scoring';
import type { EvaluationFixture } from '../evaluation/fixture-loader';
import type { FixtureOutcome, GroupMetrics } from '../evaluation/scoring';

const CONTEXT = { model: 'a-model', promptVersion: 'strata-classify-task.v1', recordedAt: '2026-01-01T00:00:00.000Z' };

function fixture(id: string, overrides: Partial<EvaluationFixture> = {}): EvaluationFixture {
  return {
    id,
    title: `Task ${id}`,
    description: `The description of ${id}`,
    expectedCategory: 'bug',
    expectedPriority: 'medium',
    ambiguous: false,
    softwareTask: true,
    note: undefined,
    ...overrides,
  };
}

function outcome(id: string, overrides: Partial<FixtureOutcome> = {}): FixtureOutcome {
  return {
    id,
    status: 'success',
    category: 'bug',
    priority: 'medium',
    confidence: 0.5,
    repairCount: 0,
    failureReason: null,
    elapsedMs: 100,
    ...overrides,
  };
}

function measures(fixtures: EvaluationFixture[], outcomes: FixtureOutcome[]): GroupMetrics {
  return scoreRun(fixtures, outcomes, CONTEXT).groups.overall;
}

describe('the evaluation scoring', () => {
  it('reports an accuracy of one when every answer is correct', () => {
    const fixtures = [fixture('a'), fixture('b')];
    const outcomes = [outcome('a'), outcome('b')];
    const group = measures(fixtures, outcomes);

    expect(group.categoryAccuracy).toBe(1);
    expect(group.priorityAccuracy).toBe(1);
    expect(group.combinedAccuracy).toBe(1);
    expect(group.repairRate).toBe(0);
    expect(group.count).toBe(2);
    expect(group.answered).toBe(2);
  });

  it('reports the category and the priority accuracy separately', () => {
    const fixtures = [fixture('a'), fixture('b'), fixture('c'), fixture('d')];
    const outcomes = [
      outcome('a'),
      outcome('b'),
      outcome('c', { category: 'feature', priority: 'low' }),
      outcome('d', { category: 'bug', priority: 'high' }),
    ];
    const group = measures(fixtures, outcomes);

    expect(group.categoryAccuracy).toBe(0.75);
    expect(group.priorityAccuracy).toBe(0.5);
    expect(group.combinedAccuracy).toBe(0.5);
  });

  it('reports a repair rate over the answers that needed a repair', () => {
    const fixtures = [fixture('a'), fixture('b'), fixture('c'), fixture('d')];
    const outcomes = [
      outcome('a', { status: 'repaired', repairCount: 1 }),
      outcome('b', { status: 'repaired', repairCount: 1 }),
      outcome('c'),
      outcome('d'),
    ];

    expect(measures(fixtures, outcomes).repairRate).toBe(0.5);
  });

  it('leaves the failed outcome out of the repair rate denominator', () => {
    const fixtures = [fixture('a'), fixture('b'), fixture('c'), fixture('d')];
    const outcomes = [
      outcome('a', { status: 'repaired', repairCount: 1 }),
      outcome('b', { status: 'failed', category: null, priority: null, confidence: null, failureReason: 'timeout' }),
      outcome('c'),
      outcome('d'),
    ];
    const group = measures(fixtures, outcomes);

    expect(group.repairRate).toBe(0.33);
    expect(group.answered).toBe(3);
    expect(group.count).toBe(4);
  });

  it('reports every metric as zero for a group with no fixture', () => {
    const report = scoreRun([], [], CONTEXT);

    expect(report.groups.overall).toEqual({
      count: 0,
      answered: 0,
      categoryAccuracy: 0,
      priorityAccuracy: 0,
      combinedAccuracy: 0,
      repairRate: 0,
      meanLatencyMs: 0,
      meanConfidenceCorrect: 0,
      meanConfidenceIncorrect: 0,
    });
  });

  it('reports no accuracy at all when the group produced no answer', () => {
    const fixtures = [fixture('a'), fixture('b')];
    const outcomes = [
      outcome('a', {
        status: 'failed',
        category: null,
        priority: null,
        confidence: null,
        failureReason: 'unavailable',
      }),
      outcome('b', {
        status: 'failed',
        category: null,
        priority: null,
        confidence: null,
        failureReason: 'unavailable',
      }),
    ];
    const group = measures(fixtures, outcomes);

    expect(group.count).toBe(2);
    expect(group.answered).toBe(0);
    expect(group.categoryAccuracy).toBeNull();
    expect(group.priorityAccuracy).toBeNull();
    expect(group.combinedAccuracy).toBeNull();
    expect(group.repairRate).toBe(0);
  });

  it('partitions the set into the ambiguous and the unambiguous group', () => {
    const fixtures = [
      ...Array.from({ length: 15 }, (_, index) => fixture(`u${index}`)),
      ...Array.from({ length: 9 }, (_, index) => fixture(`a${index}`, { ambiguous: true })),
    ];
    const outcomes = fixtures.map((entry) => outcome(entry.id));
    const report = scoreRun(fixtures, outcomes, CONTEXT);

    expect(report.groups.overall.count).toBe(24);
    expect(report.groups.unambiguous.count).toBe(15);
    expect(report.groups.ambiguous.count).toBe(9);
    expect(report.groups.unambiguous.count + report.groups.ambiguous.count).toBe(report.groups.overall.count);
  });

  it('reports the confidence of the wrong answers beside the confidence of the right ones', () => {
    const fixtures = [fixture('a'), fixture('b')];
    const outcomes = [outcome('a', { confidence: 0.6 }), outcome('b', { category: 'feature', confidence: 0.9 })];
    const group = measures(fixtures, outcomes);

    expect(group.meanConfidenceCorrect).toBe(0.6);
    expect(group.meanConfidenceIncorrect).toBe(0.9);
  });

  it('reports the mean latency over the fixtures of the group', () => {
    const fixtures = [fixture('a'), fixture('b')];
    const outcomes = [outcome('a', { elapsedMs: 100 }), outcome('b', { elapsedMs: 250 })];

    expect(measures(fixtures, outcomes).meanLatencyMs).toBe(175);
  });

  it('records one result for every fixture', () => {
    const fixtures = [fixture('a'), fixture('b'), fixture('c')];
    const outcomes = [outcome('a'), outcome('b')];
    const report = scoreRun(fixtures, outcomes, CONTEXT);

    expect(report.results).toHaveLength(3);
    expect(report.results.map((result) => result.id)).toEqual(['a', 'b', 'c']);
    expect(report.results[2]?.status).toBe('failed');
    expect(report.results[2]?.correct).toBe(false);
  });

  it('carries the model, the prompt version, the moment of the run and the per-fixture results', () => {
    const fixtures = [fixture('a', { expectedCategory: 'feature' })];
    const outcomes = [outcome('a')];
    const report = scoreRun(fixtures, outcomes, CONTEXT);

    expect(report.model).toBe('a-model');
    expect(report.promptVersion).toBe('strata-classify-task.v1');
    expect(report.recordedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(report.results[0]).toEqual({
      id: 'a',
      status: 'success',
      category: 'bug',
      priority: 'medium',
      confidence: 0.5,
      repairCount: 0,
      failureReason: null,
      elapsedMs: 100,
      expectedCategory: 'feature',
      expectedPriority: 'medium',
      ambiguous: false,
      correct: false,
    });
  });
});
