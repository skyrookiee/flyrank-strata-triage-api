import { createHash } from 'node:crypto';
import type { ReportKind } from './report';

   
                                            
  
                                                                          
                                                                         
                                                                         
                                                                   
   
export function reportParamsHash(kind: ReportKind, from: Date, to: Date): string {
  return createHash('sha256').update(`${kind}|${from.toISOString()}|${to.toISOString()}`).digest('hex').slice(0, 32);
}
