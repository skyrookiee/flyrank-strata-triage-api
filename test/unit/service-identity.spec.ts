import packageJson from '../../package.json';
import {
  API_PREFIX,
  DOCUMENTATION_LOCATION,
  SERVICE_NAME,
  SERVICE_VERSION,
} from '../../src/capabilities/service-runtime/service-identity';

describe('service identity', () => {
  it('publishes the global route prefix as the base path requires', () => {
    expect(API_PREFIX).toBe('api/v1');
  });

  it('publishes the service display name', () => {
    expect(SERVICE_NAME).toBe('Strata API');
  });

  it('publishes the release version that the package manifest carries', () => {
    expect(SERVICE_VERSION).toBe(packageJson.version);
  });

  it('points at the documentation location', () => {
    expect(DOCUMENTATION_LOCATION).toBe('docs/openapi.json');
  });
});
