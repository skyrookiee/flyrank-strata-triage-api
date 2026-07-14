import { Logger } from '@nestjs/common';
import { buildJobFixture, deferred, GatedRenderer, waitFor } from '../support/job-worker';

describe('the failure the worker cannot record', () => {
  it('is written down instead of taking the service down', async () => {
    const fixture = await buildJobFixture();

    try {
      await fixture.drain();

      const owner = await fixture.account('job-gone@example.com');
      await fixture.admit(owner, 3);

      const gate = deferred();
      const renderer = new GatedRenderer(gate.promise);
      const worker = fixture.workerWith({}, renderer);

      const running = worker.runOnce();
      await waitFor(() => renderer.started === 1);

      await fixture.dataSource.destroy();

      gate.release();

      const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

      try {
        await expect(running).resolves.toBe(true);
        expect(logged.mock.calls.map((call) => String(call[0])).join(' ')).toContain(
          'the failure of a job could not be recorded',
        );
      } finally {
        logged.mockRestore();
      }
    } finally {
      if (fixture.dataSource.isInitialized) {
        await fixture.dataSource.destroy();
      }
    }
  });

  it('is written down when the worker found the work on its own', async () => {
    const fixture = await buildJobFixture();

    try {
      await fixture.drain();

      const owner = await fixture.account('job-found@example.com');
      await fixture.admit(owner, 3);

      const gate = deferred();
      const renderer = new GatedRenderer(gate.promise);
      const worker = fixture.workerWith({ pollIntervalMs: 20 }, renderer);

      const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

      try {
        worker.onModuleInit();
        await waitFor(() => renderer.started === 1);

        await fixture.dataSource.destroy();

        gate.release();

        await waitFor(() =>
          logged.mock.calls.some((call) => String(call[0]).includes('the failure of a job could not be recorded')),
        );

        worker.onModuleDestroy();
      } finally {
        logged.mockRestore();
      }
    } finally {
      if (fixture.dataSource.isInitialized) {
        await fixture.dataSource.destroy();
      }
    }
  });
});
