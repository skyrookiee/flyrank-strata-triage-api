import { Body, Controller, Get, HttpCode, OnModuleInit, Param, Post, Put, Query } from '@nestjs/common';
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
import { toWorkflowRunResponse } from './workflow-run-response';
import type { WorkflowRunResponse } from './workflow-run-response';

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

  @Post()
  @HttpCode(201)
  async create(@CurrentCaller() caller: CallerIdentity, @Body() body: unknown): Promise<WorkflowResponse> {
    const request = validateWorkflowRequest(body);
    const workflow = await this.commandBus.execute(new CreateWorkflowCommand(caller.id, request));

    return toWorkflowResponse(workflow);
  }

  @Get()
  async list(@CurrentCaller() caller: CallerIdentity, @Query() query: unknown): Promise<WorkflowPageResponse> {
    const listing = parseWorkflowListing(query);
    const page = await this.queryBus.execute(new ListWorkflowsQuery(caller.id, listing));

    return toWorkflowPageResponse(page);
  }

  @Get(':id')
  async read(@CurrentCaller() caller: CallerIdentity, @Param('id') workflowId: string): Promise<WorkflowResponse> {
    const workflow = await this.queryBus.execute(new ReadWorkflowQuery(caller.id, workflowId));

    return toWorkflowResponse(workflow);
  }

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

  @Post(':id/runs')
  @HttpCode(201)
  async startRun(
    @CurrentCaller() caller: CallerIdentity,
    @Param('id') workflowId: string,
    @Body() body: unknown,
  ): Promise<WorkflowRunResponse> {
    const request = validateWorkflowRunRequest(body);
    const run = await this.commandBus.execute(new StartWorkflowRunCommand(caller.id, workflowId, request.taskId));

    return toWorkflowRunResponse(run);
  }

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
