import { Inject, Injectable } from '@nestjs/common';
import { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { Reflector } from '@nestjs/core';
import { UserRepository } from '../accounts/user.repository';
import { CONFIGURATION } from '../../service-runtime/configuration/configuration.module';
import type { ServiceConfiguration } from '../../service-runtime/configuration/configuration';
import { PUBLIC_ROUTE_METADATA } from '../../service-runtime/errors/public-route.decorator';
import type { PublicRoutePredicate } from '../../service-runtime/errors/public-route.decorator';
import { UnauthorizedError } from '../../service-runtime/errors/service-error';
import { TokenService } from '../tokens/token.service';
import { isAccountIdentifier } from '../accounts/account-identifier';
import { CALLER_IDENTITY } from '../../service-runtime/caller/caller-identity';

const BEARER_CREDENTIAL = /^Bearer (\S+)$/i;

   
                                        
  
                                                                             
                                                                          
                                                                       
                                  
  
                                                                          
                                                                            
                                                                             
                                                                              
                
   
@Injectable()
export class AuthenticationGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly accounts: UserRepository,
    @Inject(CONFIGURATION) private readonly configuration: ServiceConfiguration,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.isPublic(context)) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const token = this.readCredential(request);
    const claims = this.tokens.verify(token);

    if (claims === null || !isAccountIdentifier(claims.sub)) {
      throw new UnauthorizedError();
    }

    const identity = await this.accounts.findIdentityById(claims.sub);

    if (identity === null) {
      throw new UnauthorizedError();
    }

    request[CALLER_IDENTITY] = identity;

    return true;
  }

  private isPublic(context: ExecutionContext): boolean {
    const marker = this.reflector.getAllAndOverride<boolean | PublicRoutePredicate>(PUBLIC_ROUTE_METADATA, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (marker === true) {
      return true;
    }

    return typeof marker === 'function' ? marker(this.configuration) : false;
  }

     
                                      
    
                                                                           
                                                                            
                          
     
  private readCredential(request: Request): string {
    const header = request.headers.authorization;

    if (header === undefined) {
      throw new UnauthorizedError();
    }

    const match = BEARER_CREDENTIAL.exec(header);

    if (match === null) {
      throw new UnauthorizedError();
    }

    return match[1] as string;
  }
}
