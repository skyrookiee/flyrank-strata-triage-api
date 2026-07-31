import { Inject } from '@nestjs/common';
import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { CONFIGURATION } from '../../service-runtime/configuration/configuration.module';
import type { ServiceConfiguration } from '../../service-runtime/configuration/configuration';
import {
  TaskNotFoundError,
  ValidationFailedError,
  WorkflowNotFoundError,
} from '../../service-runtime/errors/service-error';
import { cycleIn } from '../domain/workflow-cycle';
import type { WorkflowRun } from '../domain/workflow-run';
import { JobRepository } from '../jobs/job.repository';
import { TaskRepository } from '../persistence/task.repository';
import { WorkflowRepository } from '../persistence/workflow.repository';
import { WorkflowRunRepository } from '../persistence/workflow-run.repository';
import { isTaskIdentifier } from '../task-identifier';
import { isWorkflowIdentifier } from '../workflow-identifier';
import { WorkflowRunProcessor } from '../workflows/workflow-run-processor';
import { StartWorkflowRunCommand } from './start-workflow-run.command';

   
                                                           
  
                                                                          
                                                                         
                                                       
  
                                                                           
                                                                             
                                             
  
                                                                            
                                                                            
                                                                          
                                                                         
   
@CommandHandler(StartWorkflowRunCommand)
export class StartWorkflowRunHandler implements ICommandHandler<StartWorkflowRunCommand, WorkflowRun> {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly workflows: WorkflowRepository,
    private readonly runs: WorkflowRunRepository,
    private readonly processor: WorkflowRunProcessor,
    private readonly jobs: JobRepository,
    @Inject(CONFIGURATION) private readonly configuration: ServiceConfiguration,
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
      throw new ValidationFailedError([{ field: 'graph', message: `holds a cycle: ${cycle.join(' ')}` }]);
    }

    const started = await this.runs.start(command.ownerId, workflow.id, task.id);
    const syncMaxNodes = this.configuration.workflowRuns?.syncMaxNodes ?? 0;

    if (syncMaxNodes > 0 && workflow.graph.nodes.length <= syncMaxNodes) {
      return this.processor.execute(started.id);
    }

    await this.jobs.enqueue(
      command.ownerId,
      'workflow_run',
      { workflowRunId: started.id, workflowId: workflow.id, taskId: task.id },
      this.configuration.jobs.maxAttempts,
    );

    return started;
  }
}
