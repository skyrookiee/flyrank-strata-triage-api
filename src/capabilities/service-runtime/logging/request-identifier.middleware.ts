import { Injectable } from '@nestjs/common';
import type { NestMiddleware } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import { REQUEST_ID_RESPONSE_HEADER, resolveRequestIdentifier } from '../errors/request-identifier';
import type { RequestLike } from '../errors/request-identifier';

export type IdentifiedRequest = RequestLike;

@Injectable()
export class RequestIdentifierMiddleware implements NestMiddleware {
  use(request: IdentifiedRequest, response: Response, next: NextFunction): void {
    const requestId = resolveRequestIdentifier(request);

    request.requestId = requestId;
    response.setHeader(REQUEST_ID_RESPONSE_HEADER, requestId);

    next();
  }
}
