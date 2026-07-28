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
import { readWorkflowGraph } from '../../src/capabilities/task-management/domain/workflow-graph';
import { parseWorkflowListing, validateWorkflowRequest } from '../../src/capabilities/task-management/workflow-request';
import { validateWorkflowRunRequest } from '../../src/capabilities/task-management/workflow-run-request';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();
const sourceRoot = join(workspaceRoot, 'src');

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

function declaresTheRule(source: string): boolean {
  return /function isPlainObject\s*\(/.test(source);
}

function asksTheRule(source: string): boolean {
  return /isPlainObject\s*\(/.test(source) && !declaresTheRule(source);
}

function importsTheRule(source: string): boolean {
  return /import\s*\{[^}]*\bisPlainObject\b[^}]*\}/.test(source);
}

const ENTRY_POINTS: readonly ((value: unknown) => unknown)[] = [
  validateTaskCreation,
  validateTaskAmendment,
  parseTaskListing,
  validateWorkflowRequest,
  parseWorkflowListing,
  validateWorkflowRunRequest,
  validateJobRequest,
  validateReportRequest,
  validateClassificationOverride,
  validateDecisionRequest,
  parseUsageWindow,
  readWorkflowGraph,
];

const REQUIRED_ENTRY_POINTS = ENTRY_POINTS.filter(
  (ask) => ask !== validateClassificationOverride && ask !== validateReportRequest,
);

function messageOf(ask: (value: unknown) => unknown, value: unknown): string | null {
  try {
    ask(value);

    return null;
  } catch (error) {
    if (!(error instanceof ValidationFailedError)) {
      throw error;
    }

    return error.details?.[0]?.message ?? null;
  }
}

describe('the plain object is one rule', () => {
  it('finds the files that declare the rule and the files that ask it', () => {
    const declares = 'export function isPlainObject(value: unknown): boolean {\n  return true;\n}\n';
    const asks = "import { isPlainObject } from './plain-object';\n\nconst named = isPlainObject({});\n";

    expect(declaresTheRule(declares)).toBe(true);
    expect(asksTheRule(declares)).toBe(false);
    expect(asksTheRule(asks)).toBe(true);
    expect(importsTheRule(asks)).toBe(true);
  });

  it('writes the rule once and takes it from there everywhere it is asked', () => {
    const files = serviceFiles(sourceRoot);
    const sources = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
    const declarations = files.filter((file) => declaresTheRule(sources.get(file) ?? ''));
    const asked = files.filter((file) => asksTheRule(sources.get(file) ?? ''));
    const askedWithoutTheRule = asked.filter((file) => !importsTheRule(sources.get(file) ?? ''));

    expect(declarations.map((file) => relative(workspaceRoot, file))).toHaveLength(1);
    expect(askedWithoutTheRule.map((file) => relative(workspaceRoot, file))).toEqual([]);
  });

  it('refuses a body that is not an object with the same words everywhere', () => {
    for (const ask of ENTRY_POINTS) {
      for (const value of ['text', [], 7]) {
        expect(messageOf(ask, value)).toBe('must be an object');
      }
    }
  });

  it('refuses an absent body with the same words where the body is required', () => {
    for (const ask of REQUIRED_ENTRY_POINTS) {
      for (const value of [null, undefined]) {
        expect(messageOf(ask, value)).toBe('must be an object');
      }
    }
  });

  it('treats an absent body as nothing asked for where the body is optional', () => {
    expect(validateClassificationOverride(undefined)).toEqual({});
    expect(validateClassificationOverride(null)).toEqual({});
    expect(validateReportRequest(undefined)).toEqual({
      force: false,
      kind: 'usage',
      period: { from: null, to: null, days: null },
      later: false,
    });
    expect(validateReportRequest(null)).toEqual({
      force: false,
      kind: 'usage',
      period: { from: null, to: null, days: null },
      later: false,
    });
  });

  it('accepts a body that is an object and refuses it for what it holds', () => {
    expect(messageOf(validateTaskCreation, {})).toBe('must not be blank');
  });
});
