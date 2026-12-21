# CheckMate — Master Agent & Engineering Constitution (`AGENTS.md`)

All AI agents, subagents, and automated reviewers (`code-reviewer`) working in this repository MUST follow this document, [`docs/CODE_STANDARDS.md`](docs/CODE_STANDARDS.md), and the stack rules in `.agents/rules/`.

---

## 1. Repository & Stack Map

| Workspace | Stack | Ownership |
| :--- | :--- | :--- |
| `packages/shared-types` | TypeScript | Single source of truth for all domain types, ELO/Rank engine (`rpToRank`, `getRankProgress`), time controls, and API/Socket payload contracts. |
| `apps/api` | Node.js, Express 5, Socket.IO, Redis (`ioredis`), Firebase Admin (Firestore), Zod, Stockfish, Flutterwave, Didit, Resend | Authoritative game engine, matchmaking, tournament escrow/brackets, wallet ledger, webhooks, and REST/WS APIs. |
| `apps/web` | Next.js 14 (App Router), React 18, Tailwind CSS, TanStack React Query, Zustand, `react-chessboard`, Firebase Web Auth | Game-first client UI ("Grandmaster Noir" brand: `#0D1017` obsidian, `#C9A84C` antique gold, `Space Grotesk` + `JetBrains Mono`). |

---

## 2. Non-Negotiable Business & Financial Invariants

1. **Currency:** `100 Crowns = $1.00 USD` (always store and compute in integer Crowns or integer cents—never floating-point currency math).
2. **Fee Structure (env-configurable, never hardcoded in UI or business logic):**
   - **1v1 PvP Match Rake:** `0%` (winner receives 100% of the wager pot).
   - **Crown Purchase Fee:** `2%` (`CROWN_PURCHASE_FEE_PERCENT`).
   - **Withdrawal / Payout Fee:** `8%` (`WITHDRAWAL_FEE_PERCENT`).
   - **Paid Tournament Entry Platform Fee:** `5%` (`TOURNAMENT_PLATFORM_FEE_PERCENT` — add to `env.config.ts` when building tournaments) deducted from the entry pool at settlement.
   - **Max Organizer Cut:** Env-configurable cap (`MAX_ORGANIZER_CUT_PERCENT`, default `15%`).
3. **Tournament Engine (v1 Scope):**
   - Format: **Single-Elimination Knockout** (power-of-2 brackets: 8, 16, 32, 64).
   - Funding Modes: **Player-Funded (Entry Fee)**, **Organizer-Funded (Sponsored / Freeroll)**, and **Official CheckMate Tournaments** (`isOfficial: true`).
   - **Strict Escrow:** Entry fees and sponsored pots lock in server-managed Tournament Escrow. Organizers never hold prize funds. Payouts (1st/2nd/3rd prizes, capped organizer cut, 5% platform fee) settle atomically via server transaction upon tournament completion.
   - **Anti-Abuse:** Auto-cancel and 100% refund if minimum players are not met; organizers cannot play in their own paid tournaments; high-tier organizer limits require Didit KYC verification.
4. **KYC (Didit):** Reuse unexpired/unabandoned `kycSessionUrl`; clear it only on `Expired`/`Abandoned` webhook, 7-day fallback expiry, or `failed` status.

---

## 3. Mandatory Skill Routing

Before starting work in any area below, read the matching skill file:

| Task Area | Required Skill / Rule |
| :--- | :--- |
| Any code change (architecture, types, layering) | `.agents/skills/checkmate-code-standards/SKILL.md` + `docs/CODE_STANDARDS.md` |
| Auth, wallet, escrow, tournaments, webhooks, KYC | `.agents/skills/checkmate-security-financial-audit/SKILL.md` |
| Writing or running tests, concurrency & QA checks | `.agents/skills/checkmate-qa-testing/SKILL.md` + `.agents/rules/testing.md` |
| Firestore queries, Redis caching, Socket.IO, Next.js perf | `.agents/skills/checkmate-scale-performance/SKILL.md` + `.agents/rules/firebase-firestore.md` |
| UI design, layout, animations | `.agents/skills/ui-ux-pro-max/SKILL.md` + `ux-motion` |
| Next.js pages/components | `.agents/rules/next-js.md` |
| Express routes/controllers/services | `.agents/rules/node-js-express-js.md` |

---

## 4. Mandatory `code-reviewer` Subagent Workflow (QA + Security + Standards)

After **every** feature, bugfix, or refactor, before declaring the task complete:

1. **Invoke the `code-reviewer` subagent** (via `invoke_subagent`) with:
   - The exact list of created/modified files.
   - Instruction to audit against CheckMate's **4 mandatory pillars**:
     1. **Code Standards & Monorepo Hygiene** (`.agents/skills/checkmate-code-standards/SKILL.md`)
     2. **Security & Financial Integrity** (`.agents/skills/checkmate-security-financial-audit/SKILL.md`)
     3. **Scale & Cost Guardrails** (`.agents/skills/checkmate-scale-performance/SKILL.md`)
     4. **QA & Edge-Case Verification** (`.agents/skills/checkmate-qa-testing/SKILL.md`)
2. **Auto-fix all Critical and High findings** before finishing.
3. **Run static verification & relevant tests:**
   - Shared types (if touched): `pnpm --filter @checkmate/shared-types build`
   - API typecheck: `pnpm --filter @checkmate/api typecheck`
   - Web typecheck & lint: `pnpm --filter @checkmate/web typecheck` and `pnpm --filter @checkmate/web lint`
   - Relevant API simulation/test scripts (e.g., `pnpm --filter @checkmate/api test:profile`, `test:phase-b`, `test:phase-c`, `test:phase-d`).
4. Include a concise **CodeRabbit-AGY Review Summary** in the final response.
