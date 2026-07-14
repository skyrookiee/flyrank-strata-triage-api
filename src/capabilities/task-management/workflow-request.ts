import type { ErrorDetail } from '../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../service-runtime/errors/service-error';
import { isPlainObject } from '../service-runtime/plain-object';
import { DEFAULT_PAGE, DEFAULT_PAGE_SIZE, MAXIMUM_PAGE_SIZE, aNumber } from '../service-runtime/parameters';
import { checkWorkflowName, unknownWorkflowMemberProblem } from './domain/workflow-rules';
import type { WorkflowGraph } from './domain/workflow-graph';
import { readWorkflowGraph } from './domain/workflow-graph';

export interface WorkflowRequest {
  readonly name: string;
  readonly graph: WorkflowGraph;
}

const SETTABLE_MEMBERS = ['name', 'graph'] as const;

const SERVICE_OWNED_MEMBERS = ['id', 'createdAt', 'updatedAt'] as const;

function refusedMember(member: string, message: string): ErrorDetail {
  if ((SERVICE_OWNED_MEMBERS as readonly string[]).includes(member)) {
    return { field: member, message };
  }

  return unknownWorkflowMemberProblem(member);
}

export function validateWorkflowRequest(body: unknown): WorkflowRequest {
  if (!isPlainObject(body)) {
    throw new ValidationFailedError([{ field: 'body', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const member of Object.keys(body)) {
    if (!(SETTABLE_MEMBERS as readonly string[]).includes(member)) {
      problems.push(refusedMember(member, 'cannot be set'));
    }
  }

  const name = checkWorkflowName(body['name'] as string | undefined);

  if (name.problem !== null) {
    problems.push(name.problem);
  }

  let graph: WorkflowGraph | null = null;

  try {
    graph = readWorkflowGraph(body['graph']);
  } catch (error) {
    if (error instanceof ValidationFailedError) {
      problems.push(...(error.details ?? []));
    } else {
      throw error;
    }
  }

  if (problems.length > 0 || graph === null) {
    throw new ValidationFailedError(problems);
  }

  return { name: name.value, graph };
}

export const WORKFLOW_LISTING_PARAMETERS = ['page', 'pageSize'] as const;

function isListingParameter(name: string): boolean {
  return (WORKFLOW_LISTING_PARAMETERS as readonly string[]).includes(name);
}

export interface WorkflowListing {
  readonly page: number;
  readonly pageSize: number;
}

export function parseWorkflowListing(query: unknown): WorkflowListing {
  if (!isPlainObject(query)) {
    throw new ValidationFailedError([{ field: 'query', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const name of Object.keys(query)) {
    if (!isListingParameter(name)) {
      problems.push({ field: name, message: 'is not a supported parameter' });
    }
  }

  const page = aNumber(query, 'page', 1, null, problems) ?? DEFAULT_PAGE;
  const pageSize = aNumber(query, 'pageSize', 1, MAXIMUM_PAGE_SIZE, problems) ?? DEFAULT_PAGE_SIZE;

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return { page, pageSize };
}
