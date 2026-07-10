import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { DataSource } from 'typeorm';
import { ClassificationOperation } from '../../ai-triage/classification/classification-operation';
import type { ClassificationOutcome } from '../../ai-triage/classification/classification-outcome';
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
    @InjectPinoLogger() private readonly logger: PinoLogger,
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
      this.quarantine(record, outcome);
      throw classificationFailure(outcome.failureClass, outcome.retryAfterMs);
    }

    return record;
  }

  private quarantine(record: ClassificationRecord, outcome: ClassificationOutcome): void {
    if (outcome.status !== 'failed' || outcome.failureClass !== 'invalid_output') {
      return;
    }

    this.logger.warn(
      {
        event: 'ai_answer_quarantined',
        attemptId: record.attempt.id,
        model: outcome.model,
        promptVersion: outcome.promptVersion,
        rules: outcome.brokenRules ?? [],
      },
      'the provider answer was refused after the repair',
    );
  }
}
