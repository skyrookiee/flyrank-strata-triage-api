import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const workspaceRoot = join(__dirname, '..', '..');
const checker = join(workspaceRoot, 'tools', 'check-import-graph.mjs');

type CheckerResult = { status: number | null; output: string };

function runChecker(root: string): CheckerResult {
  const result = spawnSync(process.execPath, [checker, root], { cwd: workspaceRoot, encoding: 'utf8' });
  return { status: result.status, output: `${result.stdout ?? ''}${result.stderr ?? ''}` };
}

function writeTree(root: string, files: Record<string, string>): void {
  for (const [relativePath, content] of Object.entries(files)) {
    const full = join(root, relativePath);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content, 'utf8');
  }
}

function temporaryTree(): string {
  return mkdtempSync(join(tmpdir(), 'strata-import-graph-'));
}

describe('import graph check', () => {
  it('accepts the capability graph as the source tree has it', () => {
    const result = runChecker(join(workspaceRoot, 'src'));

    expect(result.output).not.toContain('import-not-permitted');
    expect(result.status).toBe(0);
  });

  it('rejects an import the capability allow-list does not permit, naming both capabilities', () => {
    const root = temporaryTree();
    writeTree(root, {
      'capabilities/auth/bad.ts': "import { helper } from '../ai-triage/helper';\nexport const value = helper;\n",
      'capabilities/ai-triage/helper.ts': 'export const helper = 1;\n',
    });

    const result = runChecker(root);

    expect(result.status).not.toBe(0);
    expect(result.output).toContain('import-not-permitted');
    expect(result.output).toContain('capability "auth"');
    expect(result.output).toContain('capability "ai-triage"');
  });

  it('rejects a cycle between two capabilities rather than passing it as an unknown edge', () => {
    const root = temporaryTree();
    writeTree(root, {
      'capabilities/auth/a.ts': "import { b } from '../ai-triage/b';\nexport const a = b;\n",
      'capabilities/ai-triage/b.ts': "import { a } from '../auth/a';\nexport const b = a;\n",
    });

    const result = runChecker(root);

    expect(result.status).not.toBe(0);
    expect(result.output).toContain('cycle');
    expect(result.output).toContain('auth');
    expect(result.output).toContain('ai-triage');
  });

  it('rejects an import of one capability persistence from another capability', () => {
    const root = temporaryTree();
    writeTree(root, {
      'capabilities/task-management/bad.ts':
        "import { repo } from '../auth/user.repository';\nexport const value = repo;\n",
      'capabilities/auth/user.repository.ts': 'export const repo = 1;\n',
    });

    const result = runChecker(root);

    expect(result.status).not.toBe(0);
    expect(result.output).toContain('cross-capability-persistence');
    expect(result.output).toContain('capability "task-management"');
    expect(result.output).toContain('capability "auth"');
  });

  it('rejects a command handler that issues a read', () => {
    const root = temporaryTree();
    writeTree(root, {
      'capabilities/task-management/commands/create-task.ts':
        "import { QueryBus } from '../queries/query-bus';\nexport const value = QueryBus;\n",
      'capabilities/task-management/queries/query-bus.ts': 'export class QueryBus {}\n',
    });

    const result = runChecker(root);

    expect(result.status).not.toBe(0);
    expect(result.output).toContain('command-reads');
  });

  it('rejects a query handler that issues a write', () => {
    const root = temporaryTree();
    writeTree(root, {
      'capabilities/task-management/queries/list-tasks.ts':
        "import { CommandBus } from '../commands/command-bus';\nexport const value = CommandBus;\n",
      'capabilities/task-management/commands/command-bus.ts': 'export class CommandBus {}\n',
    });

    const result = runChecker(root);

    expect(result.status).not.toBe(0);
    expect(result.output).toContain('query-writes');
  });
});

describe('compiled artefact', () => {
  it('emits a runnable artefact that the pinned runtime can load', () => {
    const artefact = join(workspaceRoot, 'dist', 'main.js');
    const built = execFileSync('node', ['--check', artefact], { cwd: workspaceRoot, encoding: 'utf8' });

    expect(built).toBe('');
  });
});
