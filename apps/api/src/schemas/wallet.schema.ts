import { z } from 'zod';

export const MIN_WITHDRAWAL_CROWNS = 200; // $2.00 USD
export const MAX_WITHDRAWAL_CROWNS = 10_000_000; // $100,000 USD safety cap well below MAX_SAFE_INTEGER

export const depositSchema = z
  .object({
    bundleId: z
      .string({ required_error: 'Bundle ID is required' })
      .trim()
      .min(1, 'Bundle ID is required')
      .max(64, 'Invalid bundle ID'),
  })
  .strict();

export const withdrawSchema = z
  .object({
    crowns: z
      .number()
      .finite()
      .int()
      .min(MIN_WITHDRAWAL_CROWNS, `Minimum withdrawal is ${MIN_WITHDRAWAL_CROWNS} Crowns ($2.00)`)
      .max(MAX_WITHDRAWAL_CROWNS, 'Withdrawal amount exceeds single-request limit'),
    bankAccountId: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export const bankAccountSchema = z
  .object({
    country: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .optional(),
    bankCode: z.string().trim().min(1, 'Bank code is required').max(32),
    bankName: z.string().trim().min(1).max(100).optional(),
    accountNumber: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9-]{3,30}$/, 'Account number must be 3–30 alphanumeric characters'),
  })
  .strict();

export type DepositInput = z.infer<typeof depositSchema>;
export type WithdrawInput = z.infer<typeof withdrawSchema>;
export type BankAccountInput = z.infer<typeof bankAccountSchema>;
