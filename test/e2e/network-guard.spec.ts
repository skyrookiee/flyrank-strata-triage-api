import { buildTestDataSource } from '../support/database';

describe('the network guard beside the end-to-end suite', () => {
  it('leaves a connection to the local PostgreSQL working', async () => {
    const dataSource = buildTestDataSource();

    try {
      await dataSource.initialize();
      const rows = await dataSource.query<{ connected: number }[]>('SELECT 1 AS connected');

      expect(rows[0]?.connected).toBe(1);
    } finally {
      if (dataSource.isInitialized) {
        await dataSource.destroy();
      }
    }
  });
});
