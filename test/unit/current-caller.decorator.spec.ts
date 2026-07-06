import type { Request } from 'express';
import { CALLER_IDENTITY } from '../../src/capabilities/service-runtime/caller/caller-identity';
import type { CallerIdentity } from '../../src/capabilities/service-runtime/caller/caller-identity';
import { readCaller } from '../../src/capabilities/service-runtime/caller/current-caller.decorator';

const IDENTITY: CallerIdentity = {
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  email: 'ada@example.com',
  createdAt: new Date('2026-10-25T09:12:03.118Z'),
};

function aRequest(extra: Record<string, unknown> = {}): Request {
  return { headers: {}, ...extra, [CALLER_IDENTITY]: IDENTITY } as unknown as Request;
}

describe('the current-caller decorator', () => {
  it('reads the identity the guard attached to the request', () => {
    expect(readCaller(aRequest())).toBe(IDENTITY);
  });

  it('reads the identity and nothing else from the request', () => {
    const request = aRequest({ headers: { authorization: 'Bearer a-token' }, body: { id: 'claimed' } });

    expect(readCaller(request).id).toBe(IDENTITY.id);
  });
});
