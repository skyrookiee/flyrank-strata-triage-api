import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { DecisionOperation } from '../../ai-triage/decision/decision-operation';
import { RateLimiter } from '../../ai-triage/limits/rate-limiter';
import { RateLimitedError, TaskNotFoundError } from '../../service-runtime/errors/service-error';
import { classificationFailure } from '../classification-failure';
import { retryAfterSeconds } from '../../service-runtime/limits/retry-after';
import { TaskRepository } from '../persistence/task.repository';
import { isTaskIdentifier } from '../task-identifier';
import { DecideTaskCommand } from './decide-task.command';
import type { DecisionRecord } from '../decision-response';

@CommandHandler(DecideTaskCommand)
export class DecideTaskHandler implements ICommandHandler<DecideTaskCommand, DecisionRecord> {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly decisions: DecisionOperation,
    private readonly limiter: RateLimiter,
  ) {}

  async execute(command: DecideTaskCommand): Promise<DecisionRecord> {
    if (!isTaskIdentifier(command.taskId)) {
      throw new TaskNotFoundError();
    }

    const task = await this.tasks.findById(command.ownerId, command.taskId);

    if (task === null) {
      throw new TaskNotFoundError();
    }

    const limit = this.limiter.consume(command.ownerId, Date.now());

    if (!limit.allowed) {
      throw new RateLimitedError(retryAfterSeconds(limit.retryAfterMs));
    }

    const outcome = await this.decisions.decide({
      question: command.question,
      title: task.title,
      description: task.description,
    });

    if (outcome.status === 'failed') {
      throw classificationFailure(outcome.failureClass, outcome.retryAfterMs);
    }

    return {
      decision: outcome.decision,
      model: outcome.model,
      promptVersion: outcome.promptVersion,
      ...(outcome.inputTokens === undefined ? {} : { inputTokens: outcome.inputTokens }),
      ...(outcome.outputTokens === undefined ? {} : { outputTokens: outcome.outputTokens }),
      durationMs: outcome.durationMs,
    };
  }
}
