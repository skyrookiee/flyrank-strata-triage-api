import { Module } from '@nestjs/common';
import { ConnectionModule } from './connection/connection.module';
import { LivenessController } from './liveness.controller';
import { OpsController } from './ops/ops.controller';
import { ReadinessController } from './readiness.controller';
import { RootDescriptionController } from './root-description.controller';
import { ServiceRuntimeModule } from './service-runtime.module';

@Module({
  imports: [ServiceRuntimeModule, ConnectionModule],
  controllers: [RootDescriptionController, LivenessController, ReadinessController, OpsController],
})
export class OperationalModule {}
