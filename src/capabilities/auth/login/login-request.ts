import { z } from 'zod';
import { emailAddress } from '../accounts/email-address';

export const loginRequest = z
  .object({
    email: emailAddress,
    password: z.string().min(1, 'must not be empty'),
  })
  .strict();

export type LoginRequest = z.infer<typeof loginRequest>;
