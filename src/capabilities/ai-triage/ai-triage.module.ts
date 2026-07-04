import { Module } from '@nestjs/common';
import { ClassificationOperation } from './classification/classification-operation';
import { ProviderAdapter } from './provider/provider-adapter';
import { PROVIDER_PORT } from './provider/provider-port';
import type { ProviderPort } from './provider/provider-port';
import { PROMPT_ASSET, loadPromptAsset } from './prompt/prompt-asset';
import type { PromptAsset } from './prompt/prompt-asset';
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
    {
      provide: ClassificationOperation,
      useFactory: (provider: ProviderPort, asset: PromptAsset, configuration: ServiceConfiguration) =>
        new ClassificationOperation(provider, asset, configuration),
      inject: [PROVIDER_PORT, PROMPT_ASSET, CONFIGURATION],
    },
  ],
  exports: [PROVIDER_PORT, PROMPT_ASSET, ClassificationOperation],
})
export class AiTriageModule {}
