import { ERROR_CATALOGUE } from '../../src/capabilities/service-runtime/errors/error-catalogue';
import {
  PROTECTED_ERROR_CODES,
  PUBLIC_ERROR_CODES,
  errorEnvelopeSchema,
  errorResponses,
  responses,
} from '../../src/capabilities/service-runtime/openapi/error-schemas';

describe('the refusals the document declares', () => {
  it('takes the status and the description from the error catalogue', () => {
    const declared = errorResponses(['validation_failed']);
    const refused = declared[0];

    expect(refused?.status).toBe(ERROR_CATALOGUE.validation_failed.status);
    expect(refused?.description).toBe(ERROR_CATALOGUE.validation_failed.message);
  });

  it('declares one answer for a status two codes share', () => {
    const declared = errorResponses(['unauthorized', 'invalid_credentials']);
    const statuses = declared.map((response) => response.status);

    expect(statuses).toEqual([401]);
  });

  it('describes the refusal with the envelope the service answers with', () => {
    const declared = errorResponses(['validation_failed']) as { schema?: unknown }[];

    expect(declared[0]?.schema).toBe(errorEnvelopeSchema);
    expect(Object.keys(errorEnvelopeSchema.properties ?? {}).sort()).toEqual([
      'code',
      'details',
      'message',
      'path',
      'requestId',
      'statusCode',
      'timestamp',
    ]);
  });

  it('gives a protected route the refusal it answers without a credential', () => {
    const statuses = errorResponses(PROTECTED_ERROR_CODES).map((response) => response.status);

    expect(statuses).toContain(401);
    expect(statuses).not.toContain(404);
  });

  it('gives a public route no refusal about a missing credential', () => {
    const statuses = errorResponses(PUBLIC_ERROR_CODES).map((response) => response.status);

    expect(statuses).not.toContain(401);
  });

  it('declares the success and the refusals together', () => {
    const declared = responses({ status: 201, description: 'The thing that was created.' }, PUBLIC_ERROR_CODES);

    expect(declared[0]?.status).toBe(201);
    expect(declared.length).toBeGreaterThan(1);
  });
});
