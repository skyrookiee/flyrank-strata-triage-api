import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';
import type { TaskField } from '../../src/capabilities/task-management/domain/task-rules';
import { TASK_FIELDS } from '../../src/capabilities/task-management/domain/task-rules';
import { buildUpdateStatement } from '../../src/capabilities/task-management/persistence/task-statements';
import { validateTaskAmendment } from '../../src/capabilities/task-management/task-request';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();
const sourceRoot = join(workspaceRoot, 'src');

const TASK_ID = '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f';
const OWNER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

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

function rulesNamedIn(file: string, source: string): string[] {
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const names: string[] = [];

  for (const statement of parsed.statements) {
    if (!ts.isImportDeclaration(statement)) {
      continue;
    }

    const from = statement.moduleSpecifier.getText();
    const bindings = statement.importClause?.namedBindings;

    if (!from.includes('domain/task-rules') || bindings === undefined || !ts.isNamedImports(bindings)) {
      continue;
    }

    for (const element of bindings.elements) {
      const name = element.propertyName?.text ?? element.name.text;

      if (name.startsWith('check')) {
        names.push(name);
      }
    }
  }

  return names;
}

function isInsideADomain(file: string): boolean {
  return file.split(/[\\/]/).includes('domain');
}

describe('a task field is checked by one rule', () => {
  it('finds the rules a file takes from the domain', () => {
    const source = [
      "import { checkTitle, unknownFieldProblem } from './domain/task-rules';",
      "import { TASK_FIELDS } from './domain/task-rules';",
      '',
      'export const nothing = 1;',
      '',
    ].join('\n');

    expect(rulesNamedIn('example.ts', source)).toEqual(['checkTitle']);
  });

  it('names the rules that a file outside the domain takes by name', () => {
    const files = serviceFiles(sourceRoot);
    const offenders: string[] = [];

    for (const file of files) {
      if (isInsideADomain(file)) {
        continue;
      }

      for (const rule of rulesNamedIn(file, readFileSync(file, 'utf8'))) {
        offenders.push(`${relative(workspaceRoot, file)}: ${rule}`);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('gives the request and the statement the same answer for every field', () => {
    const values: Record<TaskField, readonly (string | null | undefined)[]> = {
      title: ['', '   ', 'a'.repeat(201), 'A title', '  A title  '],
      description: [undefined, null, 'a'.repeat(4001), 'A body'],
      status: ['', 'archived', 'open', 'in_progress', 'done'],
      priority: [undefined, null, 'urgent', 'low', 'medium', 'high'],
      category: [undefined, null, 'incident', 'bug', 'chore', 'docs', 'ui-polish', 'feature-request'],
      dueAt: [undefined, null, 'not-a-moment', '2026-10-21T12:00:00.000Z'],
    };

    for (const field of TASK_FIELDS) {
      for (const value of values[field]) {
        const request = answerOf(() => validateTaskAmendment({ [field]: value }));
        const statement = answerOf(() => buildUpdateStatement(TASK_ID, OWNER, [{ field, value }]));

        expect({ field, value, ...statement }).toEqual({ field, value, ...request });
      }
    }
  });
});

function answerOf(ask: () => unknown): { refused: boolean; details: string[] } {
  try {
    ask();

    return { refused: false, details: [] };
  } catch (error) {
    if (!(error instanceof ValidationFailedError)) {
      throw error;
    }

    return {
      refused: true,
      details: (error.details ?? []).map((detail) => `${detail.field}: ${detail.message}`),
    };
  }
}
