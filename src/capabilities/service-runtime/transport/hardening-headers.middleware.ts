import { Injectable } from '@nestjs/common';
import type { NestMiddleware } from '@nestjs/common';
import type { NextFunction, Response } from 'express';

export const HARDENING_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
                                                                        
                                                                          
                                                                          
                                                        
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; '),
};

@Injectable()
export class HardeningHeadersMiddleware implements NestMiddleware {
  use(_request: unknown, response: Response, next: NextFunction): void {
    for (const [name, value] of Object.entries(HARDENING_HEADERS)) {
      response.setHeader(name, value);
    }

    next();
  }
}
