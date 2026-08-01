import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ReportFileStore } from '../../src/capabilities/task-management/reporting/report-file-store';
import type { ServiceConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';

const REPORT_ID = '0d2f6a1c-1111-2222-3333-444455556666';

describe('the store of the report documents', () => {
  let directory: string;
  let store: ReportFileStore;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'strata-report-store-'));
    store = new ReportFileStore({
      reporting: { storagePath: directory },
    } as unknown as ServiceConfiguration);
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('writes the document beside the reports', async () => {
    const path = await store.write(REPORT_ID, Buffer.from('%PDF-1.4 the report'));

    expect(path).toBe(join(directory, `${REPORT_ID}.pdf`));
    expect((await readFile(path)).toString('latin1')).toBe('%PDF-1.4 the report');
  });

  it('reads the document back', async () => {
    await store.write(REPORT_ID, Buffer.from('%PDF-1.4 the report'));

    expect((await store.read(REPORT_ID)).toString('latin1')).toBe('%PDF-1.4 the report');
  });

  it('gives a relative storage path an absolute document path and the real size', async () => {
    const relative = new ReportFileStore({
      reporting: { storagePath: './tmp/relative-reports', retentionDays: 90 },
    } as unknown as ServiceConfiguration);

    expect(relative.pathFor(REPORT_ID)).toBe(resolve('tmp/relative-reports', `${REPORT_ID}.pdf`));

    await store.write(REPORT_ID, Buffer.from('the document'));

    expect(await store.sizeOf(REPORT_ID)).toBe(Buffer.byteLength('the document'));
  });

  it('says whether the document is there', async () => {
    expect(await store.exists(REPORT_ID)).toBe(false);

    await store.write(REPORT_ID, Buffer.from('%PDF-1.4 the report'));

    expect(await store.exists(REPORT_ID)).toBe(true);
  });

  it('removes the document', async () => {
    await store.write(REPORT_ID, Buffer.from('%PDF-1.4 the report'));
    await store.remove(REPORT_ID);

    expect(await store.exists(REPORT_ID)).toBe(false);
  });

  it('removes a document that is not there without complaint', async () => {
    await expect(store.remove(REPORT_ID)).resolves.toBeUndefined();
  });

  it('names the documents that are on the disk', async () => {
    await store.write(REPORT_ID, Buffer.from('%PDF-1.4 the report'));
    await store.write('a-left-over', Buffer.from('%PDF-1.4 another report'));

    expect([...(await store.list())].sort()).toEqual([REPORT_ID, 'a-left-over']);
  });

  it('holds no documents when the store holds no directory', async () => {
    const empty = new ReportFileStore({
      reporting: { storagePath: join(directory, 'nowhere'), retentionDays: 90 },
    } as unknown as ServiceConfiguration);

    expect(await empty.list()).toEqual([]);
  });
});
