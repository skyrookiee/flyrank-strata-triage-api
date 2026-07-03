import { z } from 'zod';

export const MAXIMUM_EMAIL_LENGTH = 320;

export const emailAddress = z
  .string()
  .trim()
  .max(MAXIMUM_EMAIL_LENGTH, `must be at most ${MAXIMUM_EMAIL_LENGTH} characters`)
  .email('must be an email address');

export function normaliseEmailAddress(value: string): string {
  return value.trim().toLowerCase();
}
