import type { ErrorDetail } from './errors/error-catalogue';
import { isOneOf } from './names';

const SERVICE_OWNED_MEMBERS = ['id', 'createdAt', 'updatedAt'] as const;

export function refusedServiceOwnedMember(member: string, message: string): ErrorDetail | null {
  if (!isOneOf(member, SERVICE_OWNED_MEMBERS)) {
    return null;
  }

  return { field: member, message };
}
