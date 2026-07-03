import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { ConnectionModule } from '../service-runtime/connection/connection.module';
import { registerManagedEntity } from '../service-runtime/connection/managed-entities';
import { ServiceRuntimeModule } from '../service-runtime/service-runtime.module';
import { Account } from './accounts/account.entity';
import { RegisterAccountHandler } from './accounts/registration.handler';
import { UserRepository } from './accounts/user.repository';
import { PasswordService } from './password/password.service';
import { RegistrationController } from './registration.controller';

registerManagedEntity(Account);

@Module({
  imports: [CqrsModule, ConnectionModule, ServiceRuntimeModule],
  controllers: [RegistrationController],
  providers: [UserRepository, PasswordService, RegisterAccountHandler],
  exports: [UserRepository, PasswordService],
})
export class AuthModule {}
