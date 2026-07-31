import { Controller, Get, OnModuleInit } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiResponses } from '../service-runtime/openapi/api-responses.decorator';
import { PUBLIC_ERROR_CODES, responses } from '../service-runtime/openapi/error-schemas';
import { PublicRoute } from '../service-runtime/errors/public-route.decorator';
import { RouteCatalog } from '../service-runtime/route-catalog';

export interface PublicInfoResponse {
  readonly message: string;
}

   
                                      
  
                                                                             
                                                                            
                                                                             
                                                                           
   
@ApiTags('authentication')
@Controller('public')
export class PublicInfoController implements OnModuleInit {
  constructor(private readonly catalog: RouteCatalog) {}

  onModuleInit(): void {
    this.catalog.register('GET', '/public/info');
  }

  @PublicRoute()
  @ApiOperation({ summary: 'A public message that needs no credential.' })
  @ApiResponses(responses({ status: 200, description: 'The public message.' }, PUBLIC_ERROR_CODES))
  @Get('info')
  info(): PublicInfoResponse {
    return { message: 'The Strata API is public here. Sign in to use the protected routes.' };
  }
}
