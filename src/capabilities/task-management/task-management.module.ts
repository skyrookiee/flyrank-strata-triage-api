import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { AttemptModule } from '../ai-triage/attempts/attempt.module';
import { AiTriageModule } from '../ai-triage/ai-triage.module';
import { ConnectionModule } from '../service-runtime/connection/connection.module';
import { ServiceRuntimeModule } from '../service-runtime/service-runtime.module';
import { ClassifyTaskHandler } from './commands/classify-task.handler';
import { CreateTaskHandler } from './commands/create-task.handler';
import { DecideTaskHandler } from './commands/decide-task.handler';
import { DeleteTaskHandler } from './commands/delete-task.handler';
import { UpdateTaskHandler } from './commands/update-task.handler';
import { ClassificationApplication } from './persistence/classification-application';
import { TaskRepository } from './persistence/task.repository';
import { ListTaskClassificationsHandler } from './queries/list-task-classifications.handler';
import { ListTasksHandler } from './queries/list-tasks.handler';
import { ReadTaskHandler } from './queries/read-task.handler';
import { TasksController } from './tasks.controller';

@Module({
  imports: [CqrsModule, ConnectionModule, ServiceRuntimeModule, AiTriageModule, AttemptModule],
  controllers: [TasksController],
  providers: [
    TaskRepository,
    ClassificationApplication,
    CreateTaskHandler,
    UpdateTaskHandler,
    DeleteTaskHandler,
    ClassifyTaskHandler,
    DecideTaskHandler,
    ReadTaskHandler,
    ListTasksHandler,
    ListTaskClassificationsHandler,
  ],
})
export class TaskManagementModule {}
