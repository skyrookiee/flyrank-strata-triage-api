   
                                   
  
                                                                     
                                                                            
                                                                             
                                                                       
  
                                                                       
                                            
   

export interface MetricLabels {
  readonly [name: string]: string;
}

interface Counter {
  readonly name: string;
  readonly help: string;
  readonly values: Map<string, number>;
}

export class MetricRegistry {
  private readonly counters = new Map<string, Counter>();
  private readonly gauges = new Map<string, Counter>();
  private readonly startedAt = Date.now();

  count(name: string, help: string, labels: MetricLabels = {}): void {
    const counter = this.counterOf(this.counters, name, help);
    const key = labelKey(labels);

    counter.values.set(key, (counter.values.get(key) ?? 0) + 1);
  }

  gauge(name: string, help: string, value: number, labels: MetricLabels = {}): void {
    const gauge = this.counterOf(this.gauges, name, help);

    gauge.values.set(labelKey(labels), value);
  }

  uptimeSeconds(): number {
    return Math.floor((Date.now() - this.startedAt) / 1000);
  }

  render(): string {
    const lines: string[] = [];

    for (const counter of [...this.counters.values(), ...this.gauges.values()]) {
      lines.push(`# HELP ${counter.name} ${counter.help}`);
      lines.push(`# TYPE ${counter.name} ${counter.name.startsWith('strata_gauge') ? 'gauge' : 'counter'}`);

      for (const [key, value] of [...counter.values.entries()].sort(([left], [right]) => left.localeCompare(right))) {
        lines.push(`${counter.name}${key} ${value}`);
      }
    }

    lines.push('# HELP strata_uptime_seconds How long the process has been running.');
    lines.push('# TYPE strata_uptime_seconds gauge');
    lines.push(`strata_uptime_seconds ${this.uptimeSeconds()}`);

    return `${lines.join('\n')}\n`;
  }

  private counterOf(counters: Map<string, Counter>, name: string, help: string): Counter {
    const existing = counters.get(name);

    if (existing !== undefined) {
      return existing;
    }

    const counter: Counter = { name, help, values: new Map<string, number>() };

    counters.set(name, counter);

    return counter;
  }
}

function labelKey(labels: MetricLabels): string {
  const names = Object.keys(labels).sort();

  if (names.length === 0) {
    return '';
  }

  const parts = names.map((name) => `${name}="${(labels[name] ?? '').replace(/["\\]/g, '_')}"`);

  return `{${parts.join(',')}}`;
}
