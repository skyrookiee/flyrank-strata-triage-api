import http from 'node:http';
import https from 'node:https';

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

export class NetworkAccessBlockedError extends Error {
  constructor(call: string, target: string) {
    super(`the network guard blocked ${call} to "${target}"`);
    this.name = 'NetworkAccessBlockedError';
  }
}

function hostOf(value: unknown): string | undefined {
  if (typeof value === 'string') {
    try {
      return new URL(value).hostname;
    } catch {
      return undefined;
    }
  }
  if (value instanceof URL) {
    return value.hostname;
  }
  if (typeof value === 'object' && value !== null) {
    const candidate = value as { url?: unknown; hostname?: unknown; host?: unknown };

    if (candidate.url !== undefined) {
      return hostOf(candidate.url);
    }
    if (typeof candidate.hostname === 'string') {
      return candidate.hostname;
    }
    if (typeof candidate.host === 'string') {
      return candidate.host;
    }
  }
  return undefined;
}

function isLoopback(host: string | undefined): boolean {
  return host !== undefined && LOOPBACK.has(host.toLowerCase());
}

function blockedTarget(call: string, host: string | undefined): never {
  throw new NetworkAccessBlockedError(call, host ?? 'an unknown destination');
}

const originalFetch = globalThis.fetch;

globalThis.fetch = (...arguments_: Parameters<typeof globalThis.fetch>) => {
  const host = hostOf(arguments_[0]);

  if (isLoopback(host)) {
    return originalFetch(...arguments_);
  }
  return blockedTarget('fetch', host);
};

function guardedRequest(original: unknown, call: string): unknown {
  return (...arguments_: unknown[]) => {
    const host = hostOf(arguments_[0]);

    if (isLoopback(host)) {
      return (original as (...args: unknown[]) => unknown)(...arguments_);
    }
    return blockedTarget(call, host);
  };
}

http.request = guardedRequest(http.request, 'http.request') as typeof http.request;
http.get = guardedRequest(http.get, 'http.get') as typeof http.get;
https.request = guardedRequest(https.request, 'https.request') as typeof https.request;
https.get = guardedRequest(https.get, 'https.get') as typeof https.get;

export {};
