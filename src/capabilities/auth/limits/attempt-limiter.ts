import { WindowCounter } from '../../service-runtime/limits/window-counter';

export interface AttemptDecision {
  readonly allowed: boolean;
  readonly retryAfterMs: number;
}

   
                                                          
  
                                                                              
                                                                              
                                                                
  
                                                                           
                                                                            
                                                                   
  
                                                                               
                                                                              
                                                                             
                                                   
  
                                                                         
                                                                               
           
   
export class AttemptLimiter {
  private readonly accounts: WindowCounter;
  private readonly addresses: WindowCounter;

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly ipLimit = Number.MAX_SAFE_INTEGER,
    maximumKeys = 10_000,
  ) {
    this.accounts = new WindowCounter(windowMs, maximumKeys);
    this.addresses = new WindowCounter(windowMs, maximumKeys);
  }

  trackedAddresses(): number {
    return this.accounts.trackedKeys();
  }

  trackedIps(): number {
    return this.addresses.trackedKeys();
  }

  check(address: string, now: number, ip?: string): AttemptDecision {
    const account = this.decisionFor(this.accounts.moments(address, now), this.limit, now);
    const network =
      ip === undefined
        ? { allowed: true, retryAfterMs: 0 }
        : this.decisionFor(this.addresses.moments(ip, now), this.ipLimit, now);

    return {
      allowed: account.allowed && network.allowed,
      retryAfterMs: Math.max(account.retryAfterMs, network.retryAfterMs),
    };
  }

  recordFailure(address: string, now: number, ip?: string): void {
    this.accounts.record(address, now);

    if (ip !== undefined) {
      this.addresses.record(ip, now);
    }
  }

  clear(address: string): void {
    this.accounts.forget(address);
  }

  private decisionFor(failures: readonly number[], limit: number, now: number): AttemptDecision {
    if (failures.length >= limit) {
      const oldest = failures[0] as number;

      return { allowed: false, retryAfterMs: Math.max(0, this.windowMs - (now - oldest)) };
    }

    return { allowed: true, retryAfterMs: 0 };
  }
}
