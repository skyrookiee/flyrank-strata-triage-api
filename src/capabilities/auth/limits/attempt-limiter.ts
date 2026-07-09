import { WindowCounter } from '../../service-runtime/limits/window-counter';

export interface AttemptDecision {
  readonly allowed: boolean;
  readonly retryAfterMs: number;
}

   
                                                          
  
                                                                              
                                                                              
                                                                
  
                                                                               
                                                                  
  
                                                                         
                                                               
   
export class AttemptLimiter {
  private readonly counter: WindowCounter;

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {
    this.counter = new WindowCounter(windowMs);
  }

  trackedAddresses(): number {
    return this.counter.trackedKeys();
  }

  check(address: string, now: number): AttemptDecision {
    const failures = this.counter.moments(address, now);

    if (failures.length >= this.limit) {
      const oldest = failures[0] as number;

      return { allowed: false, retryAfterMs: Math.max(0, this.windowMs - (now - oldest)) };
    }

    return { allowed: true, retryAfterMs: 0 };
  }

  recordFailure(address: string, now: number): void {
    this.counter.record(address, now);
  }

  clear(address: string): void {
    this.counter.forget(address);
  }
}
