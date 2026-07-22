import { toCsv } from '../../src/capabilities/task-management/reporting/report-csv';
import type { ReportEntry } from '../../src/capabilities/task-management/reporting/report-data';

const ENTRY: ReportEntry = {
  id: '0d2f6a1c-1111-2222-3333-444455556666',
  status: 'success',
  category: 'bug',
  model: 'a-model',
  createdAt: new Date('2026-10-20T12:00:00.000Z'),
  inputTokens: 120,
  outputTokens: 30,
  durationMs: 1500,
};

describe('the table of values of a report', () => {
  it('names the columns of the table', () => {
    expect(toCsv([])).toBe('ref,when,status,category,model,tokens_in,tokens_out,duration_ms');
  });

  it('writes one line for every attempt', () => {
    const table = toCsv([ENTRY, { ...ENTRY, id: 'a0000000-0000-4000-8000-000000000002' }]);

    expect(table.split('\n')).toHaveLength(3);
    expect(table).toContain(
      '0d2f6a1c-1111-2222-3333-444455556666,2026-10-20T12:00:00.000Z,success,bug,a-model,120,30,1500',
    );
  });

  it('leaves a value the attempt does not have empty', () => {
    const table = toCsv([{ ...ENTRY, category: null, inputTokens: null, outputTokens: null, durationMs: null }]);

    expect(table.split('\n')[1]).toBe(
      '0d2f6a1c-1111-2222-3333-444455556666,2026-10-20T12:00:00.000Z,success,,a-model,,,',
    );
  });

  it('quotes a value that holds a comma', () => {
    const table = toCsv([{ ...ENTRY, model: 'a, model' }]);

    expect(table).toContain('"a, model"');
  });

  it('doubles the quote inside a value', () => {
    const table = toCsv([{ ...ENTRY, model: 'the "best" model' }]);

    expect(table).toContain('"the ""best"" model"');
  });
});
