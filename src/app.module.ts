import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { ServiceRuntimeModule } from './capabilities/service-runtime/service-runtime.module';

const DEFAULT_LOG_LEVEL = 'info';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env['LOG_LEVEL'] ?? DEFAULT_LOG_LEVEL,
        autoLogging: { ignore: () => true },
      },
    }),
    ServiceRuntimeModule,
  ],
})
export class AppModule {}
