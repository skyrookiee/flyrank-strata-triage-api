import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isAccountIdentifier } from '../../src/capabilities/auth/accounts/account-identifier';
import { isJobIdentifier } from '../../src/capabilities/task-management/jobs/job-identifier';
import { isReportIdentifier } from '../../src/capabilities/task-management/reporting/report-identifier';
import { isTaskIdentifier } from '../../src/capabilities/task-management/task-identifier';
import { isWorkflowIdentifier } from '../../src/capabilities/task-management/workflow-identifier';
import { isWorkflowRunIdentifier } from '../../src/capabilities/task-management/workflow-run-identifier';
import { isUuid } from '../../src/capabilities/service-runtime/identifiers';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();

const PATTERN_OF_HEX = /\[0-9a-f/i;

function sourceFiles(directory: string): string[] {
  const found: string[] = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);

    if (entry.isDirectory()) {
      found.push(...sourceFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      found.push(full);
    }
  }

  return found;
}

function relativeToRepository(file: string): string {
  return file.slice(workspaceRoot.length + 1).replace(/\\/g, '/');
}

const KINDS = [
  { name: 'an account', accepts: isAccountIdentifier },
  { name: 'a task', accepts: isTaskIdentifier },
  { name: 'a workflow', accepts: isWorkflowIdentifier },
  { name: 'a workflow run', accepts: isWorkflowRunIdentifier },
  { name: 'a job', accepts: isJobIdentifier },
  { name: 'a report', accepts: isReportIdentifier },
];

const VALUES = [
  { value: '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f', held: true },
  { value: '1F0C9D2E-3A4B-4C5D-8E9F-0A1B2C3D4E5F', held: true },
  { value: '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5', held: false },
  { value: '1f0c9d2e3a4b4c5d8e9f0a1b2c3d4e5f', held: false },
  { value: '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f0', held: false },
  { value: '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4ez', held: false },
  { value: '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f ', held: false },
  { value: 'not-an-identifier', held: false },
  { value: '', held: false },
];

describe('the identifier is one rule', () => {
  it('is written once', () => {
    const owners = sourceFiles(join(workspaceRoot, 'src'))
      .filter((file) => PATTERN_OF_HEX.test(readFileSync(file, 'utf8')))
      .map(relativeToRepository)
      .sort();

    expect(owners).toEqual(['src/capabilities/service-runtime/identifiers.ts']);
  });

  it('accepts what the database could hold and refuses the rest', () => {
    for (const { value, held } of VALUES) {
      expect({ value, held: isUuid(value) }).toEqual({ value, held });
    }
  });

  it('answers the same way for every kind of identifier', () => {
    for (const kind of KINDS) {
      for (const { value } of VALUES) {
        expect({ kind: kind.name, value, held: kind.accepts(value) }).toEqual({
          kind: kind.name,
          value,
          held: isUuid(value),
        });
      }
    }
  });
});
