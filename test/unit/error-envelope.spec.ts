import { buildErrorEnvelope } from '../../src/capabilities/service-runtime/errors/error-envelope';

describe('the error envelope', () => {
  it('carries exactly the seven published members, in the published order', () => {
    const envelope = buildErrorEnvelope({
      code: 'task_not_found',
      path: '/api/v1/tasks/1f0c9d2e',
      requestId: 'req_01JQ8ZC3K7M2N4P6R8T0V2X4Y6Z',
    });

    expect(Object.keys(envelope)).toEqual([
      'statusCode',
      'code',
      'message',
      'details',
      'path',
      'timestamp',
      'requestId',
    ]);
  });

  it('takes the status and the default message from the catalogue', () => {
    const envelope = buildErrorEnvelope({ code: 'task_not_found', path: '/api/v1/tasks/1', requestId: 'req_1' });

    expect(envelope.statusCode).toBe(404);
    expect(envelope.message).toBe('Task not found.');
  });

  it('carries null details when none was supplied, and never an empty array', () => {
    const envelope = buildErrorEnvelope({ code: 'internal_error', path: '/api/v1', requestId: 'req_1' });

    expect(envelope.details).toBeNull();
  });

  it('carries the details when they were supplied', () => {
    const envelope = buildErrorEnvelope({
      code: 'validation_failed',
      details: [{ field: 'title', message: 'must not be blank' }],
      path: '/api/v1/tasks',
      requestId: 'req_1',
    });

    expect(envelope.details).toEqual([{ field: 'title', message: 'must not be blank' }]);
  });

  it('writes the timestamp as an RFC 3339 instant with milliseconds', () => {
    const envelope = buildErrorEnvelope({
      code: 'internal_error',
      path: '/api/v1',
      requestId: 'req_1',
      timestamp: new Date('2026-10-25T09:14:22.481Z'),
    });

    expect(envelope.timestamp).toBe('2026-10-25T09:14:22.481Z');
    expect(envelope.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('uses a custom message when the raised failure carries one', () => {
    const envelope = buildErrorEnvelope({
      code: 'validation_failed',
      message: 'A different sentence.',
      path: '/api/v1',
      requestId: 'req_1',
    });

    expect(envelope.message).toBe('A different sentence.');
  });
});
