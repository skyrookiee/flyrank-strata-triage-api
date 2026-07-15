import { Injectable } from '@nestjs/common';
import { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { Reflector } from '@nestjs/core';
import { UserRepository } from '../accounts/user.repository';
import { PUBLIC_ROUTE_METADATA } from '../../service-runtime/errors/public-route.decorator';
import { UnauthorizedError } from '../../service-runtime/errors/service-error';
import { TokenService } from '../tokens/token.service';
import { isAccountIdentifier } from '../accounts/account-identifier';
import { CALLER_IDENTITY } from '../../service-runtime/caller/caller-identity';
import { identityOf } from '../accounts/account-identity';

const BEARER_CREDENTIAL = /^Bearer (\S+)$/i;

   
                                        
  
                                                                             
                                                                          
                                                                       
                                  
  
                                                                          
                                                                            
                                                                             
                                                                              
                
   
@Injectable()
export class AuthenticationGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly accounts: UserRepository,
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

    const account = await this.accounts.findById(claims.sub);

    if (account === null) {
      throw new UnauthorizedError();
    }

    request[CALLER_IDENTITY] = identityOf(account);

    return true;
  }

  private isPublic(context: ExecutionContext): boolean {
    return (
      this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE_METADATA, [context.getHandler(), context.getClass()]) ===
      true
    );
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
