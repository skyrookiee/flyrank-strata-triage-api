import { createHash } from 'node:crypto';
import { Optional } from '@nestjs/common';
import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { DataSource } from 'typeorm';
import { ClassificationOperation } from '../../ai-triage/classification/classification-operation';
import type { ClassificationOutcome } from '../../ai-triage/classification/classification-outcome';
import { RateLimiter } from '../../ai-triage/limits/rate-limiter';
import { QuarantineWriter } from '../../ai-triage/quarantine/quarantine-writer';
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
    @Optional() private readonly quarantineWriter?: QuarantineWriter,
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

    const input = {
      title: command.textOverride.title ?? task.title,
      description: command.textOverride.description ?? task.description,
    };

    const outcome = await this.classification.classify({
      ...input,
      permitted: { categories: TASK_CATEGORIES, priorities: TASK_PRIORITIES },
    });

    const record = await this.dataSource.transaction((manager) =>
      this.application.apply(command.ownerId, task, outcome, new Date(), manager),
    );

    if (outcome.status === 'failed') {
      this.quarantine(record, outcome, input);
      throw classificationFailure(outcome.failureClass, outcome.retryAfterMs);
    }

    return record;
  }

  private quarantine(
    record: ClassificationRecord,
    outcome: ClassificationOutcome,
    input: { readonly title: string; readonly description: string },
  ): void {
    if (outcome.status !== 'failed' || outcome.failureClass !== 'invalid_output') {
      return;
    }

    const inputHash = createHash('sha256').update(JSON.stringify(input)).digest('hex').slice(0, 32);

    void this.quarantineWriter?.append({
      at: new Date().toISOString(),
      requestId: outcome.providerRequestId ?? null,
      promptVersion: outcome.promptVersion,
      model: outcome.model,
      taskId: record.attempt.taskId,
      inputHash,
      input,
      rawOutput: outcome.rawOutput ?? '',
      failures: outcome.brokenRules ?? [],
      repairCount: outcome.repairCount,
    });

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
