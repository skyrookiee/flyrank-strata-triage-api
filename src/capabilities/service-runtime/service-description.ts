import { DOCUMENTATION_LOCATION, ROUTE_GROUPS, SERVICE_NAME, SERVICE_VERSION } from './service-identity';

export interface ServiceDescription {
  name: string;
  version: string;
  documentation: string;
  routeGroups: Record<string, string[]>;
}

export function buildServiceDescription(): ServiceDescription {
  const routeGroups: Record<string, string[]> = {};

  for (const [group, routes] of Object.entries(ROUTE_GROUPS)) {
    routeGroups[group] = [...routes];
  }

  return {
    name: SERVICE_NAME,
    version: SERVICE_VERSION,
    documentation: DOCUMENTATION_LOCATION,
    routeGroups,
  };
}
