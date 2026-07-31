import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { repositoryRoot } from './repository-root';

const workspaceRoot = repositoryRoot();

export const TEST_JWT_SECRET = 'a-test-signing-secret-that-is-long-enough';
export const TEST_DATABASE_PASSWORD = 'a-test-password';
export const TEST_DATABASE_NAME = 'strata_test';

export function readExampleEnvironment(): Record<string, string> {
  return readEnvironmentFile(join(workspaceRoot, '.env.example'));
}

   
                                                                    
  
                                                                            
                                                                       
                                                                             
                   
   
export function readLocalEnvironment(): Record<string, string> {
  return readEnvironmentFile(join(workspaceRoot, '.env'));
}

function readEnvironmentFile(path: string): Record<string, string> {
  let content: string;

  try {
    content = readFileSync(path, 'utf8');
  } catch {
    return {};
  }

  const values: Record<string, string> = {};

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();

    if (trimmed.length === 0 || trimmed.startsWith('#')) {
      continue;
    }

    const separator = trimmed.indexOf('=');

    if (separator === -1) {
      continue;
    }

    values[trimmed.slice(0, separator).trim()] = trimmed.slice(separator + 1).trim();
  }

  return values;
}

export function applyExampleEnvironment(): void {
  for (const [name, value] of Object.entries(readExampleEnvironment())) {
    process.env[name] = value;
  }

  process.env['NODE_ENV'] = 'test';
  process.env['LOG_LEVEL'] = 'silent';
  process.env['AI_ENABLED'] = 'false';
}

   
                                          
  
                                                                            
                                                                           
                                         
   
   
                                       
  
                                                                           
                                                                         
                                                                     
   
let shellPort: string | undefined | null = null;

export function applyTestEnvironment(): void {
  if (shellPort === null) {
    shellPort = aPort(process.env['STRATA_TEST_DATABASE_PORT']);
  }

  applyExampleEnvironment();

  const localPort = shellPort ?? aPort(readLocalEnvironment()['STRATA_TEST_DATABASE_PORT']);
  process.env['JWT_SECRET'] = TEST_JWT_SECRET;
  process.env['DATABASE_PASSWORD'] = TEST_DATABASE_PASSWORD;
  process.env['TEST_DATABASE_NAME'] = TEST_DATABASE_NAME;
  process.env['DATABASE_NAME'] = TEST_DATABASE_NAME;
  process.env['REPORT_STORAGE_PATH'] = join(tmpdir(), 'strata-test-reports');
  process.env['JOB_POLL_INTERVAL_MS'] = '0';
  process.env['JOB_LEASE_SECONDS'] = '60';
  process.env['JOB_MAX_CONCURRENCY'] = '1';
                                                                          
                                                                             
  process.env['WORKFLOW_RUN_SYNC_MAX_NODES'] = '50';

  if (localPort !== undefined && localPort.length > 0) {
    process.env['DATABASE_PORT'] = localPort;
  }
}

   
                                                        
  
                                                                          
                                                                    
   
function aPort(value: string | undefined): string | undefined {
  if (value === undefined || value.trim().length === 0) {
    return undefined;
  }

  return value.trim();
}
