import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { connect } from 'node:net';
import type { Socket } from 'node:net';
import { join } from 'node:path';
import {
  ensureBuilt,
  freePort,
  parseRecords,
  serviceEnvironment,
  waitUntilListening,
} from '../support/compiled-service';

const workspaceRoot = join(__dirname, '..', '..');
const runner = join(workspaceRoot, 'test', 'support', 'shutdown-runner.js');

interface ShutdownService {
  child: ChildProcess;
  output: () => string;
  shutdown: () => void;
  exited: Promise<number | null>;
}

function startService(port: number, overrides: Record<string, string> = {}): ShutdownService {
  const child = spawn(process.execPath, [runner], {
    cwd: workspaceRoot,
    env: serviceEnvironment({ APP_PORT: String(port), ...overrides }),
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let output = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });

  const exited = new Promise<number | null>((resolve) => {
    child.once('exit', (code) => resolve(code));
  });

  return {
    child,
    output: () => output,
    shutdown: () => {
      child.stdin?.write('shutdown\n');
    },
    exited,
  };
}

async function isListening(port: number): Promise<boolean> {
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

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function openSocket(port: number): Promise<Socket> {
  const socket = connect(port, '127.0.0.1');
  socket.on('error', () => {
                                                      
  });
  await once(socket, 'connect');
  return socket;
}

describe('the graceful shutdown', () => {
  beforeAll(() => {
    ensureBuilt();
  }, 120_000);

  it('lets a request in flight finish, stops taking new connections and exits', async () => {
    const port = await freePort();
    const service = startService(port);
    await waitUntilListening(port, service.child, service.output);

    const socket = await openSocket(port);

    socket.write(
      'POST /api/v1 HTTP/1.1\r\nhost: 127.0.0.1\r\ncontent-type: application/json\r\ncontent-length: 18\r\nconnection: close\r\n\r\n{"title":"',
    );

    service.shutdown();
    await delay(500);

    await expect(isListening(port)).resolves.toBe(false);

    socket.write('a task"}');
    const [answer] = await once(socket, 'data');
    expect(answer.toString()).toContain('HTTP/1.1');

    await expect(service.exited).resolves.toBe(0);
  }, 60_000);

  it('closes the database pool only after the work in flight has finished', async () => {
    const port = await freePort();
    const service = startService(port);
    await waitUntilListening(port, service.child, service.output);

    const socket = await openSocket(port);
    socket.write(
      'POST /api/v1 HTTP/1.1\r\nhost: 127.0.0.1\r\ncontent-type: application/json\r\ncontent-length: 18\r\nconnection: close\r\n\r\n{"title":"',
    );

    service.shutdown();
    await delay(500);
    socket.write('a task"}');
    const [answer] = await once(socket, 'data');
    expect(answer.toString()).toContain('HTTP/1.1');

    await expect(service.exited).resolves.toBe(0);

    const records = parseRecords(service.output());
    const answered = records.find((record) => record.statusCode === 405);
    const closed = records.find((record) => record.msg?.includes('the database pool is closed'));

    expect(answered?.time).toBeGreaterThan(0);
    expect(closed?.time).toBeGreaterThan(0);
    expect(closed?.time).toBeGreaterThanOrEqual(answered?.time ?? 0);
  }, 60_000);

  it('exits with a non-zero status when the work in flight never finishes', async () => {
    const port = await freePort();
    const service = startService(port, { SHUTDOWN_GRACE_SECONDS: '1' });
    await waitUntilListening(port, service.child, service.output);

    const socket = await openSocket(port);

    socket.write(
      'POST /api/v1 HTTP/1.1\r\nhost: 127.0.0.1\r\ncontent-type: application/json\r\ncontent-length: 100\r\n\r\n{',
    );

    service.shutdown();

    await expect(service.exited).resolves.toBe(1);
    expect(service.output()).toContain('the shutdown grace period expired before the work in flight finished');
  }, 60_000);
});
