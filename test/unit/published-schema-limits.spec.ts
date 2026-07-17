import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { emailAddress } from '../../src/capabilities/auth/accounts/email-address';
import { registrationRequest } from '../../src/capabilities/auth/accounts/registration-request';
import { loginRequest } from '../../src/capabilities/auth/login/login-request';
import { loginRequestSchema, registrationRequestSchema } from '../../src/capabilities/auth/openapi/auth-schemas';
import { validateDecisionRequest } from '../../src/capabilities/task-management/decision-request';
import { readWorkflowGraph } from '../../src/capabilities/task-management/domain/workflow-graph';
import {
  classificationOverrideSchema,
  decisionRequestSchema,
  taskAmendmentSchema,
  taskCreationSchema,
  workflowGraphSchema,
  workflowNodeSchema,
  workflowRequestSchema,
} from '../../src/capabilities/task-management/openapi/task-schemas';
import { validateTaskAmendment } from '../../src/capabilities/task-management/task-request';
import { aDescription, aName, aTitle, differences } from '../support/published-limits';
import type { PublishedLimit } from '../support/published-limits';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();

const aQuestion = (size: number): boolean => {
  try {
    validateDecisionRequest({ question: 'x'.repeat(Math.max(size, 0)) });
    return true;
  } catch {
    return false;
  }
};

const anAddress = (size: number): boolean =>
  emailAddress.safeParse(`${'x'.repeat(Math.max(size - 6, 0))}@e.com`).success;

const aNewPassword = (size: number): boolean =>
  registrationRequest.safeParse({
    email: 'someone@example.com',
    password: 'x'.repeat(Math.max(size, 0)),
  }).success;

const anAttemptedPassword = (size: number): boolean =>
  loginRequest.safeParse({
    email: 'someone@example.com',
    password: 'x'.repeat(Math.max(size, 0)),
  }).success;

function aGraph(nodes: readonly { readonly id: string; readonly prompt: string }[]): boolean {
  try {
    readWorkflowGraph({ nodes: nodes.map((node) => ({ ...node, yes: null, no: null })) });
    return true;
  } catch {
    return false;
  }
}

const aNodeIdentifier = (size: number): boolean =>
  aGraph([{ id: 'x'.repeat(Math.max(size, 0)), prompt: 'Is it done?' }]);

const aNodePrompt = (size: number): boolean => aGraph([{ id: 'only', prompt: 'x'.repeat(Math.max(size, 0)) }]);

const aNodeCount = (size: number): boolean =>
  aGraph(Array.from({ length: Math.max(size, 0) }, (_, index) => ({ id: `node-${index}`, prompt: 'Is it done?' })));

const anAmendment = (size: number): boolean => {
  try {
    validateTaskAmendment(size === 0 ? {} : { title: 'A title' });
    return true;
  } catch {
    return false;
  }
};

const LIMITS: readonly PublishedLimit[] = [
  { schema: registrationRequestSchema, member: 'email', kind: 'maxLength', accepts: anAddress },
  { schema: registrationRequestSchema, member: 'password', kind: 'minLength', accepts: aNewPassword },
  { schema: loginRequestSchema, member: 'email', kind: 'maxLength', accepts: anAddress },
  { schema: loginRequestSchema, member: 'password', kind: 'minLength', accepts: anAttemptedPassword },
  { schema: taskCreationSchema, member: 'title', kind: 'maxLength', accepts: aTitle },
  { schema: taskCreationSchema, member: 'title', kind: 'minLength', accepts: aTitle },
  { schema: taskCreationSchema, member: 'description', kind: 'maxLength', accepts: aDescription },
  { schema: taskAmendmentSchema, member: '', kind: 'minProperties', accepts: anAmendment },
  { schema: taskAmendmentSchema, member: 'title', kind: 'maxLength', accepts: aTitle },
  { schema: taskAmendmentSchema, member: 'title', kind: 'minLength', accepts: aTitle },
  { schema: taskAmendmentSchema, member: 'description', kind: 'maxLength', accepts: aDescription },
  { schema: classificationOverrideSchema, member: 'title', kind: 'maxLength', accepts: aTitle },
  { schema: classificationOverrideSchema, member: 'title', kind: 'minLength', accepts: aTitle },
  { schema: classificationOverrideSchema, member: 'description', kind: 'maxLength', accepts: aDescription },
  { schema: decisionRequestSchema, member: 'question', kind: 'maxLength', accepts: aQuestion },
  { schema: decisionRequestSchema, member: 'question', kind: 'minLength', accepts: aQuestion },
  { schema: workflowNodeSchema, member: 'id', kind: 'maxLength', accepts: aNodeIdentifier },
  { schema: workflowNodeSchema, member: 'id', kind: 'minLength', accepts: aNodeIdentifier },
  { schema: workflowNodeSchema, member: 'prompt', kind: 'maxLength', accepts: aNodePrompt },
  { schema: workflowNodeSchema, member: 'prompt', kind: 'minLength', accepts: aNodePrompt },
  { schema: workflowGraphSchema, member: 'nodes', kind: 'maxItems', accepts: aNodeCount },
  { schema: workflowGraphSchema, member: 'nodes', kind: 'minItems', accepts: aNodeCount },
  { schema: workflowRequestSchema, member: 'name', kind: 'maxLength', accepts: aName },
  { schema: workflowRequestSchema, member: 'name', kind: 'minLength', accepts: aName },
];

function filesUnder(directory: string, out: string[] = []): string[] {
  for (const name of readdirSync(join(workspaceRoot, directory))) {
    const path = join(directory, name);

    if (statSync(join(workspaceRoot, path)).isDirectory()) {
      filesUnder(path, out);
      continue;
    }

    if (path.endsWith('.ts')) {
      out.push(path);
    }
  }

  return out;
}

const PUBLISHERS = filesUnder('src').filter((path) => path.split(/[\\/]/).includes('openapi'));

const BOUNDS = /\b(minLength|maxLength|minItems|maxItems|minProperties|maxProperties):\s*([0-9]+)/g;

const PRESENCE = 1;

describe('the published schema states the limits the domain enforces', () => {
  it('states no limit as a literal', () => {
    const literals: string[] = [];

    for (const path of PUBLISHERS) {
      const body = readFileSync(join(workspaceRoot, path), 'utf8');

      for (const match of body.matchAll(BOUNDS)) {
        const value = Number(match[2]);

        if (value !== PRESENCE) {
          literals.push(`${path}: ${match[1]}: ${value}`);
        }
      }
    }

    expect(literals).toEqual([]);
  });

  it('states the limit the domain enforces', () => {
    expect(differences(LIMITS)).toEqual([]);
  });
});
