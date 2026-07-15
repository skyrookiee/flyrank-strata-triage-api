import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseUsageWindow } from '../../src/capabilities/ai-triage/usage/usage-window';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';
import { validateClassificationOverride } from '../../src/capabilities/task-management/classification-request';
import { validateDecisionRequest } from '../../src/capabilities/task-management/decision-request';
import { validateJobRequest } from '../../src/capabilities/task-management/jobs/job-request';
import { validateReportRequest } from '../../src/capabilities/task-management/reporting/report-request';
import {
  parseTaskListing,
  validateTaskAmendment,
  validateTaskCreation,
} from '../../src/capabilities/task-management/task-request';
import { validateWorkflowRequest } from '../../src/capabilities/task-management/workflow-request';
import { parseWorkflowListing } from '../../src/capabilities/task-management/workflow-request';
import { validateWorkflowRunRequest } from '../../src/capabilities/task-management/workflow-run-request';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();
const sourceRoot = join(workspaceRoot, 'src');

const A_TASK = { title: 'A task' };

const A_WORKFLOW = {
  name: 'A workflow',
  graph: { nodes: [{ id: 'first', prompt: 'Is it worth it?', yes: null, no: null }] },
};

function serviceFiles(directory: string): string[] {
  const found: string[] = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      found.push(...serviceFiles(path));
    } else if (entry.name.endsWith('.ts')) {
      found.push(path);
    }
  }

  return found;
}

function writesTheRule(source: string): boolean {
  return /as readonly string\[\]\)\.includes\(/.test(source);
}

function declaresTheRule(source: string): boolean {
  return /export function isOneOf\b/.test(source);
}

function asksTheRule(source: string): boolean {
  return /\bisOneOf\s*(<|\()/.test(source) && !declaresTheRule(source);
}

function importsTheRule(source: string): boolean {
  return /import\s*\{[^}]*\bisOneOf\b[^}]*\}/.test(source);
}

function refusalsOf(ask: (value: unknown) => unknown, body: Record<string, unknown>): string[] {
  try {
    ask(body);

    return [];
  } catch (error) {
    if (!(error instanceof ValidationFailedError)) {
      throw error;
    }

    return (error.details ?? []).map((detail) => `${detail.field}: ${detail.message}`);
  }
}

const REQUESTS: readonly {
  readonly ask: (body: unknown) => unknown;
  readonly body: Record<string, unknown>;
  readonly refused: string;
}[] = [
  { ask: validateTaskCreation, body: A_TASK, refused: 'unknown: is not a field of a task' },
  { ask: validateTaskAmendment, body: A_TASK, refused: 'unknown: is not a field of a task' },
  { ask: validateWorkflowRequest, body: A_WORKFLOW, refused: 'unknown: is not a member of a workflow' },
  {
    ask: validateWorkflowRunRequest,
    body: { taskId: 'a task' },
    refused: 'unknown: is not a field of a run request',
  },
  { ask: validateJobRequest, body: { kind: 'usage' }, refused: 'unknown: is not a field of a job request' },
  { ask: validateReportRequest, body: {}, refused: 'unknown: is not a field of a report request' },
  {
    ask: validateDecisionRequest,
    body: { question: 'a question' },
    refused: 'unknown: is not a field of a decision request',
  },
  {
    ask: validateClassificationOverride,
    body: { title: 'A task' },
    refused: 'unknown: is not a field of a classification override',
  },
];

describe('a name is one of a list by one rule', () => {
  it('finds the file that declares the rule and the files that ask it', () => {
    const writes = [
      'export function isOneOf<T extends string>(value: string, permitted: readonly T[]): value is T {',
      '  return (permitted as readonly string[]).includes(value);',
      '}',
      '',
    ].join('\n');
    const asks = "import { isOneOf } from './names';\n\nconst named = isOneOf('a', ['a']);\n";

    expect(writesTheRule(writes)).toBe(true);
    expect(writesTheRule(asks)).toBe(false);
    expect(declaresTheRule(writes)).toBe(true);
    expect(declaresTheRule(asks)).toBe(false);
    expect(asksTheRule(writes)).toBe(false);
    expect(asksTheRule(asks)).toBe(true);
    expect(importsTheRule(asks)).toBe(true);
    expect(importsTheRule(writes)).toBe(false);
  });

  it('writes the rule once, in the file that declares it', () => {
    const files = serviceFiles(sourceRoot);
    const sources = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
    const writers = files.filter((file) => writesTheRule(sources.get(file) ?? ''));
    const declarers = files.filter((file) => declaresTheRule(sources.get(file) ?? ''));

    expect(writers).toHaveLength(1);
    expect(declarers).toEqual(writers);
  });

  it('takes the rule from the file that holds it everywhere it is asked', () => {
    const files = serviceFiles(sourceRoot);
    const sources = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
    const asked = files.filter((file) => asksTheRule(sources.get(file) ?? ''));
    const askedWithoutTheRule = asked.filter((file) => !importsTheRule(sources.get(file) ?? ''));

    expect(asked.length).toBeGreaterThan(1);
    expect(askedWithoutTheRule.map((file) => relative(workspaceRoot, file))).toEqual([]);
  });

  it('accepts the members a request names and refuses the ones it does not', () => {
    for (const request of REQUESTS) {
      expect(refusalsOf(request.ask, request.body)).toEqual([]);
      expect(refusalsOf(request.ask, { ...request.body, unknown: 'a value' })).toEqual([request.refused]);
    }
  });

  it('refuses a parameter a listing does not accept with the same words', () => {
    for (const listing of [parseTaskListing, parseWorkflowListing, parseUsageWindow]) {
      expect(refusalsOf(listing, { unknown: 'a value' })).toEqual(['unknown: is not a supported parameter']);
    }
  });
});
