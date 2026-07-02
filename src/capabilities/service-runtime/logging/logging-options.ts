import type { LoggerOptions } from 'pino';
import type { ServiceConfiguration } from '../configuration/configuration';

export const REDACTION_MARKER = '[REDACTED]';

   
                                                                
  
                                                                              
                                                                             
                                                                              
                                                                 
   
export const CREDENTIAL_MEMBERS = [
  'password',
  'passwordHash',
  'password_hash',
  'apiKey',
  'api_key',
  'authorization',
  'messages',
  'choices',
] as const;

export const REDACTION_DEPTH = 3;

export const HEADER_REDACTION_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'request.headers.authorization',
  'request.headers.cookie',
  'headers.authorization',
  'headers.cookie',
] as const;

export const PROVIDER_REDACTION_PATHS = ['provider.request.body', 'provider.response.body'] as const;

function depthVariants(member: string): string[] {
  const variants: string[] = [];
  for (let depth = 0; depth <= REDACTION_DEPTH; depth += 1) {
    variants.push([...new Array<string>(depth).fill('*'), member].join('.'));
  }
  return variants;
}

export const REDACTION_PATHS = [
  ...HEADER_REDACTION_PATHS,
  ...PROVIDER_REDACTION_PATHS,
  ...CREDENTIAL_MEMBERS.flatMap((member) => depthVariants(member)),
];

export interface SerializedRequest {
  readonly method?: string | undefined;
  readonly headers?: Record<string, unknown> | undefined;
}

   
                                                  
  
                                                                             
                                                                               
                                                                           
                                                                               
                                                                              
   
export function requestSerializer(request: SerializedRequest): {
  method: string | undefined;
  headers: Record<string, unknown> | undefined;
} {
  return { method: request.method, headers: request.headers };
}

export function buildLoggerOptions(configuration: ServiceConfiguration): LoggerOptions {
  return {
    level: configuration.process.logLevel,
    redact: {
      paths: [...REDACTION_PATHS],
      censor: REDACTION_MARKER,
    },
    serializers: { req: requestSerializer },
  };
}
