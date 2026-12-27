import { z } from 'zod';
import { resolveTimeControl } from '@checkmate/shared-types';

export const MAX_MATCH_STAKE_CROWNS = 1_000_000;

export const joinMatchmakingSchema = z
  .object({
    mode: z.enum(['friendly', 'competitive', 'paid', 'play_online', 'online_pro']),
    timeControlId: z
      .string()
      .min(1)
      .max(32)
      .refine((id) => resolveTimeControl(id) !== null, 'Invalid time control'),
    stakeAmountCrowns: z
      .number()
      .int('Stake must be an integer number of Crowns')
      .nonnegative('Stake cannot be negative')
      .max(MAX_MATCH_STAKE_CROWNS, 'Stake exceeds maximum allowed')
      .default(0),
  })
  .strict()
  .refine(
    (data) => (data.mode === 'paid' ? data.stakeAmountCrowns > 0 : data.stakeAmountCrowns === 0),
    {
      message: 'Paid matches require a positive stake; non-paid matches must have 0 stake',
      path: ['stakeAmountCrowns'],
    }
  );
