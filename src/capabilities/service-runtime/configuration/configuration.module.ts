import { Module } from '@nestjs/common';
import { loadConfiguration } from './configuration';
import type { ServiceConfiguration } from './configuration';

export const CONFIGURATION = Symbol('CONFIGURATION');

@Module({
  providers: [{ provide: CONFIGURATION, useFactory: () => loadConfiguration() }],
  exports: [CONFIGURATION],
})
export class ConfigurationModule {}

export type { ServiceConfiguration };
