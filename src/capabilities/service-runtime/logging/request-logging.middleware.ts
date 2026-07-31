import { Injectable } from '@nestjs/common';
import type { NestMiddleware } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { MetricsService } from '../metrics/metrics.service';
import type { IdentifiedRequest } from './request-identifier.middleware';

export const UNMATCHED_ROUTE = 'unmatched';

export function routeTemplate(request: IdentifiedRequest): string {
  const pattern = request.route?.path;

  if (typeof pattern === 'string' && !pattern.includes('{*path}')) {
    const base = request.baseUrl ?? '';
    return `${base}${pattern}`.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
  }

                                                                            
                                                   
  return UNMATCHED_ROUTE;
}

@Injectable()
export class RequestLoggingMiddleware implements NestMiddleware {
  constructor(
    @InjectPinoLogger() private readonly logger: PinoLogger,
    private readonly metrics: MetricsService,
  ) {}

  use(request: IdentifiedRequest, response: Response, next: NextFunction): void {
    const startedAt = process.hrtime.bigint();

    response.on('finish', () => {
      const durationMs = Math.round(Number(process.hrtime.bigint() - startedAt) / 1000) / 1000;
      const route = routeTemplate(request);

      this.logger.info({
        requestId: request.requestId,
        method: request.method ?? 'UNKNOWN',
        route,
        statusCode: response.statusCode,
        durationMs,
        ip: request.ip,
      });

      this.metrics.count('strata_http_requests_total', 'The requests the service answered.', {
        method: request.method ?? 'UNKNOWN',
        route,
        status: String(response.statusCode),
      });
    });

    next();
  }
}
