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
    return this.registry.render();
  }
}
