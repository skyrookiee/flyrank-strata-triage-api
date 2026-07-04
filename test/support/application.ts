import { Test } from '@nestjs/testing';
import type { INestApplication, Type } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import { AppModule } from '../../src/app.module';
import { PROVIDER_PORT } from '../../src/capabilities/ai-triage/provider/provider-port';
import { API_PREFIX } from '../../src/capabilities/service-runtime/service-identity';
import { PROVIDER_DOUBLE } from './provider-testing.module';

   
                                              
  
                                                                             
                                                                             
                                                                              
                      
  
                                                                             
                                                                          
                                                                   
  
                                                                             
                                                                          
                                                                             
                                  
   
export async function createApplication(imports: Type[] = []): Promise<INestApplication> {
  const builder = Test.createTestingModule({ imports: [AppModule, ...imports] });

  builder.overrideProvider(PROVIDER_PORT).useValue(PROVIDER_DOUBLE);

  const testingModule = await builder.compile();
  const app = testingModule.createNestApplication({ bodyParser: false });

  app.setGlobalPrefix(API_PREFIX);
  await app.init();
  app.useLogger(app.get(Logger));

  return app;
}
