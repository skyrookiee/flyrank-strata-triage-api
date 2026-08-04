import { SetMetadata } from '@nestjs/common';
import type { ServiceConfiguration } from '../configuration/configuration';

export const PUBLIC_ROUTE_METADATA = 'strata:public-route';

export type PublicRoutePredicate = (configuration: ServiceConfiguration) => boolean;

   
                                    
  
                                                                         
                                                                            
                                                                      
                                                                  
   
export const PublicRoute = (predicate?: PublicRoutePredicate) => SetMetadata(PUBLIC_ROUTE_METADATA, predicate ?? true);
