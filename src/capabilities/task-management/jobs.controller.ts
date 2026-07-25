import { Body, Controller, Get, OnModuleInit, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiResponses } from '../service-runtime/openapi/api-responses.decorator';
import { ApiQueryParameters } from '../service-runtime/openapi/api-query.decorator';
import { JOB_LISTING_PARAMETERS } from './openapi/query-parameters';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import type { Response } from 'express';
import { CurrentCaller } from '../service-runtime/caller/current-caller.decorator';
import type { CallerIdentity } from '../service-runtime/caller/caller-identity';
import { RouteCatalog } from '../service-runtime/route-catalog';
import { EnqueueJobCommand } from './commands/enqueue-job.command';
import { ReadJobQuery } from './queries/read-job.query';
import { ListJobsQuery } from './queries/list-jobs.query';
import { validateJobRequest } from './jobs/job-request';
import { parseJobListing } from './jobs/job-listing';
import { jobLocation, toJobPageResponse, toJobResponse } from './jobs/job-response';
import type { JobPageResponse, JobResponseBody } from './jobs/job-response';
import { PROTECTED_ERROR_CODES, responses } from '../service-runtime/openapi/error-schemas';
import { jobPageSchema, jobRequestSchema, jobSchema } from './openapi/task-schemas';

@ApiTags('jobs')
@ApiBearerAuth()
@Controller('jobs')
export class JobsController implements OnModuleInit {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    private readonly catalog: RouteCatalog,
  ) {}

  onModuleInit(): void {
    this.catalog.register('POST', '/jobs');
    this.catalog.register('GET', '/jobs');
    this.catalog.register('GET', '/jobs/{id}');
  }

  @ApiOperation({ summary: 'List the work the calling account admitted, newest first.' })
  @ApiQueryParameters(JOB_LISTING_PARAMETERS)
  @ApiResponses(
    responses({ status: 200, description: 'A page of work.', schema: jobPageSchema }, PROTECTED_ERROR_CODES),
  )
  @Get()
  async list(@CurrentCaller() caller: CallerIdentity, @Query() query: unknown): Promise<JobPageResponse> {
    const listing = parseJobListing(query);
    const page = await this.queryBus.execute(new ListJobsQuery(caller.id, listing));

    return toJobPageResponse(page);
  }

  @ApiOperation({ summary: 'Admit the work and answer with its identifier.' })
  @ApiBody({ schema: jobRequestSchema })
  @ApiResponses(
    responses({ status: 202, description: 'The work that was admitted.', schema: jobSchema }, PROTECTED_ERROR_CODES),
  )
  @Post()
  async enqueue(
    @CurrentCaller() caller: CallerIdentity,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ): Promise<JobResponseBody> {
    const request = validateJobRequest(body);
    const job = await this.commandBus.execute(new EnqueueJobCommand(caller.id, request.kind, request.force));

    response.status(202).setHeader('Location', jobLocation(job.id));

    return toJobResponse(job);
  }

  @ApiOperation({ summary: 'Read how the work is getting on.' })
  @ApiResponses(
    responses({ status: 200, description: 'The work and its steps.', schema: jobSchema }, PROTECTED_ERROR_CODES),
  )
  @Get(':id')
  async read(@CurrentCaller() caller: CallerIdentity, @Param('id') jobId: string): Promise<JobResponseBody> {
    const job = await this.queryBus.execute(new ReadJobQuery(caller.id, jobId));

    return toJobResponse(job);
  }
}
