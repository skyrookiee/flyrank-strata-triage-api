import { execFileSync, spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { join } from 'node:path';
import { TEST_DATABASE_PASSWORD, TEST_JWT_SECRET } from './example-environment';

const workspaceRoot = join(__dirname, '..', '..');
const entryPoint = join(workspaceRoot, 'dist', 'main.js');

export interface LogRecord {
  time?: number;
  requestId?: string;
  method?: string;
  route?: string;
  statusCode?: number;
  durationMs?: number;
  code?: string;
  msg?: string;
}

export interface RunningService {
  port: number;
  output(): string;
  records(): LogRecord[];
  requestRecords(): LogRecord[];
  stop(): Promise<void>;
}

function newestSourceTime(): number {
  let newest = 0;

  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const full = join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        newest = Math.max(newest, statSync(full).mtimeMs);
      }
    }
  };

  walk(join(workspaceRoot, 'src'));
  for (const file of ['package.json', 'tsconfig.json', 'tsconfig.build.json']) {
    newest = Math.max(newest, statSync(join(workspaceRoot, file)).mtimeMs);
  }

  return newest;
}

export function ensureBuilt(): void {
  if (existsSync(entryPoint) && statSync(entryPoint).mtimeMs >= newestSourceTime()) {
    return;
  }
  execFileSync(process.execPath, [join(workspaceRoot, 'tools', 'build.mjs')], {
    cwd: workspaceRoot,
    stdio: 'inherit',
  });
}

export function serviceEnvironment(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {
    ...process.env,
    JWT_SECRET: TEST_JWT_SECRET,
    DATABASE_PASSWORD: TEST_DATABASE_PASSWORD,
    AI_ENABLED: 'false',
    LOG_LEVEL: 'info',
    ...overrides,
  };
  if (overrides['OPENAI_API_KEY'] === undefined) {
    delete environment['OPENAI_API_KEY'];
  }
  return environment;
}

export async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  return port;
}

export async function startService(
  port: number,
  overrides: Record<string, string | undefined> = {},
): Promise<RunningService> {
  const child = spawn(process.execPath, [entryPoint], {
    cwd: workspaceRoot,
    env: serviceEnvironment({ APP_PORT: String(port), ...overrides }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const captured = captureOutput(child);

  await waitUntilListening(port, child, () => captured.value);

  return {
    port,
    output: () => captured.value,
    records: () => parseRecords(captured.value),
    requestRecords: () => parseRecords(captured.value).filter((record) => record.route !== undefined),
    stop: () =>
      new Promise<void>((resolve) => {
        if (child.exitCode !== null) {
          resolve();
          return;
        }
        child.once('exit', () => resolve());
        child.kill('SIGTERM');
      }),
  };
}

export async function runServiceUntilExit(
  overrides: Record<string, string | undefined>,
  options: { cwd?: string; entryPoint?: string } = {},
): Promise<{ code: number | null; output: string }> {
  const workingDirectory = options.cwd ?? workspaceRoot;
  const program = options.entryPoint ?? join(workingDirectory, 'dist', 'main.js');
  const child = spawn(process.execPath, [program], {
    cwd: workingDirectory,
    env: serviceEnvironment(overrides),
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const captured = captureOutput(child);

  const code = await new Promise<number | null>((resolve) => {
    child.once('exit', (exitCode) => resolve(exitCode));
  });

  return { code, output: captured.value };
}

export function parseRecords(output: string): LogRecord[] {
  const records: LogRecord[] = [];

  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) {
      continue;
    }
    try {
      records.push(JSON.parse(trimmed) as LogRecord);
    } catch {
                                 
    }
  }

  return records;
}

   
                                                              
  
                                                                          
                                                                               
                                                                           
                                                                               
                                                  
   
export async function waitForRequestRecords(
  service: RunningService,
  requestId: string,
  expected: number,
  timeoutMs = 5_000,
): Promise<LogRecord[]> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (service.requestRecords().filter((record) => record.requestId === requestId).length >= expected) {
      await delay(100);
      return service.requestRecords().filter((record) => record.requestId === requestId);
    }
    await delay(25);
  }

  return service.requestRecords().filter((record) => record.requestId === requestId);
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function captureOutput(child: ChildProcess): { value: string } {
  const captured = { value: '' };

  child.stdout?.on('data', (chunk: Buffer) => {
    captured.value += chunk.toString();
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    captured.value += chunk.toString();
  });

  return captured;
}

async function waitUntilListening(port: number, child: ChildProcess, output: () => string): Promise<void> {
  const deadline = Date.now() + 30_000;

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`the service exited with ${child.exitCode} before it started listening:\n${output()}`);
    }
    if (await acceptsConnection(port)) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  throw new Error(`the service did not start listening on port ${port}:\n${output()}`);
}

export { waitUntilListening };

function acceptsConnection(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(port, '127.0.0.1');
    const settle = (accepted: boolean): void => {
      socket.destroy();
      resolve(accepted);
    };
    socket.once('connect', () => settle(true));
    socket.once('error', () => settle(false));
  });
}
