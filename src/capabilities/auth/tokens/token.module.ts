import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { CONFIGURATION, ConfigurationModule } from '../../service-runtime/configuration/configuration.module';
import type { ServiceConfiguration } from '../../service-runtime/configuration/configuration';
import { SIGNING_ALGORITHM, TokenService } from './token.service';

@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigurationModule],
      inject: [CONFIGURATION],
      useFactory: (configuration: ServiceConfiguration) => ({
        secret: configuration.authentication.jwtSecret,
        signOptions: { algorithm: SIGNING_ALGORITHM },
      }),
    }),
    ConfigurationModule,
  ],
  providers: [TokenService],
  exports: [TokenService],
})
export class TokenModule {}
