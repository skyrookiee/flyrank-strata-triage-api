import { Controller, Get, OnModuleInit, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiResponses } from '../../service-runtime/openapi/api-responses.decorator';
import { ApiQueryParameters } from '../../service-runtime/openapi/api-query.decorator';
import { QueryBus } from '@nestjs/cqrs';
import { CurrentCaller } from '../../service-runtime/caller/current-caller.decorator';
import type { CallerIdentity } from '../../service-runtime/caller/caller-identity';
import { RouteCatalog } from '../../service-runtime/route-catalog';
import { toUsageResponse } from './usage-response';
import type { UsageResponse } from './usage-response';
import { UsageQuery } from './usage.query';
import { parseUsageWindow } from './usage-window';
import { PROTECTED_ERROR_CODES, responses } from '../../service-runtime/openapi/error-schemas';
import { usageSchema } from '../openapi/triage-schemas';
import { USAGE_LISTING_PARAMETERS } from '../openapi/query-parameters';

@ApiTags('triage')
@ApiBearerAuth()
@Controller('ai/usage')
export class UsageController implements OnModuleInit {
  constructor(
    private readonly queryBus: QueryBus,
    private readonly catalog: RouteCatalog,
  ) {}

  onModuleInit(): void {
    this.catalog.register('GET', '/ai/usage');
  }

  @ApiOperation({ summary: 'What the capability cost the calling account.' })
  @ApiQueryParameters(USAGE_LISTING_PARAMETERS)
  @ApiResponses(
    responses(
      { status: 200, description: 'The totals and the period they cover.', schema: usageSchema },
      PROTECTED_ERROR_CODES,
    ),
  )
  @Get()
  async usage(@CurrentCaller() caller: CallerIdentity, @Query() query: unknown): Promise<UsageResponse> {
    const bounds = parseUsageWindow(query);
    const record = await this.queryBus.execute(new UsageQuery(caller.id, bounds));

    return toUsageResponse(record.totals, record.kinds, record.window);
  }
}
