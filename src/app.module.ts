import { MiddlewareConsumer, Module, RequestMethod } from '@nestjs/common';
import type { NestModule } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { LoggerModule } from 'nestjs-pino';
import { AiTriageModule } from './capabilities/ai-triage/ai-triage.module';
import { AuthModule } from './capabilities/auth/auth.module';
import { ConnectionModule } from './capabilities/service-runtime/connection/connection.module';
import { loadConfiguration } from './capabilities/service-runtime/configuration/configuration';
import { buildLoggerOptions } from './capabilities/service-runtime/logging/logging-options';
import { RequestIdentifierMiddleware } from './capabilities/service-runtime/logging/request-identifier.middleware';
import { RequestLoggingMiddleware } from './capabilities/service-runtime/logging/request-logging.middleware';
import { OperationalModule } from './capabilities/service-runtime/operational.module';
import { ServiceRuntimeModule } from './capabilities/service-runtime/service-runtime.module';
import { BodySizeMiddleware } from './capabilities/service-runtime/transport/body-size.middleware';
import { buildBodyParsers } from './capabilities/service-runtime/transport/body-parser';
import { CrossOriginMiddleware } from './capabilities/service-runtime/transport/cross-origin.middleware';
import { HardeningHeadersMiddleware } from './capabilities/service-runtime/transport/hardening-headers.middleware';
import { TaskManagementModule } from './capabilities/task-management/task-management.module';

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
    CqrsModule.forRoot(),
    ServiceRuntimeModule,
    OperationalModule,
    AiTriageModule,
    ConnectionModule,
    AuthModule,
    TaskManagementModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(
        RequestIdentifierMiddleware,
        RequestLoggingMiddleware,
        HardeningHeadersMiddleware,
        CrossOriginMiddleware,
        BodySizeMiddleware,
      )
      .forRoutes({ path: '*', method: RequestMethod.ALL });

    consumer.apply(...buildBodyParsers(loadConfiguration())).forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
