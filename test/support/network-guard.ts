import http from 'node:http';
import https from 'node:https';
import childProcess from 'node:child_process';

   
                                 
  
                                                                             
                                                                            
                                                                          
                                                    
  
                                                                             
                                                                              
                                                                         
                                                                        
                                                                
  
                                                                            
                                                                        
                                                             
   

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

const ALLOWED_PROGRAMS = new Set(['node', 'git']);

const refusedPrograms: string[] = [];

export class NetworkAccessBlockedError extends Error {
  constructor(call: string, target: string) {
    super(`the network guard blocked ${call} to "${target}"`);
    this.name = 'NetworkAccessBlockedError';
  }
}

export class ProcessStartBlockedError extends Error {
  constructor(call: string, program: string) {
    super(`the guard blocked ${call} of "${program}"`);
    this.name = 'ProcessStartBlockedError';
  }
}

export function blockedProcessStarts(): readonly string[] {
  return [...refusedPrograms];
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

function programName(command: unknown): string {
  if (typeof command !== 'string') {
    return 'an unknown program';
  }

  const parts = command.split(/[\\/]/);
  const last = parts[parts.length - 1] ?? '';

  return last.toLowerCase().replace(/\.exe$/, '');
}

function isAllowedProgram(command: unknown): boolean {
  return ALLOWED_PROGRAMS.has(programName(command));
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

function guardedProcessStart(original: unknown, call: string): unknown {
  return (...arguments_: unknown[]) => {
    const command = arguments_[0];

    if (isAllowedProgram(command)) {
      return (original as (...args: unknown[]) => unknown)(...arguments_);
    }

    const program = programName(command);
    refusedPrograms.push(program);

    throw new ProcessStartBlockedError(call, program);
  };
}

childProcess.spawn = guardedProcessStart(childProcess.spawn, 'child_process.spawn') as typeof childProcess.spawn;
childProcess.spawnSync = guardedProcessStart(
  childProcess.spawnSync,
  'child_process.spawnSync',
) as typeof childProcess.spawnSync;
childProcess.exec = guardedProcessStart(childProcess.exec, 'child_process.exec') as typeof childProcess.exec;
childProcess.execSync = guardedProcessStart(
  childProcess.execSync,
  'child_process.execSync',
) as typeof childProcess.execSync;
childProcess.execFile = guardedProcessStart(
  childProcess.execFile,
  'child_process.execFile',
) as typeof childProcess.execFile;
childProcess.execFileSync = guardedProcessStart(
  childProcess.execFileSync,
  'child_process.execFileSync',
) as typeof childProcess.execFileSync;
childProcess.fork = guardedProcessStart(childProcess.fork, 'child_process.fork') as typeof childProcess.fork;

export {};
