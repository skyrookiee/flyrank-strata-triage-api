import { Module } from '@nestjs/common';
import { loadConfiguration } from './configuration';
import type { ServiceConfiguration } from './configuration';
import { AI_SETTINGS, toAiSettings } from './ai-settings';

export const CONFIGURATION = Symbol('CONFIGURATION');

@Module({
  providers: [
    { provide: CONFIGURATION, useFactory: () => loadConfiguration() },
    {
      provide: AI_SETTINGS,
      useFactory: (configuration: ServiceConfiguration) => toAiSettings(configuration),
      inject: [CONFIGURATION],
    },
  ],
  exports: [CONFIGURATION, AI_SETTINGS],
})
export class ConfigurationModule {}

export type { ServiceConfiguration };
