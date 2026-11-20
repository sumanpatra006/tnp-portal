import {
  forgotPasswordSchema,
  institutionSlugSchema,
  isEmailLocalPart,
  loginSchema,
  passwordSchema,
  registerStudentSchema,
} from '@tnp/shared';
import { z } from 'zod';

// Form versions of the shared schemas. An empty optional text field arrives as '', not undefined.
const optionalCollege = z.union([institutionSlugSchema, z.literal('')]).optional();

export const loginFormSchema = loginSchema.extend({ institution: optionalCollege });
export type LoginForm = z.infer<typeof loginFormSchema>;

export const forgotFormSchema = forgotPasswordSchema.extend({ institution: optionalCollege });
export type ForgotForm = z.infer<typeof forgotFormSchema>;

export const registerFormSchema = registerStudentSchema
  .extend({
    password: passwordSchema(),
    consent: z.literal(true, { error: 'Tick the box to agree before you register.' }),
  })
  .refine((v) => !isEmailLocalPart(v.password, v.email), {
    path: ['password'],
    message: 'Do not use your email name as the password.',
  });
export type RegisterForm = z.input<typeof registerFormSchema>;

/** Students need 8 characters, staff 12; the API applies the exact rule for the account. */
export const newPasswordFormSchema = z.object({ password: passwordSchema() });
export const staffPasswordFormSchema = z.object({ password: passwordSchema({ staff: true }) });
export type NewPasswordForm = z.infer<typeof newPasswordFormSchema>;

export const PASSWORD_HINT =
  'At least 8 characters (12 for staff accounts). A short phrase works well.';
