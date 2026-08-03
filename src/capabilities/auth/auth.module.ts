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
import { PublicInfoController } from './public-info.controller';
import { ProtectedProfileController } from './protected-profile.controller';
import { AttemptLimiter } from './limits/attempt-limiter';
import { LoginHandler } from './login/login.handler';
import { LoginController } from './login.controller';
import { LogoutController } from './logout.controller';
import { LogoutAllHandler } from './logout/logout-all.handler';
import { LogoutHandler } from './logout/logout.handler';
import { PasswordService } from './password/password.service';
import { RefreshHandler } from './refresh/refresh.handler';
import { RefreshController } from './refresh.controller';
import { RegistrationController } from './registration.controller';
import { RefreshTokenRepository } from './tokens/refresh-token.repository';
import { RefreshTokenService } from './tokens/refresh-token.service';
import { TokenModule } from './tokens/token.module';

registerManagedEntity(Account);

@Module({
  imports: [CqrsModule, ConnectionModule, ConfigurationModule, ServiceRuntimeModule, TokenModule],
  controllers: [
    RegistrationController,
    LoginController,
    CurrentAccountController,
    PublicInfoController,
    ProtectedProfileController,
    RefreshController,
    LogoutController,
  ],
  providers: [
    UserRepository,
    PasswordService,
    {
      provide: AttemptLimiter,
      useFactory: (configuration: ServiceConfiguration) =>
        new AttemptLimiter(
          configuration.authentication.maxFailedAttempts,
          configuration.authentication.failedAttemptWindowSeconds * 1000,
          configuration.authentication.maxFailedAttemptsPerIp ?? 50,
        ),
      inject: [CONFIGURATION],
    },
    RegisterAccountHandler,
    LoginHandler,
    CurrentAccountHandler,
    RefreshTokenRepository,
    RefreshTokenService,
    RefreshHandler,
    LogoutHandler,
    LogoutAllHandler,
    { provide: APP_GUARD, useClass: AuthenticationGuard },
  ],
  exports: [UserRepository, PasswordService],
})
export class AuthModule {}
