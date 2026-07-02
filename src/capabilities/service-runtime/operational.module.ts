import { Module } from '@nestjs/common';
import { LivenessController } from './liveness.controller';
import { RootDescriptionController } from './root-description.controller';
import { ServiceRuntimeModule } from './service-runtime.module';

@Module({
  imports: [ServiceRuntimeModule],
  controllers: [RootDescriptionController, LivenessController],
})
export class OperationalModule {}
