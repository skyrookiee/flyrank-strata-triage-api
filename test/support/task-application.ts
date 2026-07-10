import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import { createApplication } from './application';
import type { ApplicationOverrides } from './application';
import { truncateTestDatabase } from './database';
import { DeterministicProviderDouble } from './deterministic-provider-double';
import { ProviderTestingModule } from './provider-testing.module';

export interface TaskApplication {
  readonly app: INestApplication;
  readonly server: Server;
  readonly provider: DeterministicProviderDouble;
}

   
                                                          
  
                                                                             
                                                                             
                   
  
                                                                          
                                                                            
                                                                            
                                                                               
                               
  
                                                                              
                                                                           
              
   
export function registerTaskApplication(overrides: ApplicationOverrides = {}): () => TaskApplication {
  let started: TaskApplication | undefined;

  beforeAll(async () => {
    await truncateTestDatabase();
    const app = await createApplication([ProviderTestingModule], overrides);
    started = {
      app,
      server: app.getHttpServer(),
      provider: app.get(DeterministicProviderDouble),
    };
  });

  afterAll(async () => {
    await started?.app.close();
  });

  return () => {
    if (started === undefined) {
      throw new Error('the task application was not started');
    }
    return started;
  };
}
