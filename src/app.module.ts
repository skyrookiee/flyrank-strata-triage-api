import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { loadConfiguration } from './capabilities/service-runtime/configuration/configuration';
import { ServiceRuntimeModule } from './capabilities/service-runtime/service-runtime.module';

@Module({
  imports: [
    LoggerModule.forRootAsync({
      useFactory: () => ({
        pinoHttp: {
          level: loadConfiguration().process.logLevel,
          autoLogging: { ignore: () => true },
        },
      }),
    }),
    ServiceRuntimeModule,
  ],
})
export class AppModule {}
