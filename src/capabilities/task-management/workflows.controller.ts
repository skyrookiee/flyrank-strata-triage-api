import { Body, Controller, Get, HttpCode, OnModuleInit, Param, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiResponses } from '../service-runtime/openapi/api-responses.decorator';
import { ApiQueryParameters } from '../service-runtime/openapi/api-query.decorator';
import { WORKFLOW_LISTING_PARAMETERS } from './openapi/query-parameters';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { CurrentCaller } from '../service-runtime/caller/current-caller.decorator';
import type { CallerIdentity } from '../service-runtime/caller/caller-identity';
import { RouteCatalog } from '../service-runtime/route-catalog';
import { CreateWorkflowCommand } from './commands/create-workflow.command';
import { ReplaceWorkflowCommand } from './commands/replace-workflow.command';
import { StartWorkflowRunCommand } from './commands/start-workflow-run.command';
import { ListWorkflowsQuery } from './queries/list-workflows.query';
import { ReadWorkflowQuery } from './queries/read-workflow.query';
import { ReadWorkflowRunQuery } from './queries/read-workflow-run.query';
import { parseWorkflowListing, validateWorkflowRequest } from './workflow-request';
import { toWorkflowPageResponse, toWorkflowResponse } from './workflow-response';
import type { WorkflowPageResponse, WorkflowResponse } from './workflow-response';
import { validateWorkflowRunRequest } from './workflow-run-request';
import { toWorkflowRunResponse, workflowRunLocation } from './workflow-run-response';
import type { WorkflowRunResponse } from './workflow-run-response';
import { PROTECTED_ERROR_CODES, responses } from '../service-runtime/openapi/error-schemas';
import {
  workflowPageSchema,
  workflowRequestSchema,
  workflowRunRequestSchema,
  workflowRunSchema,
  workflowSchema,
} from './openapi/task-schemas';

@ApiTags('workflows')
@ApiBearerAuth()
@Controller('workflows')
export class WorkflowsController implements OnModuleInit {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    private readonly catalog: RouteCatalog,
  ) {}

  onModuleInit(): void {
    this.catalog.register('GET', '/workflows');
    this.catalog.register('POST', '/workflows');
    this.catalog.register('GET', '/workflows/{id}');
    this.catalog.register('PUT', '/workflows/{id}');
    this.catalog.register('POST', '/workflows/{id}/runs');
    this.catalog.register('GET', '/workflows/{id}/runs/{runId}');
  }

  @ApiOperation({ summary: 'Create a workflow.' })
  @ApiBody({ schema: workflowRequestSchema })
  @ApiResponses(
    responses(
      { status: 201, description: 'The workflow that was created.', schema: workflowSchema },
      PROTECTED_ERROR_CODES,
    ),
  )
  @Post()
  @HttpCode(201)
  async create(@CurrentCaller() caller: CallerIdentity, @Body() body: unknown): Promise<WorkflowResponse> {
    const request = validateWorkflowRequest(body);
    const workflow = await this.commandBus.execute(new CreateWorkflowCommand(caller.id, request));

    return toWorkflowResponse(workflow);
  }

  @ApiOperation({ summary: "List the calling account's workflows." })
  @ApiQueryParameters(WORKFLOW_LISTING_PARAMETERS)
  @ApiResponses(
    responses({ status: 200, description: 'A page of workflows.', schema: workflowPageSchema }, PROTECTED_ERROR_CODES),
  )
  @Get()
  async list(@CurrentCaller() caller: CallerIdentity, @Query() query: unknown): Promise<WorkflowPageResponse> {
    const listing = parseWorkflowListing(query);
    const page = await this.queryBus.execute(new ListWorkflowsQuery(caller.id, listing));

    return toWorkflowPageResponse(page);
  }

  @ApiOperation({ summary: 'Read one workflow.' })
  @ApiResponses(responses({ status: 200, description: 'The workflow.', schema: workflowSchema }, PROTECTED_ERROR_CODES))
  @Get(':id')
  async read(@CurrentCaller() caller: CallerIdentity, @Param('id') workflowId: string): Promise<WorkflowResponse> {
    const workflow = await this.queryBus.execute(new ReadWorkflowQuery(caller.id, workflowId));

    return toWorkflowResponse(workflow);
  }

  @ApiOperation({ summary: 'Replace one workflow.' })
  @ApiBody({ schema: workflowRequestSchema })
  @ApiResponses(
    responses(
      { status: 200, description: 'The workflow as it is now.', schema: workflowSchema },
      PROTECTED_ERROR_CODES,
    ),
  )
  @Put(':id')
  @HttpCode(200)
  async replace(
    @CurrentCaller() caller: CallerIdentity,
    @Param('id') workflowId: string,
    @Body() body: unknown,
  ): Promise<WorkflowResponse> {
    const request = validateWorkflowRequest(body);
    const workflow = await this.commandBus.execute(new ReplaceWorkflowCommand(caller.id, workflowId, request));

    return toWorkflowResponse(workflow);
  }

  @ApiOperation({ summary: 'Start a run of one workflow.' })
  @ApiBody({ schema: workflowRunRequestSchema })
  @ApiResponses(
    responses(
      {
        status: 202,
        description: 'The run that was admitted. Poll its location until it ends.',
        schema: workflowRunSchema,
      },
      PROTECTED_ERROR_CODES,
    ),
  )
  @Post(':id/runs')
  @HttpCode(202)
  async startRun(
    @CurrentCaller() caller: CallerIdentity,
    @Param('id') workflowId: string,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ): Promise<WorkflowRunResponse> {
    const request = validateWorkflowRunRequest(body);
    const run = await this.commandBus.execute(new StartWorkflowRunCommand(caller.id, workflowId, request.taskId));

    response.setHeader('Location', workflowRunLocation(workflowId, run.id));
    response.setHeader('Retry-After', '1');

    return toWorkflowRunResponse(run);
  }

  @ApiOperation({ summary: 'Read one run.' })
  @ApiResponses(
    responses({ status: 200, description: 'The run and its steps.', schema: workflowRunSchema }, PROTECTED_ERROR_CODES),
  )
  @Get(':id/runs/:runId')
  async readRun(
    @CurrentCaller() caller: CallerIdentity,
    @Param('id') workflowId: string,
    @Param('runId') runId: string,
  ): Promise<WorkflowRunResponse> {
    const run = await this.queryBus.execute(new ReadWorkflowRunQuery(caller.id, workflowId, runId));

    return toWorkflowRunResponse(run);
  }
}
