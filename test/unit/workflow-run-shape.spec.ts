import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { WorkflowRun } from '../../src/capabilities/task-management/domain/workflow-run';
import { runStepSchema } from '../../src/capabilities/task-management/openapi/task-schemas';
import { toWorkflowRunResponse } from '../../src/capabilities/task-management/workflow-run-response';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();
const managementRoot = join(workspaceRoot, 'src', 'capabilities', 'task-management');

const THE_STEP = 'readonly failureReason: StepFailure | null;';

function aRun(): WorkflowRun {
  return {
    id: '9d1f2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a5b',
    ownerId: 'owner-id',
    workflowId: 'workflow-id',
    taskId: 'task-id',
    state: 'completed',
    startedAt: new Date('2026-10-26T10:00:00.000Z'),
    finishedAt: new Date('2026-10-26T10:00:01.000Z'),
    steps: [
      {
        position: 1,
        nodeId: 'first',
        answer: 'YES',
        outcome: 'completed',
        failureReason: null,
        elapsedMs: 12,
        attempts: 1,
      },
      {
        position: 2,
        nodeId: 'second',
        answer: null,
        outcome: 'failed',
        failureReason: 'ai_provider_timeout',
        elapsedMs: 40,
        attempts: 1,
      },
    ],
  };
}

function capabilityFiles(directory: string): string[] {
  const found: string[] = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      found.push(...capabilityFiles(path));
    } else if (entry.name.endsWith('.ts')) {
      found.push(path);
    }
  }

  return found;
}

describe('the step a caller sees is one shape', () => {
  it('declares the step once, in the file that holds the run', () => {
    const files = capabilityFiles(managementRoot);
    const sources = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
    const holders = files.filter((file) => (sources.get(file) ?? '').includes(THE_STEP));

    expect(holders.map((file) => relative(workspaceRoot, file))).toEqual([
      relative(workspaceRoot, join(managementRoot, 'domain', 'workflow-run.ts')),
    ]);
  });

  it('carries the step the run holds', () => {
    const run = aRun();
    const carried = toWorkflowRunResponse(run).steps;
    const differences: string[] = [];

    for (const [index, step] of run.steps.entries()) {
      const answer = carried[index] as Record<string, unknown> | undefined;

      if (answer === undefined) {
        differences.push(`the answer carries no step ${index + 1}, and the run holds one`);
        continue;
      }

      for (const member of Object.keys(step)) {
        if (answer[member] !== step[member as keyof typeof step]) {
          differences.push(`the answer carries no ${member} on step ${index + 1}, and the run holds one`);
        }
      }

      for (const member of Object.keys(answer)) {
        if (!(member in step)) {
          differences.push(`the answer carries ${member} on step ${index + 1}, and the run holds no such member`);
        }
      }
    }

    expect(differences).toEqual([]);
  });

  it('names the members the schema names', () => {
    const carried = Object.keys(toWorkflowRunResponse(aRun()).steps[0] ?? {}).sort();
    const named = Object.keys(runStepSchema.properties ?? {}).sort();

    expect(carried).toEqual(named);
    expect([...(runStepSchema.required ?? [])].sort()).toEqual(named);
  });
});
