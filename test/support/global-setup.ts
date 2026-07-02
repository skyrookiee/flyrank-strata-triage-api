import { applyTestEnvironment } from './example-environment';
import { migrateTestDatabase } from './database';

export default async function globalSetup(): Promise<void> {
  applyTestEnvironment();
  await migrateTestDatabase();
}
