import {
  MAXIMUM_REPORT_CATEGORIES,
  MAXIMUM_REPORT_ENTRIES,
  buildReportAggregateStatement,
} from '../../src/capabilities/task-management/reporting/report-statements';

const FROM = new Date('2026-10-01T00:00:00.000Z');
const TO = new Date('2026-10-25T00:00:00.000Z');

describe('the report aggregate statement', () => {
  it('reads the whole report in one statement', () => {
    const statement = buildReportAggregateStatement('an-owner', FROM, TO);

    expect(statement.sql.startsWith('WITH ')).toBe(true);
    expect(statement.sql).not.toContain(';');
  });

  it('scopes the rows to the account and to the window', () => {
    const statement = buildReportAggregateStatement('an-owner', FROM, TO);

    expect(statement.sql).toContain('t.owner_id = $1');
    expect(statement.sql).toContain('a.created_at >= $2');
    expect(statement.sql).toContain('a.created_at < $3');
    expect(statement.parameters[0]).toBe('an-owner');
    expect(statement.parameters[1]).toBe(FROM);
    expect(statement.parameters[2]).toBe(TO);
  });

  it('takes the busiest categories and the most recent attempts', () => {
    const statement = buildReportAggregateStatement('an-owner', FROM, TO);

    expect(MAXIMUM_REPORT_CATEGORIES).toBe(5);
    expect(MAXIMUM_REPORT_ENTRIES).toBe(200);
    expect(statement.parameters[3]).toBe(MAXIMUM_REPORT_CATEGORIES);
    expect(statement.parameters[4]).toBe(MAXIMUM_REPORT_ENTRIES);
    expect(statement.sql).toContain('ORDER BY attempts DESC');
    expect(statement.sql).toContain('ORDER BY a.created_at DESC');
  });

  it('counts the same outcomes the usage aggregate counts', () => {
    const statement = buildReportAggregateStatement('an-owner', FROM, TO);

    expect(statement.sql).toContain("status = 'success'");
    expect(statement.sql).toContain("status = 'repaired'");
    expect(statement.sql).toContain("status = 'failed'");
    expect(statement.sql).toContain('percentile_disc(0.95)');
  });
});
