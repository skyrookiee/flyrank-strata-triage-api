import { connect, createServer } from 'node:net';
import http from 'node:http';
import https from 'node:https';
import { spawn, spawnSync } from 'node:child_process';
import { NetworkAccessBlockedError, ProcessStartBlockedError, blockedProcessStarts } from '../support/network-guard';

describe('the network guard', () => {
  it('blocks a call to the global fetch function against an absolute URL', () => {
    expect(() => fetch('https://api.openai.com/v1/chat/completions')).toThrow(NetworkAccessBlockedError);
  });

  it('names the blocked call and the destination it was aimed at', () => {
    expect(() => fetch('https://api.openai.com/v1/chat/completions')).toThrow(
      'the network guard blocked fetch to "api.openai.com"',
    );
  });

  it('blocks the HTTPS request function', () => {
    expect(() => https.request('https://api.openai.com/v1/chat/completions')).toThrow(
      'the network guard blocked https.request to "api.openai.com"',
    );
  });

  it('blocks the HTTP request function against a remote host', () => {
    expect(() => http.request('http://example.com/anything')).toThrow(NetworkAccessBlockedError);
  });

  it('blocks a fetch call given as a URL object', () => {
    expect(() => fetch(new URL('https://api.openai.com/v1/chat/completions'))).toThrow(NetworkAccessBlockedError);
  });

  it('leaves the socket layer alone, so a local connection still succeeds', async () => {
    const server = createServer((socket) => {
      socket.end('the local server answered');
    });
    const port = await new Promise<number>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        resolve(typeof address === 'object' && address !== null ? address.port : 0);
      });
    });

    try {
      const answer = await new Promise<string>((resolve, reject) => {
        const socket = connect(port, '127.0.0.1', () => {
          socket.once('data', (chunk: Buffer) => resolve(chunk.toString()));
        });
        socket.once('error', reject);
      });

      expect(answer).toBe('the local server answered');
    } finally {
      server.close();
    }
  });

  it('blocks a program the service would never start', () => {
    expect(() => spawn('chromium-browser', ['--version'])).toThrow(ProcessStartBlockedError);
  });

  it('names the program it refused to start', () => {
    expect(() => spawn('chromium-browser', ['--version'])).toThrow(
      'the guard blocked child_process.spawn of "chromium-browser"',
    );
  });

  it('records the programs it refused to start', () => {
    const before = blockedProcessStarts().length;

    expect(() => spawn('wkhtmltopdf', ['--version'])).toThrow(ProcessStartBlockedError);
    expect(blockedProcessStarts()).toHaveLength(before + 1);
    expect(blockedProcessStarts().at(-1)).toBe('wkhtmltopdf');
  });

  it('lets the Node binary the suite itself runs through', () => {
    const result = spawnSync(process.execPath, ['--version'], { encoding: 'utf8' });

    expect(result.status).toBe(0);
  });
});
