import type { Report } from './report';

   
                                                          
  
                                                                           
                                                                            
   
export function reportFileName(report: Report): string {
  return `strata-${report.kind}-${report.day}-${report.id.slice(0, 6)}.pdf`;
}
