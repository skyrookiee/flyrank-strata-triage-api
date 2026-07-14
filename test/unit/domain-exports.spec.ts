import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();
const sourceRoot = join(workspaceRoot, 'src');
const capabilitiesRoot = join(sourceRoot, 'capabilities');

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

function domainDirectories(): string[] {
  return readdirSync(capabilitiesRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(capabilitiesRoot, entry.name, 'domain'))
    .filter((directory) => existsSync(directory));
}

function importedNames(file: string, source: string): Set<string> {
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const names = new Set<string>();

  for (const statement of parsed.statements) {
    if (!ts.isImportDeclaration(statement)) {
      continue;
    }

    const bindings = statement.importClause?.namedBindings;

    if (bindings !== undefined && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) {
        names.add(element.propertyName?.text ?? element.name.text);
      }
    }
  }

  return names;
}

function exportedFunctions(file: string, source: string): string[] {
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const names: string[] = [];

  for (const statement of parsed.statements) {
    if (!ts.isFunctionDeclaration(statement) || statement.name === undefined) {
      continue;
    }

    const exported = statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) === true;

    if (exported) {
      names.push(statement.name.text);
    }
  }

  return names;
}

describe('the domain exports only what the service uses', () => {
  it('finds the exported functions and the names a file imports', () => {
    const source = [
      "import { checkTitle } from './task-rules';",
      '',
      'export function used() {',
      '  return checkTitle;',
      '}',
      '',
      'export function unused() {',
      '  return 1;',
      '}',
      '',
    ].join('\n');

    expect(exportedFunctions('example.ts', source)).toEqual(['used', 'unused']);
    expect([...importedNames('example.ts', source)]).toEqual(['checkTitle']);
  });

  it('names the exported functions of the domain that no file of the service imports', () => {
    const files = serviceFiles(sourceRoot);
    const imports = new Map(files.map((file) => [file, importedNames(file, readFileSync(file, 'utf8'))]));
    const leftovers: string[] = [];

    for (const directory of domainDirectories()) {
      for (const file of serviceFiles(directory)) {
        for (const name of exportedFunctions(file, readFileSync(file, 'utf8'))) {
          const used = files.some((other) => other !== file && imports.get(other)?.has(name) === true);

          if (!used) {
            leftovers.push(`${relative(workspaceRoot, file)}: ${name}`);
          }
        }
      }
    }

    expect(leftovers).toEqual([]);
  });
});
