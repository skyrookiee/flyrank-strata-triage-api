import { Body, Controller, Delete, Get, HttpCode, OnModuleInit, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiResponses } from '../service-runtime/openapi/api-responses.decorator';
import { ApiQueryParameters } from '../service-runtime/openapi/api-query.decorator';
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
import { ReplaceTaskCommand } from './commands/replace-task.command';
import { DecideTaskCommand } from './commands/decide-task.command';
import { DeleteTaskCommand } from './commands/delete-task.command';
import { UpdateTaskCommand } from './commands/update-task.command';
import { validateDecisionRequest } from './decision-request';
import { toDecisionResponse } from './decision-response';
import type { DecisionResponse } from './decision-response';
import { ListTaskClassificationsQuery } from './queries/list-task-classifications.query';
import { ListTasksQuery } from './queries/list-tasks.query';
import { ReadTaskQuery } from './queries/read-task.query';
import { parseTaskListing, validateTaskAmendment, validateTaskCreation, validateTaskReplacement } from './task-request';
import { toTaskPageResponse, toTaskResponse } from './task-response';
import type { TaskPageResponse, TaskResponse } from './task-response';
import { PROTECTED_ERROR_CODES, responses } from '../service-runtime/openapi/error-schemas';
import { TASK_LISTING_PARAMETERS } from './openapi/query-parameters';
import {
  classificationEnvelopeSchema,
  classificationHistorySchema,
  classificationOverrideSchema,
  decisionRequestSchema,
  decisionSchema,
  taskAmendmentSchema,
  taskCreationSchema,
  taskPageSchema,
  taskSchema,
} from './openapi/task-schemas';

@ApiTags('tasks')
@ApiBearerAuth()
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
    this.catalog.register('PUT', '/tasks/{id}');
    this.catalog.register('DELETE', '/tasks/{id}');
    this.catalog.register('POST', '/tasks/{id}/classify');
    this.catalog.register('GET', '/tasks/{id}/classifications');
    this.catalog.register('POST', '/tasks/{id}/decisions');
  }

  @ApiOperation({ summary: 'Classify one task and record the attempt.' })
  @ApiBody({ schema: classificationOverrideSchema, required: false })
  @ApiResponses(
    responses(
      {
        status: 200,
        description: 'The classification and the task it was applied to.',
        schema: classificationEnvelopeSchema,
      },
      PROTECTED_ERROR_CODES,
    ),
  )
  @Post(':id/classify')
  @HttpCode(200)
  async classify(
    @CurrentCaller() caller: CallerIdentity,
    @Param('id') taskId: string,
    @Body() body: unknown,
  ): Promise<ClassificationEnvelope> {
    const textOverride = validateClassificationOverride(body);
    const record = await this.commandBus.execute(new ClassifyTaskCommand(caller.id, taskId, textOverride));

    return {
      classification: toClassificationResponse(record.attempt),
      task: toTaskResponse(record.task),
    };
  }

  @ApiOperation({ summary: 'Answer one question about one task.' })
  @ApiBody({ schema: decisionRequestSchema })
  @ApiResponses(
    responses(
      {
        status: 200,
        description: 'The decision and the measurements of the request that made it.',
        schema: decisionSchema,
      },
      PROTECTED_ERROR_CODES,
    ),
  )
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

  @ApiOperation({ summary: 'The attempts one task has collected.' })
  @ApiResponses(
    responses(
      { status: 200, description: 'The attempts, newest first.', schema: classificationHistorySchema },
      PROTECTED_ERROR_CODES,
    ),
  )
  @Get(':id/classifications')
  async classifications(
    @CurrentCaller() caller: CallerIdentity,
    @Param('id') taskId: string,
  ): Promise<ClassificationHistoryResponse> {
    const attempts = await this.queryBus.execute(new ListTaskClassificationsQuery(caller.id, taskId));

    return toClassificationHistoryResponse(attempts);
  }

  @ApiOperation({ summary: 'Read one task.' })
  @ApiResponses(responses({ status: 200, description: 'The task.', schema: taskSchema }, PROTECTED_ERROR_CODES))
  @Get(':id')
  async read(@CurrentCaller() caller: CallerIdentity, @Param('id') taskId: string): Promise<TaskResponse> {
    const task = await this.queryBus.execute(new ReadTaskQuery(caller.id, taskId));

    return toTaskResponse(task);
  }

  @ApiOperation({ summary: "List the calling account's tasks." })
  @ApiQueryParameters(TASK_LISTING_PARAMETERS)
  @ApiResponses(
    responses({ status: 200, description: 'A page of tasks.', schema: taskPageSchema }, PROTECTED_ERROR_CODES),
  )
  @Get()
  async list(@CurrentCaller() caller: CallerIdentity, @Query() query: unknown): Promise<TaskPageResponse> {
    const listing = parseTaskListing(query);
    const page = await this.queryBus.execute(new ListTasksQuery(caller.id, listing));

    return toTaskPageResponse(page);
  }

  @ApiOperation({ summary: 'Create a task.' })
  @ApiBody({ schema: taskCreationSchema })
  @ApiResponses(
    responses({ status: 201, description: 'The task that was created.', schema: taskSchema }, PROTECTED_ERROR_CODES),
  )
  @Post()
  @HttpCode(201)
  async create(@CurrentCaller() caller: CallerIdentity, @Body() body: unknown): Promise<TaskResponse> {
    const creation = validateTaskCreation(body);
    const task = await this.commandBus.execute(new CreateTaskCommand(caller.id, creation));

    return toTaskResponse(task);
  }

  @ApiOperation({ summary: 'Replace one task.' })
  @ApiBody({ schema: taskAmendmentSchema })
  @ApiResponses(
    responses({ status: 200, description: 'The task as it is now.', schema: taskSchema }, PROTECTED_ERROR_CODES),
  )
  @Put(':id')
  async replace(
    @CurrentCaller() caller: CallerIdentity,
    @Param('id') taskId: string,
    @Body() body: unknown,
  ): Promise<TaskResponse> {
    const replacement = validateTaskReplacement(body);
    const task = await this.commandBus.execute(new ReplaceTaskCommand(caller.id, taskId, replacement));

    return toTaskResponse(task);
  }

  @ApiOperation({ summary: 'Change one task.' })
  @ApiBody({ schema: taskAmendmentSchema })
  @ApiResponses(
    responses({ status: 200, description: 'The task as it is now.', schema: taskSchema }, PROTECTED_ERROR_CODES),
  )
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

  @ApiOperation({ summary: 'Delete one task.' })
  @ApiResponses(responses({ status: 204, description: 'The task is gone.' }, PROTECTED_ERROR_CODES))
  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentCaller() caller: CallerIdentity, @Param('id') taskId: string): Promise<void> {
    await this.commandBus.execute(new DeleteTaskCommand(caller.id, taskId));
  }
}
