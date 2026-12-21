import { z } from 'zod';

const prizeSplitSchema = z
  .object({
    firstPercent: z.number().int().min(1).max(100),
    secondPercent: z.number().int().min(0).max(100),
    thirdPercent: z.number().int().min(0).max(100),
  })
  .strict()
  .refine(
    (s) => s.firstPercent + s.secondPercent + s.thirdPercent === 100,
    'Prize split percentages must sum to exactly 100'
  );

export const createTournamentSchema = z
  .object({
    title: z.string().trim().min(3).max(80),
    description: z.string().trim().max(400).optional().default(''),
    fundingMode: z.enum(['player_funded', 'organizer_funded', 'official']),
    timeControlCategory: z.enum(['bullet', 'blitz', 'rapid', 'classic']),
    timeControlId: z.string().trim().min(1).max(32),
    bracketSize: z.union([z.literal(8), z.literal(16), z.literal(32), z.literal(64)]),
    minPlayers: z.number().int().min(2).max(64).optional(),
    entryFeeCrowns: z.number().int().min(0).max(1_000_000),
    sponsoredPoolCrowns: z.number().int().min(0).max(10_000_000).optional().default(0),
    organizerCutPercent: z.number().int().min(0).max(100).optional().default(0),
    prizeSplit: prizeSplitSchema.optional(),
    startsAt: z.string().datetime(),
  })
  .strict();

export const listTournamentsQuerySchema = z
  .object({
    tab: z.enum(['official', 'community', 'mine', 'all']).optional().default('all'),
    status: z
      .enum([
        'DRAFT',
        'REGISTRATION_OPEN',
        'LOCKED',
        'IN_PROGRESS',
        'SETTLING',
        'COMPLETED',
        'CANCELLING',
        'CANCELLED',
      ])
      .optional(),
    limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  })
  .strict();

export const recordTournamentMatchResultSchema = z
  .object({
    winnerUid: z.string().trim().min(1),
  })
  .strict();
