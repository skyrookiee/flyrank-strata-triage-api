import { z } from 'zod';

export const MAXIMUM_EMAIL_LENGTH = 320;
export const MINIMUM_PASSWORD_LENGTH = 12;
export const MAXIMUM_PASSWORD_BYTES = 128;

   
                                           
  
                                                                               
                                                                             
                                                                              
                                                                              
                                                                            
                             
   
export const registrationRequest = z
  .object({
    email: z
      .string()
      .trim()
      .max(MAXIMUM_EMAIL_LENGTH, `must be at most ${MAXIMUM_EMAIL_LENGTH} characters`)
      .email('must be an email address'),
    password: z
      .string()
      .min(MINIMUM_PASSWORD_LENGTH, `must be at least ${MINIMUM_PASSWORD_LENGTH} characters`)
      .refine((value) => Buffer.byteLength(value, 'utf8') <= MAXIMUM_PASSWORD_BYTES, {
        message: `must be at most ${MAXIMUM_PASSWORD_BYTES} bytes`,
      }),
  })
  .strict();

export type RegistrationRequest = z.infer<typeof registrationRequest>;
