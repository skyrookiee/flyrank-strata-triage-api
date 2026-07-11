import { z } from 'zod';

export const refreshRequest = z
  .object({
    refreshToken: z.string().min(1, 'must not be empty'),
  })
  .strict();

export type RefreshRequest = z.infer<typeof refreshRequest>;
