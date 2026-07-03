import { createParamDecorator } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { CALLER_IDENTITY } from './caller-identity';
import type { CallerIdentity } from './caller-identity';

export function readCaller(request: Request): CallerIdentity {
  return request[CALLER_IDENTITY] as CallerIdentity;
}

export const CurrentCaller = createParamDecorator((_data: unknown, context: ExecutionContext): CallerIdentity =>
  readCaller(context.switchToHttp().getRequest<Request>()),
);
