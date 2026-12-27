import { z } from 'zod';

export const registerSchema = z
  .object({
    email: z.string().trim().email('Valid email is required').max(254).optional(),
    displayName: z.string().trim().min(1).max(40).optional(),
    country: z.string().trim().max(64).optional(),
  })
  .strict();

export const verifyEmailSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Verification code must be 6 digits'),
  })
  .strict();
