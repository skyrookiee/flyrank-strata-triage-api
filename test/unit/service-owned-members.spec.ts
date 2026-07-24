import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';
import { SERVICE_OWNED_MEMBERS } from '../../src/capabilities/service-runtime/members';
import { validateTaskAmendment, validateTaskCreation } from '../../src/capabilities/task-management/task-request';
import { validateWorkflowRequest } from '../../src/capabilities/task-management/workflow-request';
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

function declaresTheList(source: string): boolean {
  return /(?:export\s+)?const\s+SERVICE_OWNED_MEMBERS\s*=/.test(source);
}

function namesTheList(source: string): boolean {
  return /SERVICE_OWNED_MEMBERS/.test(source);
}

function importsTheRefusal(source: string): boolean {
  return /import\s*\{[^}]*\brefusedServiceOwnedMember\b[^}]*\}/.test(source);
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

describe('the members the service owns are one list', () => {
  it('finds the file that declares the list and the file that takes the refusal', () => {
    const declares = "const SERVICE_OWNED_MEMBERS = ['id'] as const;\n";
    const takes = "import { refusedServiceOwnedMember } from '../service-runtime/members';\n";

    expect(declaresTheList(declares)).toBe(true);
    expect(declaresTheList(takes)).toBe(false);
    expect(namesTheList(declares)).toBe(true);
    expect(namesTheList(takes)).toBe(false);
    expect(importsTheRefusal(takes)).toBe(true);
    expect(importsTheRefusal(declares)).toBe(false);
  });

  it('declares the members the service owns once, in one place', () => {
    const files = serviceFiles(sourceRoot);
    const sources = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
    const declarations = files.filter((file) => declaresTheList(sources.get(file) ?? ''));
    const mentions = files.filter((file) => namesTheList(sources.get(file) ?? ''));

    expect(declarations).toHaveLength(1);
    expect(mentions.map((file) => relative(workspaceRoot, file))).toEqual(
      declarations.map((file) => relative(workspaceRoot, file)),
    );
  });

  it('takes the refusal from the module that holds the rule', () => {
    const sources = new Map(serviceFiles(sourceRoot).map((file) => [file, readFileSync(file, 'utf8')]));
    const requests = [
      join(sourceRoot, 'capabilities', 'task-management', 'task-request.ts'),
      join(sourceRoot, 'capabilities', 'task-management', 'workflow-request.ts'),
    ];

    for (const request of requests) {
      expect(importsTheRefusal(sources.get(request) ?? '')).toBe(true);
    }
  });

  it('refuses a member the service owns in every request the same way', () => {
    for (const member of SERVICE_OWNED_MEMBERS) {
      expect(refusalsOf(validateTaskCreation, { ...A_TASK, [member]: 'a value' })).toEqual([
        `${member}: cannot be set`,
      ]);
      expect(refusalsOf(validateTaskAmendment, { ...A_TASK, [member]: 'a value' })).toEqual([
        `${member}: cannot be updated`,
      ]);
      expect(refusalsOf(validateWorkflowRequest, { ...A_WORKFLOW, [member]: 'a value' })).toEqual([
        `${member}: cannot be set`,
      ]);
    }
  });

  it('names a member the caller may not set by the rule of its own domain', () => {
    expect(refusalsOf(validateTaskCreation, { ...A_TASK, unknown: 'a value' })).toEqual([
      'unknown: is not a field of a task',
    ]);
    expect(refusalsOf(validateTaskAmendment, { ...A_TASK, unknown: 'a value' })).toEqual([
      'unknown: is not a field of a task',
    ]);
    expect(refusalsOf(validateWorkflowRequest, { ...A_WORKFLOW, unknown: 'a value' })).toEqual([
      'unknown: is not a member of a workflow',
    ]);
  });
});
