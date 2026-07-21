import 'reflect-metadata';
import { Logger } from 'nestjs-pino';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import {
  ConfigurationError,
  formatConfigurationFailures,
  loadConfiguration,
} from './capabilities/service-runtime/configuration/configuration';

   
                             
  
                                                                        
                                                                          
                                                                     
                                       
  
                                                                           
                                                                        
                                                                     
   
export async function bootstrapWorker(): Promise<void> {
  try {
    loadConfiguration();
  } catch (error) {
    if (error instanceof ConfigurationError) {
      process.stderr.write(`strata: the configuration is invalid\n${formatConfigurationFailures(error.failures)}\n`);
      process.exit(1);
    }

    throw error;
  }

  const application = await NestFactory.createApplicationContext(AppModule, { bufferLogs: true });

  application.useLogger(application.get(Logger));
  application.enableShutdownHooks(['SIGTERM', 'SIGINT'], { useProcessExit: true });

  process.stderr.write('strata: the worker is taking the work\n');
}

if (require.main === module) {
  void bootstrapWorker();
}
