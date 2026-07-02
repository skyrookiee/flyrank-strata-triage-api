import { RouteCatalog } from '../../src/capabilities/service-runtime/route-catalog';
import { LivenessController } from '../../src/capabilities/service-runtime/liveness.controller';

describe('liveness', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('answers with the status, the uptime and the moment the answer was produced', () => {
    jest.spyOn(process, 'uptime').mockReturnValue(3742.8);

    const answer = new LivenessController(new RouteCatalog()).liveness();

    expect(answer.status).toBe('ok');
    expect(answer.uptimeSeconds).toBe(3742);
    expect(answer.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(Number.isNaN(Date.parse(answer.timestamp))).toBe(false);
  });

  it('reports an uptime that never goes backwards', () => {
    jest.spyOn(process, 'uptime').mockReturnValue(0.4);

    expect(new LivenessController(new RouteCatalog()).liveness().uptimeSeconds).toBe(0);
  });

  it('consults no dependency, so a database outage cannot break liveness', () => {
    const catalog = {
      register: () => undefined,
      methodMismatch: () => {
        throw new Error('the liveness handler must not consult anything');
      },
    };

    expect(new LivenessController(catalog as never).liveness().status).toBe('ok');
  });
});
