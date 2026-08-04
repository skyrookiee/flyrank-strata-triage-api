import {
  DEFAULT_REPORT_DATASET_SIZE,
  MAXIMUM_REPORT_DATASET_SIZE,
  readReportTaskCount,
} from '../../src/seed/report-count';

describe('the count the report seed is asked for', () => {
  it('uses the demonstration size when nothing is asked for', () => {
    expect(readReportTaskCount([])).toBe(DEFAULT_REPORT_DATASET_SIZE);
    expect(readReportTaskCount(['--something-else'])).toBe(DEFAULT_REPORT_DATASET_SIZE);
  });

  it('reads the count after --tasks', () => {
    expect(readReportTaskCount(['--tasks', '5000'])).toBe(5000);
  });

  it('refuses a missing, fractional, zero or oversized count', () => {
    expect(() => readReportTaskCount(['--tasks'])).toThrow('needs a count');
    expect(() => readReportTaskCount(['--tasks', '12.5'])).toThrow('whole number');
    expect(() => readReportTaskCount(['--tasks', '0'])).toThrow('whole number');
    expect(() => readReportTaskCount(['--tasks', String(MAXIMUM_REPORT_DATASET_SIZE + 1)])).toThrow('whole number');
  });
});
