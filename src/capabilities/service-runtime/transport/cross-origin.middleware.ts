import { Inject, Injectable } from '@nestjs/common';
import type { NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { CONFIGURATION } from '../configuration/configuration.module';
import type { ServiceConfiguration } from '../configuration/configuration';

const ALLOWED_METHODS = 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS';

const ALLOWED_HEADERS = 'Authorization, Content-Type';

const PREFLIGHT_MAX_AGE = '600';

function isPreflight(request: Request): boolean {
  return request.method === 'OPTIONS' && request.headers['access-control-request-method'] !== undefined;
}

@Injectable()
export class CrossOriginMiddleware implements NestMiddleware {
  constructor(@Inject(CONFIGURATION) private readonly configuration: ServiceConfiguration) {}

  use(request: Request, response: Response, next: NextFunction): void {
    const origin = request.headers.origin;

    if (typeof origin !== 'string' || !this.configuration.transport.corsAllowedOrigins.includes(origin)) {
      next();
      return;
    }

    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Access-Control-Allow-Methods', ALLOWED_METHODS);
    response.setHeader('Access-Control-Allow-Headers', ALLOWED_HEADERS);
    response.setHeader('Access-Control-Max-Age', PREFLIGHT_MAX_AGE);
    response.setHeader('Vary', 'Origin');

    if (isPreflight(request)) {
      response.status(204).end();
      return;
    }

    next();
  }
}
