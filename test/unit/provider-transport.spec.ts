import {
  ProviderRequestTimeoutError,
  defaultProviderTransport,
} from '../../src/capabilities/ai-triage/provider/provider-transport';

const REQUEST = {
  url: 'https://provider.example/v1/chat/completions',
  headers: { authorization: 'Bearer a-credential' },
  body: { model: 'a-model' },
  timeoutMs: 1000,
};

describe('the provider transport', () => {
  const original = global.fetch;

  afterEach(() => {
    global.fetch = original;
  });

  it('answers with the status, the headers and the body text', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(new Response('the answer body', { status: 200, headers: { 'x-request-id': 'req_one' } }));

    const response = await defaultProviderTransport(REQUEST);

    expect(response.status).toBe(200);
    expect(response.headers['x-request-id']).toBe('req_one');
    expect(response.body).toBe('the answer body');
    expect(global.fetch).toHaveBeenCalledWith(
      REQUEST.url,
      expect.objectContaining({ method: 'POST', body: JSON.stringify(REQUEST.body) }),
    );
  });

  it('turns the timeout the platform reports into a typed timeout', async () => {
    const timeout = Object.assign(new Error('the request was aborted'), { name: 'TimeoutError' });
    global.fetch = jest.fn().mockRejectedValue(timeout);

    await expect(defaultProviderTransport(REQUEST)).rejects.toBeInstanceOf(ProviderRequestTimeoutError);
  });

  it('gives a failure that is not a timeout back to the caller unchanged', async () => {
    const refused = new Error('the connection was refused');
    global.fetch = jest.fn().mockRejectedValue(refused);

    await expect(defaultProviderTransport(REQUEST)).rejects.toBe(refused);
  });
});
