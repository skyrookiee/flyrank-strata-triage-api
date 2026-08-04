import { MetricsService } from '../../src/capabilities/service-runtime/metrics/metrics.service';

describe('the measurements of the service', () => {
  it('counts what happened', () => {
    const metrics = new MetricsService();

    metrics.count('strata_reports_drawn_total', 'The reports the service drew.', { kind: 'usage' });
    metrics.count('strata_reports_drawn_total', 'The reports the service drew.', { kind: 'usage' });
    metrics.count('strata_reports_drawn_total', 'The reports the service drew.', { kind: 'operations' });

    const rendered = metrics.render();

    expect(rendered).toContain('strata_reports_drawn_total{kind="usage"} 2');
    expect(rendered).toContain('strata_reports_drawn_total{kind="operations"} 1');
    expect(rendered).toContain('# TYPE strata_reports_drawn_total counter');
  });

  it('says what is true now', () => {
    const metrics = new MetricsService();

    metrics.gauge('strata_report_draw_milliseconds', 'How long the last report took.', 120);

    expect(metrics.render()).toContain('strata_report_draw_milliseconds 120');
  });

  it('names the help of every measurement', () => {
    const metrics = new MetricsService();

    metrics.count('strata_http_requests_total', 'The requests the service answered.');

    expect(metrics.render()).toContain('# HELP strata_http_requests_total The requests the service answered.');
  });

  it('says how long the process has been running', () => {
    const rendered = new MetricsService().render();

    expect(rendered).toContain('# TYPE strata_uptime_seconds gauge');
    expect(rendered).toMatch(/strata_uptime_seconds \d+/);
  });

  it('says how much memory the process holds', () => {
    const rendered = new MetricsService().render();

    for (const name of [
      'strata_gauge_process_resident_memory_bytes',
      'strata_gauge_process_heap_used_bytes',
      'strata_gauge_process_heap_total_bytes',
      'strata_gauge_process_external_memory_bytes',
    ]) {
      expect(rendered).toContain(`# TYPE ${name} gauge`);
      expect(rendered).toMatch(new RegExp(`^${name} \\d+`, 'm'));
    }
  });

  it('writes a measurement with no labels without braces', () => {
    const metrics = new MetricsService();

    metrics.count('strata_jobs_taken_total', 'The work the worker took.');

    expect(metrics.render()).toContain('strata_jobs_taken_total 1');
  });

  it('keeps a quote in a label from breaking the measurement', () => {
    const metrics = new MetricsService();

    metrics.count('strata_http_requests_total', 'The requests.', { route: '/api/v1/"odd"' });

    expect(metrics.render()).toContain('strata_http_requests_total{route="/api/v1/_odd_"} 1');
  });
});
