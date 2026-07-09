import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { DataSource } from 'typeorm';
import { ClassificationOperation } from '../../ai-triage/classification/classification-operation';
import { RateLimiter } from '../../ai-triage/limits/rate-limiter';
import { RateLimitedError, TaskNotFoundError } from '../../service-runtime/errors/service-error';
import { classificationFailure } from '../classification-failure';
import { retryAfterSeconds } from '../../service-runtime/limits/retry-after';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../domain/task-values';
import { ClassificationApplication } from '../persistence/classification-application';
import type { ClassificationRecord } from '../persistence/classification-application';
import { TaskRepository } from '../persistence/task.repository';
import { isTaskIdentifier } from '../task-identifier';
import { ClassifyTaskCommand } from './classify-task.command';

   
                                      
  
                                                                               
                                                                             
                                                                               
  
                                                                              
                                           
  
                                                                          
                                                                          
                                                                        
                    
  
                                                                              
                                                                             
                       
   
@CommandHandler(ClassifyTaskCommand)
export class ClassifyTaskHandler implements ICommandHandler<ClassifyTaskCommand, ClassificationRecord> {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly classification: ClassificationOperation,
    private readonly application: ClassificationApplication,
    private readonly dataSource: DataSource,
    private readonly limiter: RateLimiter,
  ) {}

  async execute(command: ClassifyTaskCommand): Promise<ClassificationRecord> {
    if (!isTaskIdentifier(command.taskId)) {
      throw new TaskNotFoundError();
    }

    const task = await this.tasks.findById(command.ownerId, command.taskId);

    if (task === null) {
      throw new TaskNotFoundError();
    }

    const decision = this.limiter.consume(command.ownerId, Date.now());

    if (!decision.allowed) {
      throw new RateLimitedError(retryAfterSeconds(decision.retryAfterMs));
    }

    const outcome = await this.classification.classify({
      title: command.textOverride.title ?? task.title,
      description: command.textOverride.description ?? task.description,
      permitted: { categories: TASK_CATEGORIES, priorities: TASK_PRIORITIES },
    });

    const record = await this.dataSource.transaction((manager) =>
      this.application.apply(command.ownerId, task, outcome, new Date(), manager),
    );

    if (outcome.status === 'failed') {
      throw classificationFailure(outcome.failureClass, outcome.retryAfterMs);
    }

    return record;
  }
}
