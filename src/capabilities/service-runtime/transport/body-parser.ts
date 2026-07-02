import { json, raw, urlencoded } from 'express';
import type { RequestHandler } from 'express';
import type { ServiceConfiguration } from '../configuration/configuration';

   
                                                                   
  
                                                                    
                                                                           
                                                                            
                                                                          
                    
  
                                                                            
                                                                              
                                                                              
                                                                          
                            
   
export function buildBodyParsers(configuration: ServiceConfiguration): RequestHandler[] {
  const limit = configuration.transport.maxRequestBodyBytes;

  return [json({ limit }), urlencoded({ limit, extended: true }), raw({ limit, type: () => true })];
}
