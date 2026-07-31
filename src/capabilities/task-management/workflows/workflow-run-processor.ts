import { Injectable } from '@nestjs/common';
import { DecisionOperation } from '../../ai-triage/decision/decision-operation';
import { DecisionStore } from '../../ai-triage/decision/decision-store';
import { RateLimiter } from '../../ai-triage/limits/rate-limiter';
import { ServiceError } from '../../service-runtime/errors/service-error';
import { MAXIMUM_RUN_STEPS, stepFailureOfClass, stepFailureOfCode, walkWorkflow } from '../domain/workflow-run';
import type { NodeDecision, RunStep, WorkflowRun } from '../domain/workflow-run';
import type { WorkflowNode } from '../domain/workflow-graph';
import { TaskRepository } from '../persistence/task.repository';
import { WorkflowRepository } from '../persistence/workflow.repository';
import { WorkflowRunRepository } from '../persistence/workflow-run.repository';

   
                                     
  
                                                                    
                                                                              
                                                                           
                                                                           
                                                                          
  
                                                                              
                                                                      
   
@Injectable()
export class WorkflowRunProcessor {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly workflows: WorkflowRepository,
    private readonly runs: WorkflowRunRepository,
    private readonly decisions: DecisionOperation,
    private readonly decisionStore: DecisionStore,
    private readonly limiter: RateLimiter,
  ) {}

  async execute(runId: string): Promise<WorkflowRun> {
    const run = await this.runs.findByIdOnly(runId);

    if (run === null) {
      throw new Error(`the workflow run ${runId} that the job was asked to execute is gone`);
    }

    if (run.state === 'completed' || run.state === 'failed') {
      return run;
    }

    if (!(await this.runs.claim(runId))) {
      return this.runs.findByIdOnly(runId).then((current) => current ?? run);
    }

    const workflow = await this.workflows.findById(run.ownerId, run.workflowId);

    if (workflow === null) {
      throw new Error(`the workflow ${run.workflowId} of the run is gone`);
    }

    const task = await this.tasks.findById(run.ownerId, run.taskId);

    if (task === null) {
      throw new Error(`the task ${run.taskId} of the run is gone`);
    }

    const recorded = new Map<number, RunStep>(run.steps.map((step) => [step.position, step]));

    if (recorded.size === 0) {
      let position = 0;
      const steps = await walkWorkflow(workflow.graph, async (node) => {
        position += 1;

        return this.decide(run.ownerId, run.id, run.taskId, node, task, position);
      });

      return this.runs.finish(runId, steps.some((step) => step.outcome === 'failed') ? 'failed' : 'completed');
    }

    const entry = workflow.graph.nodes[0];

    if (entry === undefined) {
      return this.runs.finish(runId, 'completed');
    }

    const nodes = new Map(workflow.graph.nodes.map((node) => [node.id, node]));
    let current = entry;
    let position = 1;

    for (;;) {
      if (position > MAXIMUM_RUN_STEPS) {
        await this.runs.recordStep(runId, {
          position,
          nodeId: current.id,
          answer: null,
          outcome: 'failed',
          failureReason: 'step_limit_reached',
          elapsedMs: 0,
          attempts: 0,
        });

        return this.runs.finish(runId, 'failed');
      }

      const existing = recorded.get(position);
      const decision =
        existing === undefined
          ? await this.decide(run.ownerId, run.id, run.taskId, current, task, position)
          : {
              answer: existing.answer,
              failureReason: existing.failureReason,
              elapsedMs: existing.elapsedMs,
              attempts: existing.attempts,
            };

      if (existing !== undefined && existing.nodeId !== current.id) {
        throw new Error(
          `the run ${run.id} recorded the node "${existing.nodeId}" at position ${position}, and the workflow now has "${current.id}" there`,
        );
      }

      if (decision.failureReason !== null) {
        return this.runs.finish(runId, 'failed');
      }

      if (decision.answer === null) {
        throw new Error('the decision carries neither an answer nor a reason it failed');
      }

      const next = decision.answer === 'YES' ? current.yes : current.no;

      if (next === null) {
        return this.runs.finish(runId, 'completed');
      }

      const found = nodes.get(next);

      if (found === undefined) {
        throw new Error(`the workflow names a node "${next}" that the graph does not hold`);
      }

      current = found;
      position += 1;
    }
  }

     
                                  
    
                                                                      
                                                             
     
  async giveUp(runId: string): Promise<void> {
    const run = await this.runs.findByIdOnly(runId);

    if (run === null || run.state === 'completed' || run.state === 'failed') {
      return;
    }

    await this.runs.finish(runId, 'failed');
  }

  private async decide(
    ownerId: string,
    runId: string,
    taskId: string,
    node: WorkflowNode,
    task: { title: string; description: string },
    position: number,
  ): Promise<NodeDecision> {
    const limit = this.limiter.consume(ownerId, Date.now());

    if (!limit.allowed) {
      return this.recordStep(runId, {
        position,
        nodeId: node.id,
        answer: null,
        outcome: 'failed',
        failureReason: 'rate_limited',
        elapsedMs: 0,
        attempts: 0,
      });
    }

    try {
      const outcome = await this.decisions.decide({
        question: node.prompt,
        title: task.title,
        description: task.description,
      });

      const failureReason = outcome.status === 'failed' ? stepFailureOfClass(outcome.failureClass) : null;

      await this.decisionStore.record({
        ownerId,
        taskId,
        workflowRunId: runId,
        nodeId: node.id,
        outcome,
        ...(failureReason === null ? {} : { failureReason }),
      });

      return this.recordStep(runId, {
        position,
        nodeId: node.id,
        answer: outcome.status === 'success' ? outcome.decision : null,
        outcome: failureReason === null ? 'completed' : 'failed',
        failureReason,
        elapsedMs: outcome.durationMs,
        attempts: 1,
      });
    } catch (error) {
      const reason = error instanceof ServiceError ? stepFailureOfCode(error.code) : null;

      if (reason === null) {
        throw error;
      }

      return this.recordStep(runId, {
        position,
        nodeId: node.id,
        answer: null,
        outcome: 'failed',
        failureReason: reason,
        elapsedMs: 0,
        attempts: 0,
      });
    }
  }

  private async recordStep(runId: string, step: RunStep): Promise<NodeDecision> {
    await this.runs.recordStep(runId, step);

    return {
      answer: step.answer,
      failureReason: step.failureReason,
      elapsedMs: step.elapsedMs,
      attempts: step.attempts,
    };
  }
}
