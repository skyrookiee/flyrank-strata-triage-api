import { Body, Controller, Delete, Get, HttpCode, OnModuleInit, Param, Patch, Post, Query } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { CurrentCaller } from '../service-runtime/caller/current-caller.decorator';
import type { CallerIdentity } from '../service-runtime/caller/caller-identity';
import { CapabilitySwitch } from '../ai-triage/limits/capability-switch';
import { RouteCatalog } from '../service-runtime/route-catalog';
import { validateClassificationOverride } from './classification-request';
import { toClassificationHistoryResponse, toClassificationResponse } from './classification-response';
import type { ClassificationEnvelope, ClassificationHistoryResponse } from './classification-response';
import { ClassifyTaskCommand } from './commands/classify-task.command';
import { CreateTaskCommand } from './commands/create-task.command';
import { DecideTaskCommand } from './commands/decide-task.command';
import { DeleteTaskCommand } from './commands/delete-task.command';
import { UpdateTaskCommand } from './commands/update-task.command';
import { validateDecisionRequest } from './decision-request';
import { toDecisionResponse } from './decision-response';
import type { DecisionResponse } from './decision-response';
import { ListTaskClassificationsQuery } from './queries/list-task-classifications.query';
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
    private readonly capabilitySwitch: CapabilitySwitch,
  ) {}

  onModuleInit(): void {
    this.catalog.register('GET', '/tasks');
    this.catalog.register('GET', '/tasks/{id}');
    this.catalog.register('POST', '/tasks');
    this.catalog.register('PATCH', '/tasks/{id}');
    this.catalog.register('DELETE', '/tasks/{id}');
    this.catalog.register('POST', '/tasks/{id}/classify');
    this.catalog.register('GET', '/tasks/{id}/classifications');
    this.catalog.register('POST', '/tasks/{id}/decisions');
  }

  @Post(':id/classify')
  @HttpCode(200)
  async classify(
    @CurrentCaller() caller: CallerIdentity,
    @Param('id') taskId: string,
    @Body() body: unknown,
  ): Promise<ClassificationEnvelope> {
    this.capabilitySwitch.assertEnabled();

    const textOverride = validateClassificationOverride(body);
    const record = await this.commandBus.execute(new ClassifyTaskCommand(caller.id, taskId, textOverride));

    return {
      classification: toClassificationResponse(record.attempt),
      task: toTaskResponse(record.task),
    };
  }

  @Post(':id/decisions')
  @HttpCode(200)
  async decide(
    @CurrentCaller() caller: CallerIdentity,
    @Param('id') taskId: string,
    @Body() body: unknown,
  ): Promise<DecisionResponse> {
    this.capabilitySwitch.assertEnabled();

    const request = validateDecisionRequest(body);
    const record = await this.commandBus.execute(new DecideTaskCommand(caller.id, taskId, request.question));

    return toDecisionResponse(record);
  }

  @Get(':id/classifications')
  async classifications(
    @CurrentCaller() caller: CallerIdentity,
    @Param('id') taskId: string,
  ): Promise<ClassificationHistoryResponse> {
    const attempts = await this.queryBus.execute(new ListTaskClassificationsQuery(caller.id, taskId));

    return toClassificationHistoryResponse(attempts);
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
