import { Module } from '@nestjs/common';
import { ConnectionModule } from '../../service-runtime/connection/connection.module';
import { AttemptStore } from './attempt-store';

@Module({
  imports: [ConnectionModule],
  providers: [AttemptStore],
  exports: [AttemptStore],
})
export class AttemptModule {}
