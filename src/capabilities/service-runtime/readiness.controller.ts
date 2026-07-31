import { Controller, Get, Inject, OnModuleInit, Res } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { ApiResponses } from './openapi/api-responses.decorator';
import { PUBLIC_ERROR_CODES, responses } from './openapi/error-schemas';
import type { Response } from 'express';
import { DataSource } from 'typeorm';
import { PublicRoute } from './errors/public-route.decorator';
import { RouteCatalog } from './route-catalog';

export interface ReadinessAnswer {
  status: 'ok' | 'degraded';
  database: 'up' | 'down';
  timestamp: string;
}

interface SchemaRelations {
  readonly users: string | null;
  readonly tasks: string | null;
  readonly ai_classifications: string | null;
}

@Controller('health')
export class ReadinessController implements OnModuleInit {
  constructor(
    @Inject(DataSource) private readonly dataSource: DataSource,
    private readonly catalog: RouteCatalog,
  ) {}

  onModuleInit(): void {
    this.catalog.register('GET', '/health/ready');
  }

  @PublicRoute()
  @ApiOperation({ summary: 'Whether the service can do work.' })
  @ApiResponses(
    responses({ status: 200, description: 'The readiness of the service and of its database.' }, PUBLIC_ERROR_CODES),
  )
  @ApiResponses([{ status: 503, description: 'The database cannot be reached or holds no schema.' }])
  @Get('ready')
  async readiness(@Res({ passthrough: true }) response: Response): Promise<ReadinessAnswer> {
    const answer = await this.answer();

    response.status(answer.database === 'up' ? 200 : 503);

    return answer;
  }

                                                                               
  async answer(): Promise<ReadinessAnswer> {
    return this.checkDatabase();
  }

  private async checkDatabase(): Promise<ReadinessAnswer> {
    try {
      const rows = await this.dataSource.query<SchemaRelations[]>(
        "SELECT to_regclass('public.users')::text AS users, to_regclass('public.tasks')::text AS tasks, to_regclass('public.ai_classifications')::text AS ai_classifications",
      );
      const relations = rows[0];

      if (
        relations !== undefined &&
        relations.users !== null &&
        relations.tasks !== null &&
        relations.ai_classifications !== null
      ) {
        return { status: 'ok', database: 'up', timestamp: new Date().toISOString() };
      }
    } catch {
                                                                           
    }

    return { status: 'degraded', database: 'down', timestamp: new Date().toISOString() };
  }
}
