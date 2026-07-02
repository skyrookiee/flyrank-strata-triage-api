import { Module } from '@nestjs/common';
import { LivenessController } from './liveness.controller';
import { PersistenceModule } from './persistence/persistence.module';
import { ReadinessController } from './readiness.controller';
import { RootDescriptionController } from './root-description.controller';
import { ServiceRuntimeModule } from './service-runtime.module';

@Module({
  imports: [ServiceRuntimeModule, PersistenceModule],
  controllers: [RootDescriptionController, LivenessController, ReadinessController],
})
export class OperationalModule {}
