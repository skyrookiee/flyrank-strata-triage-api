process.env['LOG_LEVEL'] = 'silent';
process.env['NODE_ENV'] = 'test';

import { applyTestEnvironment } from '../support/example-environment';
import { truncateTestDatabase } from '../support/database';

applyTestEnvironment();

jest.setTimeout(30_000);

process.env['AI_ENABLED'] = 'true';

process.env['METRICS_PUBLIC'] = 'true';

process.env['AI_RATE_LIMIT_PER_MINUTE'] = '1000';

process.env['JOB_POLL_INTERVAL_MS'] = '50';

beforeAll(async () => {
  await truncateTestDatabase();
}, 30_000);

export {};
