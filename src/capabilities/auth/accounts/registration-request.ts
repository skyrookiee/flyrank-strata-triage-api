import { z } from 'zod';
import { emailAddress } from './email-address';

export const MINIMUM_PASSWORD_LENGTH = 12;
export const MAXIMUM_PASSWORD_BYTES = 128;

export const registrationRequest = z
  .object({
    email: emailAddress,
    password: z
      .string()
      .min(MINIMUM_PASSWORD_LENGTH, `must be at least ${MINIMUM_PASSWORD_LENGTH} characters`)
      .refine((value) => Buffer.byteLength(value, 'utf8') <= MAXIMUM_PASSWORD_BYTES, {
        message: `must be at most ${MAXIMUM_PASSWORD_BYTES} bytes`,
      }),
  })
  .strict();

export type RegistrationRequest = z.infer<typeof registrationRequest>;
