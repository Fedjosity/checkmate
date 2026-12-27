import { z } from 'zod';

export const updateProfileSchema = z
  .object({
    displayName: z.string().trim().min(1, 'Display name cannot be empty').max(40).optional(),
    country: z.string().trim().max(64).optional(),
    bio: z.string().trim().max(300).optional(),
    avatarUrl: z
      .string()
      .trim()
      .max(500)
      .refine(
        (val) =>
          val === '' ||
          val.startsWith('https://') ||
          (val.startsWith('/') && !val.startsWith('//')),
        'Avatar URL must be an https:// URL or relative asset path'
      )
      .optional(),
  })
  .strict();
