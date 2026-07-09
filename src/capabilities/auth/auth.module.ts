import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { CqrsModule } from '@nestjs/cqrs';
import { ConnectionModule } from '../service-runtime/connection/connection.module';
import { registerManagedEntity } from '../service-runtime/connection/managed-entities';
import { CONFIGURATION, ConfigurationModule } from '../service-runtime/configuration/configuration.module';
import type { ServiceConfiguration } from '../service-runtime/configuration/configuration';
import { ServiceRuntimeModule } from '../service-runtime/service-runtime.module';
import { Account } from './accounts/account.entity';
import { RegisterAccountHandler } from './accounts/registration.handler';
import { UserRepository } from './accounts/user.repository';
import { AuthenticationGuard } from './authentication/authentication.guard';
import { CurrentAccountHandler } from './authentication/current-account.handler';
import { CurrentAccountController } from './current-account.controller';
import { AttemptLimiter } from './limits/attempt-limiter';
import { LoginHandler } from './login/login.handler';
import { LoginController } from './login.controller';
import { PasswordService } from './password/password.service';
import { RegistrationController } from './registration.controller';
import { TokenModule } from './tokens/token.module';

registerManagedEntity(Account);

@Module({
  imports: [CqrsModule, ConnectionModule, ConfigurationModule, ServiceRuntimeModule, TokenModule],
  controllers: [RegistrationController, LoginController, CurrentAccountController],
  providers: [
    UserRepository,
    PasswordService,
    {
      provide: AttemptLimiter,
      useFactory: (configuration: ServiceConfiguration) =>
        new AttemptLimiter(
          configuration.authentication.maxFailedAttempts,
          configuration.authentication.failedAttemptWindowSeconds * 1000,
        ),
      inject: [CONFIGURATION],
    },
    RegisterAccountHandler,
    LoginHandler,
    CurrentAccountHandler,
    { provide: APP_GUARD, useClass: AuthenticationGuard },
  ],
  exports: [UserRepository, PasswordService],
})
export class AuthModule {}
