export interface ServerNode {
  readonly id: string;
  readonly prompt: string;
  readonly yes: string | null;
  readonly no: string | null;
}

export interface ServerGraph {
  readonly nodes: readonly ServerNode[];
}

export interface Workflow {
  readonly id: string;
  readonly name: string;
  readonly graph: ServerGraph;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface WorkflowPage {
  readonly items: readonly Workflow[];
}

export interface Task {
  readonly id: string;
  readonly title: string;
}

export interface TaskPage {
  readonly items: readonly Task[];
}

export interface RunStep {
  readonly position: number;
  readonly nodeId: string;
  readonly answer: 'YES' | 'NO' | null;
  readonly outcome: 'completed' | 'failed';
  readonly failureReason: string | null;
  readonly elapsedMs: number;
}

export interface WorkflowRun {
  readonly id: string;
  readonly state: 'pending' | 'running' | 'completed' | 'failed';
  readonly steps: readonly RunStep[];
  readonly finishedAt: string | null;
}

export interface ApiFailure {
  readonly code?: string;
  readonly message?: string;
  readonly details?: readonly { readonly field: string; readonly message: string }[];
}
