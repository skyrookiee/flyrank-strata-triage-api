import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { ConnectionModule } from '../service-runtime/connection/connection.module';
import { ServiceRuntimeModule } from '../service-runtime/service-runtime.module';
import { CreateTaskHandler } from './commands/create-task.handler';
import { DeleteTaskHandler } from './commands/delete-task.handler';
import { UpdateTaskHandler } from './commands/update-task.handler';
import { TaskRepository } from './persistence/task.repository';
import { TasksController } from './tasks.controller';

@Module({
  imports: [CqrsModule, ConnectionModule, ServiceRuntimeModule],
  controllers: [TasksController],
  providers: [TaskRepository, CreateTaskHandler, UpdateTaskHandler, DeleteTaskHandler],
})
export class TaskManagementModule {}
