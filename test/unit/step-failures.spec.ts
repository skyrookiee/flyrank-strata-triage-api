import { FAILURE_CLASSES } from '../../src/capabilities/ai-triage/classification/classification-outcome';
import { ERROR_CODES } from '../../src/capabilities/service-runtime/errors/error-catalogue';
import { classificationFailure } from '../../src/capabilities/task-management/classification-failure';
import {
  STEP_FAILURES,
  stepFailureOfClass,
  stepFailureOfCode,
  walkWorkflow,
} from '../../src/capabilities/task-management/domain/workflow-run';
import type { StepFailure } from '../../src/capabilities/task-management/domain/workflow-run';
import type { WorkflowGraph } from '../../src/capabilities/task-management/domain/workflow-graph';

const CATALOGUE_REASONS = STEP_FAILURES.filter(
  (reason): reason is Exclude<StepFailure, 'step_limit_reached'> => reason !== 'step_limit_reached',
);

const A_GRAPH: WorkflowGraph = {
  nodes: [{ id: 'first', prompt: 'Is this a defect?', yes: null, no: null }],
};

describe('the reasons a step may fail', () => {
  it('accepts every reason the list holds that the catalogue holds', () => {
    const refused = CATALOGUE_REASONS.filter((reason) => stepFailureOfCode(reason) === null);

    expect(refused).toEqual([]);
  });

  it('accepts exactly the reasons the list holds', () => {
    const accepted = ERROR_CODES.filter((code) => stepFailureOfCode(code) !== null);

    expect([...accepted].sort()).toEqual([...CATALOGUE_REASONS].sort());
  });

  it('refuses a code that is not a reason a step may end with', () => {
    expect(stepFailureOfCode('task_not_found')).toBeNull();
    expect(stepFailureOfCode('validation_failed')).toBeNull();
  });

  it('gives every failure class a reason the list holds', () => {
    for (const failureClass of FAILURE_CLASSES) {
      expect(CATALOGUE_REASONS).toContain(stepFailureOfClass(failureClass));
    }
  });

  it('gives every failure class the code the classification error carries', () => {
    for (const failureClass of FAILURE_CLASSES) {
      const error = classificationFailure(failureClass);

      expect(stepFailureOfClass(failureClass)).toBe(error.code);
      expect(CATALOGUE_REASONS).toContain(error.code);
    }
  });

  it('refuses a decision that carries neither an answer nor a reason', async () => {
    await expect(
      walkWorkflow(A_GRAPH, () => ({ answer: null, failureReason: null, elapsedMs: 0, attempts: 0 })),
    ).rejects.toThrow('the decision carries neither an answer nor a reason it failed');
  });
});
