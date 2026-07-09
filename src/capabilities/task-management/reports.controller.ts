import { Body, Controller, Get, OnModuleInit, Param, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiResponses } from '../service-runtime/openapi/api-responses.decorator';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import type { Response } from 'express';
import { CurrentCaller } from '../service-runtime/caller/current-caller.decorator';
import type { CallerIdentity } from '../service-runtime/caller/caller-identity';
import { RouteCatalog } from '../service-runtime/route-catalog';
import { GenerateReportCommand } from './commands/generate-report.command';
import { ReadReportQuery } from './queries/read-report.query';
import { validateReportRequest } from './reporting/report-request';
import { toReportResponse } from './reporting/report-response';
import type { ReportResponseBody } from './reporting/report-response';
import { PROTECTED_ERROR_CODES, responses } from '../service-runtime/openapi/error-schemas';
import { reportRequestSchema, reportSchema } from './openapi/task-schemas';

@ApiTags('reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController implements OnModuleInit {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    private readonly catalog: RouteCatalog,
  ) {}

  onModuleInit(): void {
    this.catalog.register('POST', '/reports');
    this.catalog.register('GET', '/reports/{id}/file');
  }

  @ApiOperation({ summary: 'Make the report of the calling account.' })
  @ApiBody({ schema: reportRequestSchema })
  @ApiResponses(
    responses(
      { status: 201, description: 'The report that was written.', schema: reportSchema },
      PROTECTED_ERROR_CODES,
    ),
  )
  @ApiResponses(
    responses(
      { status: 200, description: 'The report that already existed.', schema: reportSchema },
      PROTECTED_ERROR_CODES,
    ),
  )
  @Post()
  async generate(
    @CurrentCaller() caller: CallerIdentity,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ReportResponseBody> {
    const request = validateReportRequest(body);
    const result = await this.commandBus.execute(new GenerateReportCommand(caller.id, request.force));

    response.status(result.created ? 201 : 200);

    return toReportResponse(result.report);
  }

  @ApiOperation({ summary: 'Serve the document one report wrote.' })
  @ApiResponses(
    responses(
      {
        status: 200,
        description: 'The document the report wrote.',
        content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
      },
      PROTECTED_ERROR_CODES,
    ),
  )
  @Get(':id/file')
  async download(
    @CurrentCaller() caller: CallerIdentity,
    @Param('id') reportId: string,
    @Res() response: Response,
  ): Promise<void> {
    const document = await this.queryBus.execute(new ReadReportQuery(caller.id, reportId));

    response.status(200).type('application/pdf').send(document);
  }
}
