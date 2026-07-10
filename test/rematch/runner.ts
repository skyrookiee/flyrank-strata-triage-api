import { spawn } from 'node:child_process';
import { membersOf } from './rematch';
import type { Answer } from './rematch';
import { SCENARIO } from './scenario';
import type { Credential } from './scenario';

export interface RunningService {
  readonly port: number;
  stop(): void;
}

export async function freePort(): Promise<number> {
  const probe = await import('node:net');
  const server = probe.createServer();

  return new Promise<number>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();

      if (address === null || typeof address === 'string') {
        reject(new Error('no port could be found'));
        return;
      }

      const { port } = address;
      server.close(() => resolve(port));
    });
  });
}

export async function startService(
  command: string,
  arguments_: readonly string[],
  port: number,
  environment: NodeJS.ProcessEnv,
  probePath: string,
): Promise<RunningService> {
  const child = spawn(command, [...arguments_], {
    cwd: process.cwd(),
    env: { ...process.env, ...environment },
    stdio: 'ignore',
  });

  const stop = (): void => {
    child.kill();
  };

  for (let attempt = 0; attempt < 150; attempt += 1) {
    if (child.exitCode !== null) {
      throw new Error(`the service exited with ${String(child.exitCode)} before it answered`);
    }

    try {
      const answer = await fetch(`http://127.0.0.1:${port}${probePath}`);
      await answer.text();

      return { port, stop };
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  stop();
  throw new Error(`the service never answered on port ${port}`);
}

function bodyFor(body: unknown, run: string): string {
  return JSON.stringify(body).replaceAll('{run}', run);
}

export async function driveTheScenario(port: number, run: string): Promise<Answer[]> {
  const answers: Answer[] = [];
  const tokens: Record<Exclude<Credential, 'none'>, string | null> = { first: null, second: null };
  let createdTaskId: string | null = null;

  for (const step of SCENARIO) {
    const path = step.taskIdFrom === 'created' ? step.path.replace('{id}', createdTaskId ?? '') : step.path;
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    const credential = step.credential ?? 'none';

    if (credential !== 'none') {
      const token = tokens[credential];

      if (token !== null) {
        headers['authorization'] = `Bearer ${token}`;
      }
    }

    const answer = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: step.method,
      headers,
      ...(step.body === undefined ? {} : { body: bodyFor(step.body, run) }),
    });

    const text = await answer.text();
    let body: unknown = null;

    try {
      body = text === '' ? null : JSON.parse(text);
    } catch {
      body = null;
    }

    const code =
      typeof body === 'object' && body !== null && 'code' in body && typeof body['code'] === 'string'
        ? body['code']
        : null;

    answers.push({ name: step.name, status: answer.status, code, members: membersOf(body) });

    if (step.logsInAs !== undefined && typeof body === 'object' && body !== null) {
      const token = (body as Record<string, unknown>)['accessToken'];

      if (typeof token === 'string') {
        tokens[step.logsInAs] = token;
      }
    }

    if (step.name === 'create a task' && typeof body === 'object' && body !== null && 'id' in body) {
      createdTaskId = String((body as Record<string, unknown>)['id']);
    }
  }

  return answers;
}
