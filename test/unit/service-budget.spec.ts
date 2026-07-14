import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();

const STARTERS = new Set(['startService', 'runServiceUntilExit']);

const SUITES = ['e2e', 'integration'];

interface Case {
  file: string;
  line: number;
  kind: string;
  title: string;
  budget: string | null;
  startsTheService: boolean;
}

function declaresACase(expression: ts.Expression): boolean {
  let target = expression;

  if (ts.isCallExpression(target)) {
    target = target.expression;
  }

  if (ts.isIdentifier(target)) {
    return ['it', 'test', 'beforeAll', 'beforeEach'].includes(target.text);
  }

  return (
    ts.isPropertyAccessExpression(target) &&
    target.name.text === 'each' &&
    ts.isIdentifier(target.expression) &&
    target.expression.text === 'it'
  );
}

function budgetOf(node: ts.CallExpression): string | null {
  const last = node.arguments[node.arguments.length - 1];

  if (last === undefined || ts.isArrowFunction(last) || ts.isFunctionExpression(last)) {
    return null;
  }

  return last.getText();
}

function startsTheService(node: ts.Node): boolean {
  let found = false;

  const visit = (child: ts.Node): void => {
    if (found) {
      return;
    }

    if (ts.isCallExpression(child) && ts.isIdentifier(child.expression) && STARTERS.has(child.expression.text)) {
      found = true;
      return;
    }

    ts.forEachChild(child, visit);
  };

  visit(node);

  return found;
}

function casesInFile(file: string, source: string): Case[] {
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const cases: Case[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && declaresACase(node.expression)) {
      const body = node.arguments.find((argument) => ts.isArrowFunction(argument) || ts.isFunctionExpression(argument));

      if (body !== undefined) {
        const first = node.arguments[0];

        cases.push({
          file,
          line: parsed.getLineAndCharacterOfPosition(node.getStart()).line + 1,
          kind: ts.isIdentifier(node.expression) ? node.expression.text : 'it.each',
          title: first !== undefined && ts.isStringLiteralLike(first) ? first.text : '',
          budget: budgetOf(node),
          startsTheService: startsTheService(body),
        });
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(parsed);

  return cases;
}

function casesInTheSuites(): Case[] {
  const cases: Case[] = [];

  for (const suite of SUITES) {
    const directory = join(workspaceRoot, 'test', suite);

    for (const name of readdirSync(directory)
      .filter((entry) => entry.endsWith('.spec.ts'))
      .sort()) {
      cases.push(...casesInFile(name, readFileSync(join(directory, name), 'utf8')));
    }
  }

  return cases;
}

function nameOf(entry: Case): string {
  return entry.title.length > 0 ? `${entry.kind} "${entry.title}"` : entry.kind;
}

describe('the suites that start the service', () => {
  it('finds the cases that start the service and the budget each one declares', () => {
    const cases = casesInFile(
      'example.spec.ts',
      [
        "describe('a suite', () => {",
        "  it('starts the service', async () => {",
        '    await runServiceUntilExit({});',
        '  });',
        '',
        "  it('starts the service with a budget', async () => {",
        '    await startService(1);',
        '  }, 60_000);',
        '});',
      ].join('\n'),
    );

    expect(cases).toHaveLength(2);
    expect(cases[0]?.startsTheService).toBe(true);
    expect(cases[0]?.budget).toBeNull();
    expect(cases[1]?.startsTheService).toBe(true);
    expect(cases[1]?.budget).toBe('60_000');
  });

  it('gives every case that starts the service a budget of its own', () => {
    const starters = casesInTheSuites().filter((entry) => entry.startsTheService);
    const without = starters
      .filter((entry) => entry.budget === null)
      .sort((left, right) => `${left.file}:${left.line}`.localeCompare(`${right.file}:${right.line}`))
      .map((entry) => `${entry.file}:${entry.line} ${nameOf(entry)}`);

    expect(starters.length).toBeGreaterThan(0);
    expect(without).toEqual([]);
  });
});
