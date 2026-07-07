import { setTimeout as delay } from 'node:timers/promises';
import type {
  ProviderPort,
  ProviderRequest,
  ProviderResult,
} from '../../src/capabilities/ai-triage/provider/provider-port';

   
                             
  
                                                                              
                                                                            
                                                                            
                                                                            
                                                                   
                                                                             
                                                                         
                                       
   
export class InstrumentedProvider implements ProviderPort {
  private readonly inner: ProviderPort;
  private readonly waiters: { count: number; resolve: () => void }[] = [];
  private readonly held: (() => void)[] = [];
  private inFlight = 0;
  private highWaterMark = 0;
  private callCount = 0;
  private released = false;

  constructor(inner: ProviderPort) {
    this.inner = inner;
  }

  get inFlightCount(): number {
    return this.inFlight;
  }

  get peak(): number {
    return this.highWaterMark;
  }

  get calls(): number {
    return this.callCount;
  }

  async complete(request: ProviderRequest): Promise<ProviderResult> {
    this.callCount += 1;
    this.inFlight += 1;
    this.highWaterMark = Math.max(this.highWaterMark, this.inFlight);
    this.signal(this.inFlight);

    await this.hold();

    try {
      return await this.inner.complete(request);
    } finally {
      this.inFlight -= 1;
    }
  }

  release(): void {
    this.released = true;

    for (const release of this.held.splice(0)) {
      release();
    }
  }

  async whenInFlight(count: number, timeoutMs = 10_000): Promise<void> {
    if (this.inFlight >= count) {
      return;
    }

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(
          new Error(
            `the provider was never asked for ${count} concurrent calls; the observed count was ${this.inFlight}`,
          ),
        );
      }, timeoutMs);

      this.waiters.push({
        count,
        resolve: () => {
          clearTimeout(timer);
          resolve();
        },
      });
    });
  }

     
                                                              
    
                                                                              
                                                                           
                                                                           
                                                                  
     
  async settle(holdMs = 100, timeoutMs = 5_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    let steady = 0;
    let last = this.inFlight;

    while (Date.now() < deadline) {
      await delay(25);

      if (this.inFlight === last) {
        steady += 1;

        if (steady * 25 >= holdMs) {
          return;
        }

        continue;
      }

      steady = 0;
      last = this.inFlight;
    }
  }

  private signal(count: number): void {
    for (const waiter of [...this.waiters]) {
      if (count >= waiter.count) {
        this.waiters.splice(this.waiters.indexOf(waiter), 1);
        waiter.resolve();
      }
    }
  }

  private hold(): Promise<void> {
    if (this.released) {
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      this.held.push(resolve);
    });
  }
}
