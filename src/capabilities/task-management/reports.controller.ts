import { Body, Controller, Delete, Get, HttpCode, OnModuleInit, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiResponses } from '../service-runtime/openapi/api-responses.decorator';
import { ApiQueryParameters } from '../service-runtime/openapi/api-query.decorator';
import { REPORT_LISTING_PARAMETERS } from './openapi/query-parameters';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { Inject } from '@nestjs/common';
import type { Response } from 'express';
import { CONFIGURATION } from '../service-runtime/configuration/configuration.module';
import type { ServiceConfiguration } from '../service-runtime/configuration/configuration';
import { CurrentCaller } from '../service-runtime/caller/current-caller.decorator';
import type { CallerIdentity } from '../service-runtime/caller/caller-identity';
import { RouteCatalog } from '../service-runtime/route-catalog';
import { GenerateReportCommand } from './commands/generate-report.command';
import { DeleteReportCommand } from './commands/delete-report.command';
import { EmailReportCommand } from './commands/email-report.command';
import { ReadReportQuery } from './queries/read-report.query';
import { ReadReportFileQuery } from './queries/read-report-file.query';
import { ReadReportExportQuery } from './queries/read-report-export.query';
import { ListReportsQuery } from './queries/list-reports.query';
import { validateReportRequest } from './reporting/report-request';
import { validateReportEmailRequest } from './reporting/report-email-request';
import { parseReportListing } from './reporting/report-listing';
import { toReportPageResponse, toReportResponse } from './reporting/report-response';
import type { ReportPageResponse, ReportResponseBody } from './reporting/report-response';
import { reportFileName } from './reporting/report-file-name';
import { PROTECTED_ERROR_CODES, responses } from '../service-runtime/openapi/error-schemas';
import { ReportNotReadyError } from '../service-runtime/errors/service-error';
import { reportEmailRequestSchema, reportPageSchema, reportRequestSchema, reportSchema } from './openapi/task-schemas';

@ApiTags('reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController implements OnModuleInit {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    private readonly catalog: RouteCatalog,
    @Inject(CONFIGURATION) private readonly configuration: ServiceConfiguration,
  ) {}

  onModuleInit(): void {
    this.catalog.register('POST', '/reports');
    this.catalog.register('GET', '/reports');
    this.catalog.register('GET', '/reports/{id}');
    this.catalog.register('GET', '/reports/{id}/file');
    this.catalog.register('GET', '/reports/{id}/export');
    this.catalog.register('POST', '/reports/{id}/email');
    this.catalog.register('DELETE', '/reports/{id}');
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
    const result = await this.commandBus.execute(
      new GenerateReportCommand(caller.id, request.force, request.kind, request.period, request.later),
    );

    if (result.pending) {
      response.status(202);
      response.setHeader('Retry-After', '2');

      return toReportResponse(result.report);
    }

    response.status(result.created ? 201 : 200);

    return toReportResponse(result.report);
  }

  @ApiOperation({ summary: "List the calling account's reports, newest first." })
  @ApiQueryParameters(REPORT_LISTING_PARAMETERS)
  @ApiResponses(
    responses({ status: 200, description: 'A page of reports.', schema: reportPageSchema }, PROTECTED_ERROR_CODES),
  )
  @Get()
  async list(@CurrentCaller() caller: CallerIdentity, @Query() query: unknown): Promise<ReportPageResponse> {
    const listing = parseReportListing(query);
    const page = await this.queryBus.execute(new ListReportsQuery(caller.id, listing));

    return toReportPageResponse(page);
  }

  @ApiOperation({ summary: 'Read one report of the calling account.' })
  @ApiResponses(
    responses(
      { status: 200, description: 'The report and the link its document is served from.', schema: reportSchema },
      PROTECTED_ERROR_CODES,
    ),
  )
  @Get(':id')
  async read(
    @CurrentCaller() caller: CallerIdentity,
    @Param('id') reportId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ReportResponseBody> {
    const report = await this.queryBus.execute(new ReadReportQuery(caller.id, reportId));

    if (report.state === 'pending') {
      response.setHeader('Retry-After', '2');
    }

    return toReportResponse(report);
  }

  @ApiOperation({ summary: 'Export the attempts of one report as a table of values.' })
  @ApiResponses(
    responses(
      {
        status: 200,
        description: 'The attempts of the period of the report, as a table of values.',
        content: { 'text/csv': { schema: { type: 'string' } } },
      },
      PROTECTED_ERROR_CODES,
    ),
  )
  @Get(':id/export')
  async export(
    @CurrentCaller() caller: CallerIdentity,
    @Param('id') reportId: string,
    @Res() response: Response,
  ): Promise<void> {
    const exported = await this.queryBus.execute(new ReadReportExportQuery(caller.id, reportId));

    response.status(200);
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', `attachment; filename="${exported.name}"`);
    response.send(exported.csv);
  }

  @ApiOperation({ summary: 'Send the link of one report to an address.' })
  @ApiBody({ schema: reportEmailRequestSchema })
  @ApiResponses(responses({ status: 202, description: 'The message was sent.' }, PROTECTED_ERROR_CODES))
  @Post(':id/email')
  @HttpCode(202)
  async email(
    @CurrentCaller() caller: CallerIdentity,
    @Param('id') reportId: string,
    @Body() body: unknown,
  ): Promise<{ readonly to: string }> {
    const request = validateReportEmailRequest(body);
    const report = await this.queryBus.execute(new ReadReportQuery(caller.id, reportId));

    if (report.state !== 'ready') {
      throw new ReportNotReadyError();
    }

    const to = request.to ?? caller.email;

    await this.commandBus.execute(
      new EmailReportCommand(
        caller.id,
        report.id,
        to,
        `${this.configuration.public.baseUrl}/api/v1/reports/${report.id}/file`,
      ),
    );

    return { to };
  }

  @ApiOperation({ summary: 'Remove one report of the calling account.' })
  @ApiResponses(responses({ status: 204, description: 'The report and its document are gone.' }, PROTECTED_ERROR_CODES))
  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentCaller() caller: CallerIdentity, @Param('id') reportId: string): Promise<void> {
    await this.commandBus.execute(new DeleteReportCommand(caller.id, reportId));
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
    @Query('download') download: unknown,
    @Res() response: Response,
  ): Promise<void> {
    const file = await this.queryBus.execute(new ReadReportFileQuery(caller.id, reportId));
    const name = reportFileName(file.report);
    const disposition = download === '1' ? 'attachment' : 'inline';

    response.status(200);
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Length', String(file.byteSize));
    response.setHeader('Content-Disposition', `${disposition}; filename="${name}"`);
    response.setHeader('ETag', `"${file.report.id}"`);
    response.setHeader('Last-Modified', file.report.createdAt.toUTCString());
    response.setHeader('Cache-Control', 'private, max-age=31536000, immutable');

    await new Promise<void>((resolve, reject) => {
      response.sendFile(file.path, (error) => {
        if (error === undefined) {
          resolve();
          return;
        }

        reject(error);
      });
    });
  }
}
