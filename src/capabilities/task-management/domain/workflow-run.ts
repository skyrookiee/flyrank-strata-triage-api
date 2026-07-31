import type { Decision } from '../../ai-triage/decision/decision-validator';
import type { FailureClass } from '../../ai-triage/classification/classification-outcome';
import type { ErrorCode } from '../../service-runtime/errors/error-catalogue';
import type { WorkflowGraph, WorkflowNode } from './workflow-graph';
import { MAXIMUM_NODES } from './workflow-graph';

export type RunState = 'pending' | 'running' | 'completed' | 'failed';

export type StepOutcome = 'completed' | 'failed';

const CATALOGUE_FAILURES = [
  'ai_provider_timeout',
  'ai_provider_unavailable',
  'ai_invalid_output',
  'ai_disabled',
  'rate_limited',
] as const satisfies readonly ErrorCode[];

const STEP_LIMIT_FAILURE = 'step_limit_reached';

export const STEP_FAILURES = [...CATALOGUE_FAILURES, STEP_LIMIT_FAILURE] as const;

export type StepFailure = (typeof STEP_FAILURES)[number];

type CatalogueFailure = (typeof CATALOGUE_FAILURES)[number];

   
                                       
  
                                                                           
                                                                             
                                                                            
                                                                              
                                                                             
                 
   
export const CODE_OF_FAILURE_CLASS = {
  credential_rejected: 'ai_provider_unavailable',
  throttled: 'ai_provider_unavailable',
  unavailable: 'ai_provider_unavailable',
  timeout: 'ai_provider_timeout',
  invalid_output: 'ai_invalid_output',
} as const satisfies Record<FailureClass, CatalogueFailure>;

export function stepFailureOfClass(failureClass: FailureClass): StepFailure {
  return CODE_OF_FAILURE_CLASS[failureClass];
}

export function stepFailureOfCode(code: ErrorCode): StepFailure | null {
  return CATALOGUE_FAILURES.find((failure) => failure === code) ?? null;
}

export interface RunStep {
  readonly position: number;
  readonly nodeId: string;
  readonly answer: Decision | null;
  readonly outcome: StepOutcome;
  readonly failureReason: StepFailure | null;
  readonly elapsedMs: number;
  readonly attempts: number;
}

export interface WorkflowRun {
  readonly id: string;
  readonly ownerId: string;
  readonly workflowId: string;
  readonly taskId: string;
  readonly state: RunState;
  readonly startedAt: Date;
  readonly finishedAt: Date | null;
  readonly steps: readonly RunStep[];
}

export interface NodeDecision {
  readonly answer: Decision | null;
  readonly failureReason: StepFailure | null;
  readonly elapsedMs: number;
  readonly attempts: number;
}

export type DecideNode = (node: WorkflowNode) => NodeDecision | Promise<NodeDecision>;

   
                                   
  
                                                                         
                                                                             
                                                                            
                                                                  
   
export const MAXIMUM_RUN_STEPS = MAXIMUM_NODES;

   
                                                
  
                                                                              
                                                                             
                                                                              
                                                                      
                         
  
                                                                              
                                                                          
                                                                          
                                               
   
export async function walkWorkflow(graph: WorkflowGraph, decide: DecideNode): Promise<readonly RunStep[]> {
  const steps: RunStep[] = [];
  const entry = graph.nodes[0];

  if (entry === undefined) {
    return steps;
  }

  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  let current: WorkflowNode = entry;
  let position = 1;

  for (;;) {
    if (position > MAXIMUM_RUN_STEPS) {
      steps.push({
        position,
        nodeId: current.id,
        answer: null,
        outcome: 'failed',
        failureReason: 'step_limit_reached',
        elapsedMs: 0,
        attempts: 0,
      });

      return steps;
    }

    const decision = await decide(current);

    steps.push({
      position,
      nodeId: current.id,
      answer: decision.answer,
      outcome: decision.failureReason === null ? 'completed' : 'failed',
      failureReason: decision.failureReason,
      elapsedMs: decision.elapsedMs,
      attempts: decision.attempts,
    });

    if (decision.failureReason !== null) {
      return steps;
    }

    if (decision.answer === null) {
      throw new Error('the decision carries neither an answer nor a reason it failed');
    }

    const next = decision.answer === 'YES' ? current.yes : current.no;

    if (next === null) {
      return steps;
    }

    const found = nodes.get(next);

    if (found === undefined) {
      throw new Error(`the workflow names a node "${next}" that the graph does not hold`);
    }

    current = found;
    position += 1;
  }
}
