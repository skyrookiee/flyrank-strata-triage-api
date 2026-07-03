import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { ConnectionModule } from '../service-runtime/connection/connection.module';
import { registerManagedEntity } from '../service-runtime/connection/managed-entities';
import { ServiceRuntimeModule } from '../service-runtime/service-runtime.module';
import { Account } from './accounts/account.entity';
import { RegisterAccountHandler } from './accounts/registration.handler';
import { UserRepository } from './accounts/user.repository';
import { LoginHandler } from './login/login.handler';
import { PasswordService } from './password/password.service';
import { LoginController } from './login.controller';
import { RegistrationController } from './registration.controller';
import { TokenModule } from './tokens/token.module';

registerManagedEntity(Account);

@Module({
  imports: [CqrsModule, ConnectionModule, ServiceRuntimeModule, TokenModule],
  controllers: [RegistrationController, LoginController],
  providers: [UserRepository, PasswordService, RegisterAccountHandler, LoginHandler],
  exports: [UserRepository, PasswordService],
})
export class AuthModule {}
