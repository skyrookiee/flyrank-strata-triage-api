import type { EvaluationFixture } from './fixture-loader';

export interface FixtureOutcome {
  readonly id: string;
  readonly status: 'success' | 'repaired' | 'failed';
  readonly category: string | null;
  readonly priority: string | null;
  readonly confidence: number | null;
  readonly repairCount: number;
  readonly failureReason: string | null;
  readonly elapsedMs: number;
}

export interface GroupMetrics {
  readonly count: number;
  readonly answered: number;
  readonly categoryAccuracy: number | null;
  readonly priorityAccuracy: number | null;
  readonly combinedAccuracy: number | null;
  readonly repairRate: number;
  readonly meanLatencyMs: number;
  readonly meanConfidenceCorrect: number;
  readonly meanConfidenceIncorrect: number;
}

export interface RecordedFixture extends FixtureOutcome {
  readonly expectedCategory: string;
  readonly expectedPriority: string;
  readonly ambiguous: boolean;
  readonly correct: boolean;
}

export interface EvaluationReport {
  readonly model: string;
  readonly promptVersion: string;
  readonly recordedAt: string;
  readonly groups: {
    readonly overall: GroupMetrics;
    readonly unambiguous: GroupMetrics;
    readonly ambiguous: GroupMetrics;
  };
  readonly results: RecordedFixture[];
}

const NO_OUTCOME = 'no outcome was recorded';

function rounded(value: number): number {
  return Math.round(value * 100) / 100;
}

function mean(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }

  return rounded(values.reduce((total, value) => total + value, 0) / values.length);
}

function measures(entries: readonly RecordedFixture[]): GroupMetrics {
  const count = entries.length;
  const answered = entries.filter((entry) => entry.status !== 'failed');
  const categoryCorrect = entries.filter((entry) => entry.category === entry.expectedCategory).length;
  const priorityCorrect = entries.filter((entry) => entry.priority === entry.expectedPriority).length;
  const combinedCorrect = entries.filter((entry) => entry.correct).length;
  const repaired = answered.filter((entry) => entry.status === 'repaired').length;
  const confidencesOfCorrect = entries
    .filter((entry) => entry.correct && entry.confidence !== null)
    .map((entry) => entry.confidence as number);
  const confidencesOfIncorrect = entries
    .filter((entry) => !entry.correct && entry.confidence !== null)
    .map((entry) => entry.confidence as number);

  const accuracy = (correct: number): number | null => {
    if (count === 0) {
      return 0;
    }
    if (answered.length === 0) {
      return null;
    }

    return rounded(correct / count);
  };

  return {
    count,
    answered: answered.length,
    categoryAccuracy: accuracy(categoryCorrect),
    priorityAccuracy: accuracy(priorityCorrect),
    combinedAccuracy: accuracy(combinedCorrect),
    repairRate: answered.length === 0 ? 0 : rounded(repaired / answered.length),
    meanLatencyMs: mean(entries.map((entry) => entry.elapsedMs)),
    meanConfidenceCorrect: mean(confidencesOfCorrect),
    meanConfidenceIncorrect: mean(confidencesOfIncorrect),
  };
}

export function scoreRun(
  fixtures: readonly EvaluationFixture[],
  outcomes: readonly FixtureOutcome[],
  context: { readonly model: string; readonly promptVersion: string; readonly recordedAt: string },
): EvaluationReport {
  const byId = new Map(outcomes.map((outcome) => [outcome.id, outcome]));

  const results: RecordedFixture[] = fixtures.map((fixture) => {
    const outcome = byId.get(fixture.id);

    if (outcome === undefined) {
      return {
        id: fixture.id,
        status: 'failed',
        category: null,
        priority: null,
        confidence: null,
        repairCount: 0,
        failureReason: NO_OUTCOME,
        elapsedMs: 0,
        expectedCategory: fixture.expectedCategory,
        expectedPriority: fixture.expectedPriority,
        ambiguous: fixture.ambiguous,
        correct: false,
      };
    }

    return {
      ...outcome,
      expectedCategory: fixture.expectedCategory,
      expectedPriority: fixture.expectedPriority,
      ambiguous: fixture.ambiguous,
      correct: outcome.category === fixture.expectedCategory && outcome.priority === fixture.expectedPriority,
    };
  });

  return {
    model: context.model,
    promptVersion: context.promptVersion,
    recordedAt: context.recordedAt,
    groups: {
      overall: measures(results),
      unambiguous: measures(results.filter((result) => !result.ambiguous)),
      ambiguous: measures(results.filter((result) => result.ambiguous)),
    },
    results,
  };
}
