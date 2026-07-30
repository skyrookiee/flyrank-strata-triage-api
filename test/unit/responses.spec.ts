import { toJobPageResponse, toJobResponse } from '../../src/capabilities/task-management/jobs/job-response';
import {
  scheduleLocation,
  toScheduleFireResponse,
  toScheduleResponse,
} from '../../src/capabilities/task-management/jobs/schedule-response';
import {
  toReportPageResponse,
  toReportResponse,
} from '../../src/capabilities/task-management/reporting/report-response';
import { reportFileName } from '../../src/capabilities/task-management/reporting/report-file-name';
import type { Job } from '../../src/capabilities/task-management/jobs/job';
import type { Report } from '../../src/capabilities/task-management/reporting/report';

const REPORT: Report = {
  id: '0d2f6a1c-1111-2222-3333-444455556666',
  ownerId: '11111111-2222-3333-4444-555555555555',
  kind: 'usage',
  day: '2026-10-20',
  periodFrom: new Date('2026-09-20T00:00:00.000Z'),
  periodTo: new Date('2026-10-21T00:00:00.000Z'),
  expiresAt: new Date('2027-01-19T00:00:00.000Z'),
  paramsHash: 'a1b2c3d4',
  forced: false,
  filePath: '/var/lib/postgresql/data/strata-reports/0d2f6a1c-1111-2222-3333-444455556666.pdf',
  byteSize: 4096,
  state: 'ready',
  failureReason: null,
  createdAt: new Date('2026-10-20T12:00:00.000Z'),
};

const JOB: Job = {
  id: '6b2f0f3e-1a2b-4c3d-8e4f-5a6b7c8d9e0f',
  ownerId: REPORT.ownerId,
  name: 'report',
  payload: { kind: 'usage', force: false },
  state: 'done',
  attempts: 1,
  maxAttempts: 3,
  availableAt: new Date('2026-10-20T12:00:00.000Z'),
  result: { reportId: REPORT.id },
  failureReason: null,
  createdAt: new Date('2026-10-20T12:00:00.000Z'),
  startedAt: new Date('2026-10-20T12:00:01.000Z'),
  completedAt: new Date('2026-10-20T12:00:03.000Z'),
  steps: [],
};

describe('the page of reports', () => {
  it('carries the reports of the page and the size of the page', () => {
    const page = toReportPageResponse({
      items: [REPORT],
      page: 2,
      pageSize: 20,
      total: 41,
      totalPages: 3,
    });

    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.id).toBe(REPORT.id);
    expect(page.page).toBe(2);
    expect(page.pageSize).toBe(20);
    expect(page.total).toBe(41);
    expect(page.totalPages).toBe(3);
  });

  it('carries the link the document of the report is served from', () => {
    expect(toReportResponse(REPORT).file).toBe(`/api/v1/reports/${REPORT.id}/file`);
  });

  it('names the document the way a person would name it', () => {
    expect(reportFileName(REPORT)).toBe('strata-usage-2026-10-20-0d2f6a.pdf');
  });
});

describe('the page of work', () => {
  it('carries the work of the page and the size of the page', () => {
    const page = toJobPageResponse({ items: [JOB], page: 1, pageSize: 20, total: 1, totalPages: 1 });

    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.id).toBe(JOB.id);
    expect(page.items[0]?.reportId).toBe(REPORT.id);
    expect(page.total).toBe(1);
  });

  it('carries the failure of the work that failed', () => {
    const failed = toJobResponse({ ...JOB, state: 'failed', result: null, failureReason: 'the draw failed' });

    expect(failed.failureReason).toBe('the draw failed');
    expect(failed.reportId).toBeNull();
  });
});

describe('the schedule', () => {
  it('says how long the work waited before it was taken', () => {
    const job = toJobResponse({
      ...JOB,
      createdAt: new Date('2026-10-20T12:00:00.000Z'),
      startedAt: new Date('2026-10-20T12:00:02.500Z'),
    });

    expect(job.waitMs).toBe(2500);
  });

  it('says nothing about a wait that has not happened', () => {
    const job = toJobResponse({ ...JOB, startedAt: null });

    expect(job.waitMs).toBeNull();
  });

  it('carries the schedule and the moment it is next done', () => {
    const schedule = toScheduleResponse({
      id: '7c3d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e2f',
      ownerId: REPORT.ownerId,
      name: 'report',
      intervalMinutes: 1440,
      cron: null,
      deliver: 'none',
      nextFireAt: new Date('2026-10-21T12:00:00.000Z'),
      createdAt: new Date('2026-10-20T12:00:00.000Z'),
    });

    expect(schedule.name).toBe('report');
    expect(schedule.intervalMinutes).toBe(1440);
    expect(schedule.nextFireAt).toBe('2026-10-21T12:00:00.000Z');
    expect(scheduleLocation(schedule.id)).toBe(`/api/v1/job-schedules/${schedule.id}`);
  });

  it('carries the fire and whether it was late', () => {
    const fire = toScheduleFireResponse({
      id: '9a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
      scheduleId: '7c3d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e2f',
      jobId: JOB.id,
      dueAt: new Date('2026-10-21T12:00:00.000Z'),
      firedAt: new Date('2026-10-21T12:00:01.000Z'),
      late: true,
    });

    expect(fire.jobId).toBe(JOB.id);
    expect(fire.late).toBe(true);
  });
});
