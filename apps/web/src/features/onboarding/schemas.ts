import { institutionSignupSchema, isEmailLocalPart, passwordSchema } from '@tnp/shared';
import { z } from 'zod';

/** The sign-up form checks the staff password length too; the API adds the common-password list. */
export const signupFormSchema = institutionSignupSchema
  .extend({
    password: passwordSchema({ staff: true }),
    consent: z.literal(true, { error: 'Tick the box to agree before you continue.' }),
  })
  .refine((v) => !isEmailLocalPart(v.password, v.email), {
    path: ['password'],
    message: 'Do not use your email name as the password.',
  });
export type SignupForm = z.input<typeof signupFormSchema>;
