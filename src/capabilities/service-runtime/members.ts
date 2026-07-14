import type { ErrorDetail } from './errors/error-catalogue';

const SERVICE_OWNED_MEMBERS = ['id', 'createdAt', 'updatedAt'] as const;

export function refusedServiceOwnedMember(member: string, message: string): ErrorDetail | null {
  if (!(SERVICE_OWNED_MEMBERS as readonly string[]).includes(member)) {
    return null;
  }

  return { field: member, message };
}
