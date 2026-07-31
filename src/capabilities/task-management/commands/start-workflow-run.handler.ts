import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { DecisionOperation } from '../../ai-triage/decision/decision-operation';
import { DecisionStore } from '../../ai-triage/decision/decision-store';
import { RateLimiter } from '../../ai-triage/limits/rate-limiter';
import { ServiceError } from '../../service-runtime/errors/service-error';
import {
  TaskNotFoundError,
  ValidationFailedError,
  WorkflowNotFoundError,
} from '../../service-runtime/errors/service-error';
import { cycleIn } from '../domain/workflow-cycle';
import { stepFailureOfClass, stepFailureOfCode, walkWorkflow } from '../domain/workflow-run';
import type { NodeDecision, WorkflowRun } from '../domain/workflow-run';
import type { WorkflowNode } from '../domain/workflow-graph';
import { TaskRepository } from '../persistence/task.repository';
import { WorkflowRepository } from '../persistence/workflow.repository';
import { WorkflowRunRepository } from '../persistence/workflow-run.repository';
import { isTaskIdentifier } from '../task-identifier';
import { isWorkflowIdentifier } from '../workflow-identifier';
import { StartWorkflowRunCommand } from './start-workflow-run.command';

   
                                                           
  
                                                                          
                                                                             
                    
  
                                                                           
                                                                           
                                          
  
                                                                              
                                            
  
                                                                           
                                                                           
                                     
   
@CommandHandler(StartWorkflowRunCommand)
export class StartWorkflowRunHandler implements ICommandHandler<StartWorkflowRunCommand, WorkflowRun> {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly workflows: WorkflowRepository,
    private readonly runs: WorkflowRunRepository,
    private readonly decisions: DecisionOperation,
    private readonly decisionStore: DecisionStore,
    private readonly limiter: RateLimiter,
  ) {}

  async execute(command: StartWorkflowRunCommand): Promise<WorkflowRun> {
    if (!isWorkflowIdentifier(command.workflowId)) {
      throw new WorkflowNotFoundError();
    }

    if (!isTaskIdentifier(command.taskId)) {
      throw new TaskNotFoundError();
    }

    const workflow = await this.workflows.findById(command.ownerId, command.workflowId);

    if (workflow === null) {
      throw new WorkflowNotFoundError();
    }

    const task = await this.tasks.findById(command.ownerId, command.taskId);

    if (task === null) {
      throw new TaskNotFoundError();
    }

    const cycle = cycleIn(workflow.graph);

    if (cycle !== null) {
      throw new ValidationFailedError([{ field: 'graph', message: `holds a cycle: ${cycle.join(' → ')}` }]);
    }

    const started = await this.runs.start(command.ownerId, workflow.id, task.id);

    const steps = await walkWorkflow(workflow.graph, (node) =>
      this.decide(command.ownerId, started.id, task.id, node, task),
    );

    for (const step of steps) {
      await this.runs.recordStep(started.id, step);
    }

    const failed = steps.some((step) => step.outcome === 'failed');

    return this.runs.finish(started.id, failed ? 'failed' : 'completed');
  }

  private async decide(
    ownerId: string,
    runId: string,
    taskId: string,
    node: WorkflowNode,
    task: { title: string; description: string },
  ): Promise<NodeDecision> {
    const limit = this.limiter.consume(ownerId, Date.now());

    if (!limit.allowed) {
      return { answer: null, failureReason: 'rate_limited', elapsedMs: 0, attempts: 0 };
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

      return {
        answer: outcome.status === 'success' ? outcome.decision : null,
        failureReason,
        elapsedMs: outcome.durationMs,
        attempts: 1,
      };
    } catch (error) {
      const reason = error instanceof ServiceError ? stepFailureOfCode(error.code) : null;

      if (reason === null) {
        throw error;
      }

      return { answer: null, failureReason: reason, elapsedMs: 0, attempts: 0 };
    }
  }
}
