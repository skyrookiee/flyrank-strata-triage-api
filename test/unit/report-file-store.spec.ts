import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
});
