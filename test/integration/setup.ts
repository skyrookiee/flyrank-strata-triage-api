process.env['LOG_LEVEL'] = 'silent';
process.env['NODE_ENV'] = 'test';

import { applyTestEnvironment } from '../support/example-environment';
import { truncateTestDatabase } from '../support/database';

applyTestEnvironment();

beforeAll(async () => {
  await truncateTestDatabase();
}, 30_000);

export {};
