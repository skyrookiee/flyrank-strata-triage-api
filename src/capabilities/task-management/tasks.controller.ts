import { Body, Controller, Delete, Get, HttpCode, OnModuleInit, Param, Patch, Post, Query } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { CurrentCaller } from '../auth/authentication/current-caller.decorator';
import type { CallerIdentity } from '../auth/authentication/caller-identity';
import { RouteCatalog } from '../service-runtime/route-catalog';
import { CreateTaskCommand } from './commands/create-task.command';
import { DeleteTaskCommand } from './commands/delete-task.command';
import { UpdateTaskCommand } from './commands/update-task.command';
import { ListTasksQuery } from './queries/list-tasks.query';
import { ReadTaskQuery } from './queries/read-task.query';
import { parseTaskListing, validateTaskAmendment, validateTaskCreation } from './task-request';
import { toTaskPageResponse, toTaskResponse } from './task-response';
import type { TaskPageResponse, TaskResponse } from './task-response';

@Controller('tasks')
export class TasksController implements OnModuleInit {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    private readonly catalog: RouteCatalog,
  ) {}

  onModuleInit(): void {
    this.catalog.register('GET', '/tasks');
    this.catalog.register('GET', '/tasks/{id}');
    this.catalog.register('POST', '/tasks');
    this.catalog.register('PATCH', '/tasks/{id}');
    this.catalog.register('DELETE', '/tasks/{id}');
  }

  @Get(':id')
  async read(@CurrentCaller() caller: CallerIdentity, @Param('id') taskId: string): Promise<TaskResponse> {
    const task = await this.queryBus.execute(new ReadTaskQuery(caller.id, taskId));

    return toTaskResponse(task);
  }

  @Get()
  async list(@CurrentCaller() caller: CallerIdentity, @Query() query: unknown): Promise<TaskPageResponse> {
    const listing = parseTaskListing(query);
    const page = await this.queryBus.execute(new ListTasksQuery(caller.id, listing));

    return toTaskPageResponse(page);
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
