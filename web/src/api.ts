import type { ApiFailure, ServerGraph, TaskPage, Workflow, WorkflowPage, WorkflowRun } from './types';

const TOKEN_KEY = 'strata-flow-token';

export function token(): string {
  return sessionStorage.getItem(TOKEN_KEY) ?? '';
}

export function saveToken(value: string): void {
  if (value.trim() === '') {
    sessionStorage.removeItem(TOKEN_KEY);
  } else {
    sessionStorage.setItem(TOKEN_KEY, value.trim());
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: {
      ...(token() === '' ? {} : { authorization: `Bearer ${token()}` }),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  const parsed: unknown = text === '' ? null : JSON.parse(text);

  if (!response.ok) {
    const failure = parsed as ApiFailure;
    const details = (failure.details ?? []).map((detail) => `${detail.field}: ${detail.message}`).join('; ');

    throw new Error(
      `${failure.code ?? response.status} — ${failure.message ?? 'the request failed'}${details === '' ? '' : ` (${details})`}`,
    );
  }

  return parsed as T;
}

export const api = {
  tasks: () => call<TaskPage>('GET', '/api/v1/tasks?page=1&pageSize=100'),
  workflows: () => call<WorkflowPage>('GET', '/api/v1/workflows?page=1&pageSize=100'),
  createWorkflow: (name: string, graph: ServerGraph) => call<Workflow>('POST', '/api/v1/workflows', { name, graph }),
  replaceWorkflow: (id: string, name: string, graph: ServerGraph) =>
    call<Workflow>('PUT', `/api/v1/workflows/${encodeURIComponent(id)}`, { name, graph }),
  startRun: (workflowId: string, taskId: string) =>
    call<WorkflowRun>('POST', `/api/v1/workflows/${encodeURIComponent(workflowId)}/runs`, { taskId }),
  run: (workflowId: string, runId: string) =>
    call<WorkflowRun>('GET', `/api/v1/workflows/${encodeURIComponent(workflowId)}/runs/${encodeURIComponent(runId)}`),
};
