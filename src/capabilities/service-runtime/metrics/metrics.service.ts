import { Injectable } from '@nestjs/common';
import { MetricRegistry } from './metric-registry';

   
                                   
  
                                                                        
                                                                           
                                                            
   
@Injectable()
export class MetricsService {
  private readonly registry = new MetricRegistry();

  count(name: string, help: string, labels: MetricRegistry extends never ? never : Record<string, string> = {}): void {
    this.registry.count(name, help, labels);
  }

  gauge(name: string, help: string, value: number, labels: Record<string, string> = {}): void {
    this.registry.gauge(name, help, value, labels);
  }

     
                                                                         
                                                                  
    
                                                                        
                                                                             
     
  render(): string {
    const usage = process.memoryUsage();

    this.registry.gauge('strata_gauge_process_resident_memory_bytes', 'The resident memory of the process.', usage.rss);
    this.registry.gauge('strata_gauge_process_heap_used_bytes', 'The used heap of the process.', usage.heapUsed);
    this.registry.gauge('strata_gauge_process_heap_total_bytes', 'The total heap of the process.', usage.heapTotal);
    this.registry.gauge(
      'strata_gauge_process_external_memory_bytes',
      'The external memory of the process.',
      usage.external,
    );

    return this.registry.render();
  }
}
