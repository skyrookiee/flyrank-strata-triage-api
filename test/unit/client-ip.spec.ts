import type { Request } from 'express';
import { clientIp } from '../../src/capabilities/service-runtime/transport/client-ip';

function aRequest(overrides: Record<string, unknown>): Request {
  return overrides as unknown as Request;
}

describe('the address of a caller', () => {
  it('uses the address the server saw', () => {
    expect(clientIp(aRequest({ ip: '10.0.0.1' }))).toBe('10.0.0.1');
  });

  it('falls back to the socket address', () => {
    expect(clientIp(aRequest({ socket: { remoteAddress: '10.0.0.2' } }))).toBe('10.0.0.2');
  });

  it('answers unknown when the server saw no address at all', () => {
    expect(clientIp(aRequest({}))).toBe('unknown');
    expect(clientIp(aRequest({ ip: '', socket: { remoteAddress: '' } }))).toBe('unknown');
  });
});
