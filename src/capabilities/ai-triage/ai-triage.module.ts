import { Module } from '@nestjs/common';
import { ProviderAdapter } from './provider/provider-adapter';
import { PROVIDER_PORT } from './provider/provider-port';
import { PROMPT_ASSET, loadPromptAsset } from './prompt/prompt-asset';
import { ConfigurationModule, CONFIGURATION } from '../service-runtime/configuration/configuration.module';
import type { ServiceConfiguration } from '../service-runtime/configuration/configuration';

@Module({
  imports: [ConfigurationModule],
  providers: [
    {
      provide: PROVIDER_PORT,
      useFactory: (configuration: ServiceConfiguration) => new ProviderAdapter(configuration),
      inject: [CONFIGURATION],
    },
    {
      provide: PROMPT_ASSET,
      useFactory: () => loadPromptAsset(),
    },
  ],
  exports: [PROVIDER_PORT, PROMPT_ASSET],
})
export class AiTriageModule {}
