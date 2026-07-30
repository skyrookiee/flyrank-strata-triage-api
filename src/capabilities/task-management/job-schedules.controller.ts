import { Body, Controller, Delete, Get, HttpCode, OnModuleInit, Param, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiResponses } from '../service-runtime/openapi/api-responses.decorator';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import type { Response } from 'express';
import { CurrentCaller } from '../service-runtime/caller/current-caller.decorator';
import type { CallerIdentity } from '../service-runtime/caller/caller-identity';
import { RouteCatalog } from '../service-runtime/route-catalog';
import { CreateScheduleCommand } from './commands/create-schedule.command';
import { DeleteScheduleCommand } from './commands/delete-schedule.command';
import { ListSchedulesQuery } from './queries/list-schedules.query';
import { ReadScheduleFiresQuery } from './queries/read-schedule-fires.query';
import { validateScheduleRequest } from './jobs/schedule-request';
import { scheduleLocation, toScheduleFireResponse, toScheduleResponse } from './jobs/schedule-response';
import type { ScheduleFireResponseBody, ScheduleResponseBody } from './jobs/schedule-response';
import { PROTECTED_ERROR_CODES, responses } from '../service-runtime/openapi/error-schemas';
import {
  scheduleFireListSchema,
  scheduleListSchema,
  scheduleRequestSchema,
  scheduleSchema,
} from './openapi/task-schemas';

@ApiTags('schedules')
@ApiBearerAuth()
@Controller('job-schedules')
export class SchedulesController implements OnModuleInit {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    private readonly catalog: RouteCatalog,
  ) {}

  onModuleInit(): void {
    this.catalog.register('POST', '/job-schedules');
    this.catalog.register('GET', '/job-schedules');
    this.catalog.register('DELETE', '/job-schedules/{id}');
    this.catalog.register('GET', '/job-schedules/{id}/fires');
  }

  @ApiOperation({ summary: 'Ask for the work to be done on a clock.' })
  @ApiBody({ schema: scheduleRequestSchema })
  @ApiResponses(
    responses(
      { status: 201, description: 'The schedule that was made.', schema: scheduleSchema },
      PROTECTED_ERROR_CODES,
    ),
  )
  @Post()
  @HttpCode(201)
  async create(
    @CurrentCaller() caller: CallerIdentity,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ScheduleResponseBody> {
    const request = validateScheduleRequest(body);
    const schedule = await this.commandBus.execute(
      new CreateScheduleCommand(caller.id, request.name, request.intervalMinutes, request.cron, request.deliver),
    );

    response.setHeader('Location', scheduleLocation(schedule.id));

    return toScheduleResponse(schedule);
  }

  @ApiOperation({ summary: "List the calling account's schedules." })
  @ApiResponses(
    responses(
      { status: 200, description: 'The schedules of the account.', schema: scheduleListSchema },
      PROTECTED_ERROR_CODES,
    ),
  )
  @Get()
  async list(@CurrentCaller() caller: CallerIdentity): Promise<ScheduleResponseBody[]> {
    const schedules = await this.queryBus.execute(new ListSchedulesQuery(caller.id));

    return schedules.map(toScheduleResponse);
  }

  @ApiOperation({ summary: 'Remove one schedule of the calling account.' })
  @ApiResponses(responses({ status: 204, description: 'The schedule is gone.' }, PROTECTED_ERROR_CODES))
  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentCaller() caller: CallerIdentity, @Param('id') scheduleId: string): Promise<void> {
    await this.commandBus.execute(new DeleteScheduleCommand(caller.id, scheduleId));
  }

  @ApiOperation({ summary: 'Read the fires of one schedule.' })
  @ApiResponses(
    responses(
      { status: 200, description: 'The fires of the schedule, newest first.', schema: scheduleFireListSchema },
      PROTECTED_ERROR_CODES,
    ),
  )
  @Get(':id/fires')
  async fires(
    @CurrentCaller() caller: CallerIdentity,
    @Param('id') scheduleId: string,
  ): Promise<ScheduleFireResponseBody[]> {
    const fires = await this.queryBus.execute(new ReadScheduleFiresQuery(caller.id, scheduleId));

    return fires.map(toScheduleFireResponse);
  }
}
