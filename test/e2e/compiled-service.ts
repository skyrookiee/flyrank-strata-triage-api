import { execFileSync, spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';

const workspaceRoot = join(__dirname, '..', '..');
const entryPoint = join(workspaceRoot, 'dist', 'main.js');

const TEST_JWT_SECRET = 'a-test-signing-secret-that-is-long-enough';
const TEST_DATABASE_PASSWORD = 'a-test-password';

export interface RunningService {
  port: number;
  output(): string;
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
  execFileSync('npm', ['run', 'build'], { cwd: workspaceRoot, stdio: 'inherit' });
}

export function serviceEnvironment(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {
    ...process.env,
    JWT_SECRET: TEST_JWT_SECRET,
    DATABASE_PASSWORD: TEST_DATABASE_PASSWORD,
    AI_ENABLED: 'false',
    ...overrides,
  };
  delete environment['OPENAI_API_KEY'];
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

export async function startService(port: number): Promise<RunningService> {
  const child = spawn(process.execPath, [entryPoint], {
    cwd: workspaceRoot,
    env: serviceEnvironment({ APP_PORT: String(port) }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let captured = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    captured += chunk.toString();
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    captured += chunk.toString();
  });

  await waitUntilListening(port, child, () => captured);

  return {
    port,
    output: () => captured,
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
): Promise<{ code: number | null; output: string }> {
  const child = spawn(process.execPath, [entryPoint], {
    cwd: workspaceRoot,
    env: serviceEnvironment(overrides),
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let captured = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    captured += chunk.toString();
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    captured += chunk.toString();
  });

  const code = await new Promise<number | null>((resolve) => {
    child.once('exit', (exitCode) => resolve(exitCode));
  });

  return { code, output: captured };
}

async function waitUntilListening(port: number, child: ChildProcess, output: () => string): Promise<void> {
  const deadline = Date.now() + 30_000;

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`the service exited with ${child.exitCode} before it started listening:\n${output()}`);
    }
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/v1`);
      if (response.status > 0) {
        return;
      }
    } catch {
                           
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  throw new Error(`the service did not start listening on port ${port}:\n${output()}`);
}
