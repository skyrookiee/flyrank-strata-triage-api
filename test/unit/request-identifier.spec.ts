import {
  generateRequestIdentifier,
  requestPath,
  resolveRequestIdentifier,
} from '../../src/capabilities/service-runtime/errors/request-identifier';

describe('the request identifier helper', () => {
  it('generates an identifier that matches the published pattern', () => {
    expect(generateRequestIdentifier()).toMatch(/^req_[0-9A-Z]{26}$/);
  });

  it('generates an identifier that sorts by time, because the first ten characters carry the timestamp', () => {
    const earlier = generateRequestIdentifier(new Date('2026-01-01T00:00:00.000Z'));
    const later = generateRequestIdentifier(new Date('2026-10-25T00:00:00.000Z'));

    expect(earlier < later).toBe(true);
  });

  it('generates an identifier when the request carries none', () => {
    expect(resolveRequestIdentifier({ headers: {} })).toMatch(/^req_[0-9A-Z]{26}$/);
  });

  it('returns the identifier already attached to the request', () => {
    expect(resolveRequestIdentifier({ headers: {}, requestId: 'req_attached' })).toBe('req_attached');
  });

  it('honours a valid caller-supplied identifier', () => {
    expect(resolveRequestIdentifier({ headers: { 'x-request-id': 'caller-supplied-1' } })).toBe('caller-supplied-1');
  });

  it('honours a caller-supplied identifier whatever the case of the header name', () => {
    expect(resolveRequestIdentifier({ headers: { 'X-Request-Id': 'caller-supplied-2' } })).toBe('caller-supplied-2');
  });

  it('discards a caller-supplied identifier that contains spaces rather than sanitising it', () => {
    const identifier = resolveRequestIdentifier({ headers: { 'x-request-id': 'has spaces here' } });

    expect(identifier).toMatch(/^req_[0-9A-Z]{26}$/);
  });

  it('discards a caller-supplied identifier that is longer than the pattern allows', () => {
    const identifier = resolveRequestIdentifier({ headers: { 'x-request-id': 'a'.repeat(129) } });

    expect(identifier).toMatch(/^req_[0-9A-Z]{26}$/);
  });
});

describe('the request path', () => {
  it('takes the original URL and removes the query string', () => {
    expect(requestPath({ originalUrl: '/api/v1/tasks?page=2' })).toBe('/api/v1/tasks');
  });

  it('falls back to the URL when there is no original URL', () => {
    expect(requestPath({ url: '/api/v1/tasks?page=2' })).toBe('/api/v1/tasks');
  });

  it('is empty when the request carries no path at all', () => {
    expect(requestPath({})).toBe('');
  });
});
