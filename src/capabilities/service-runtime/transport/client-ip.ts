import type { Request } from 'express';

   
                                                     
  
                                                                            
                                                                             
                                                                             
                      
   
export function clientIp(request: Request): string {
  const address = request.ip ?? request.socket?.remoteAddress;

  return address === undefined || address.length === 0 ? 'unknown' : address;
}
