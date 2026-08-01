import { Controller, Get, Header, OnModuleInit } from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { PublicRoute } from '../errors/public-route.decorator';
import { RouteCatalog } from '../route-catalog';
import { OPS_PAGE } from './ops-page';

   
                                                                             
  
                                                                             
                                                                             
                                                                         
   
@ApiTags('operations')
@Controller('ops')
export class OpsController implements OnModuleInit {
  constructor(private readonly catalog: RouteCatalog) {}

  onModuleInit(): void {
    this.catalog.register('GET', '/ops');
  }

  @PublicRoute()
  @ApiOperation({ summary: 'The operations page.' })
  @ApiProduces('text/html')
  @Header('content-type', 'text/html; charset=utf-8')
  @Get()
  page(): string {
    return OPS_PAGE;
  }
}
