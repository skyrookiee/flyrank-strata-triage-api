import { Body, Controller, Delete, HttpCode, OnModuleInit, Param, Patch, Post } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { CurrentCaller } from '../auth/authentication/current-caller.decorator';
import type { CallerIdentity } from '../auth/authentication/caller-identity';
import { RouteCatalog } from '../service-runtime/route-catalog';
import { CreateTaskCommand } from './commands/create-task.command';
import { DeleteTaskCommand } from './commands/delete-task.command';
import { UpdateTaskCommand } from './commands/update-task.command';
import { validateTaskAmendment, validateTaskCreation } from './task-request';
import { toTaskResponse } from './task-response';
import type { TaskResponse } from './task-response';

@Controller('tasks')
export class TasksController implements OnModuleInit {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly catalog: RouteCatalog,
  ) {}

  onModuleInit(): void {
    this.catalog.register('POST', '/tasks');
    this.catalog.register('PATCH', '/tasks/{id}');
    this.catalog.register('DELETE', '/tasks/{id}');
  }

  @Post()
  @HttpCode(201)
  async create(@CurrentCaller() caller: CallerIdentity, @Body() body: unknown): Promise<TaskResponse> {
    const creation = validateTaskCreation(body);
    const task = await this.commandBus.execute(new CreateTaskCommand(caller.id, creation));

    return toTaskResponse(task);
  }

  @Patch(':id')
  async amend(
    @CurrentCaller() caller: CallerIdentity,
    @Param('id') taskId: string,
    @Body() body: unknown,
  ): Promise<TaskResponse> {
    const changes = validateTaskAmendment(body);
    const task = await this.commandBus.execute(new UpdateTaskCommand(caller.id, taskId, changes));

    return toTaskResponse(task);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentCaller() caller: CallerIdentity, @Param('id') taskId: string): Promise<void> {
    await this.commandBus.execute(new DeleteTaskCommand(caller.id, taskId));
  }
}
