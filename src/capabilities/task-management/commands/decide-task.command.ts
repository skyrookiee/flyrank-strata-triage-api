import { Command } from '@nestjs/cqrs';
import type { DecisionRecord } from '../decision-response';

export class DecideTaskCommand extends Command<DecisionRecord> {
  constructor(
    public readonly ownerId: string,
    public readonly taskId: string,
    public readonly question: string,
  ) {
    super();
  }
}
