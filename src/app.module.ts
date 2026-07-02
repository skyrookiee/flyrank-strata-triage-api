import { MiddlewareConsumer, Module, RequestMethod } from '@nestjs/common';
import type { NestModule } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { loadConfiguration } from './capabilities/service-runtime/configuration/configuration';
import { buildLoggerOptions } from './capabilities/service-runtime/logging/logging-options';
import { RequestIdentifierMiddleware } from './capabilities/service-runtime/logging/request-identifier.middleware';
import { RequestLoggingMiddleware } from './capabilities/service-runtime/logging/request-logging.middleware';
import { ServiceRuntimeModule } from './capabilities/service-runtime/service-runtime.module';

@Module({
  imports: [
    LoggerModule.forRootAsync({
      useFactory: () => ({
        pinoHttp: {
          ...buildLoggerOptions(loadConfiguration()),
          autoLogging: { ignore: () => true },
        },
      }),
    }),
    ServiceRuntimeModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(RequestIdentifierMiddleware, RequestLoggingMiddleware)
      .forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
