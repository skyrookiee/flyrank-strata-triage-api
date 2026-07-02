import { Inject, Injectable } from '@nestjs/common';
import type { NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { CONFIGURATION } from '../configuration/configuration.module';
import type { ServiceConfiguration } from '../configuration/configuration';
import { PayloadTooLargeError } from '../errors/service-error';

function declaredLength(request: Request): number | undefined {
  const header: string | string[] | undefined = request.headers['content-length'];
  const value = typeof header === 'string' ? header : header?.[0];

  if (value === undefined) {
    return undefined;
  }

  const length = Number(value);
  return Number.isFinite(length) ? length : undefined;
}

   
                                                                  
  
                                                                                
                                                                             
                                                                              
                                                                               
                                                        
   
@Injectable()
export class BodySizeMiddleware implements NestMiddleware {
  constructor(@Inject(CONFIGURATION) private readonly configuration: ServiceConfiguration) {}

  use(request: Request, response: Response, next: NextFunction): void {
    const limit = this.configuration.transport.maxRequestBodyBytes;
    const declared = declaredLength(request);

    if (declared !== undefined && declared > limit) {
      throw new PayloadTooLargeError();
    }

    next();
  }
}
