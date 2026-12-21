# CheckMate Code & Architecture Standards

These standards ensure CheckMate remains clean, secure, consistent, and capable of serving **thousands of concurrent players on minimal server and Firestore cost**.

---

## 1. Monorepo & Type Safety Rules

1. **Single Source of Truth for Types:** All shared domain models (`User`, `PublicUser`, `Game`, `Tournament`, `Wallet`, `Transaction`, `LeaderboardEntry`, `Rank`, Socket event payloads) live in `packages/shared-types/src/`. Do not redefine duplicate domain interfaces in `apps/web` or `apps/api`.
2. **Zero `any` in New Code:** Never use `any`, `Record<string, any>`, `@ts-ignore`, or `@ts-expect-error` to silence compiler errors. Use explicit types, `unknown` + Zod parsing, or shared types.
3. **Runtime Validation at Every Boundary:** Validate all HTTP request bodies/params/queries, Webhook payloads, and Socket.IO event payloads with **Zod** schemas before touching services or databases. Never pass raw `req.body` into Firestore `.set()` or `.update()` (prevents mass-assignment attacks).
4. **Build Shared Types First:** Whenever `packages/shared-types` changes, run `pnpm --filter @checkmate/shared-types build` before typechecking `apps/api` or `apps/web`.

---

## 2. Backend Architecture (`apps/api` — Express 5 + Socket.IO)

1. **Strict Layering:**
   - `routes/*.routes.ts`: Route paths, auth middleware, rate limiters, and Zod validation middleware only. Zero business logic.
   - `controllers/*.controller.ts`: Thin HTTP adapters (< ~200 lines per file where practical; extract helpers to `services/` or `utils/`). Extract `uid` strictly from `req.user.uid` (never from `req.body` or `req.params` for ownership).
   - `services/*.service.ts`: Reusable business logic, state machines, and Firestore/Redis data access.
2. **Centralized Config & Fees:** Read all fees, URLs, and secrets from `src/config/env.config.ts` (validated at startup). Never hardcode fee percentages (`2%`, `5%`, `8%`) or external URLs across controllers.
3. **Consistent Error Handling:** Throw `AppError(message, statusCode)` from services; handle via centralized error responses (`success()` / `error()` helpers). Never swallow errors in empty `catch {}` blocks; never leak stack traces, tokens, or internal paths to clients.
4. **Logging Hygiene:** Use `logger` (Winston), never `console.log` in production paths. Never log tokens, webhook secrets, bank account numbers, KYC PII, or full authorization headers.

---

## 3. Financial Ledger, Escrow & Tournament Invariants

1. **Atomic Transactions Only:** Every Crown balance change (1v1 wager lock/payout, deposit credit, two-phase withdrawal debit/refund, tournament entry lock, tournament refund, tournament settlement) MUST execute inside a Firestore `db.runTransaction(...)` checking `availableBalance >= amount` inside the transaction—never check balance outside a transaction and update afterward. For bulk tournament cancellations (up to 64 entrants), transition the tournament to `CANCELLING`/`CANCELLED` and run idempotent per-entrant (or small-batch) refund transactions keyed by `${tournamentId}_${uid}_refund` to avoid single-transaction write contention, while keeping final top-3 + organizer + platform settlement in a single atomic transaction.
2. **Durable Idempotency Keys:** Every financial endpoint and webhook handler must be idempotent:
   - Use Redis `SET idemp:<key> <val> NX EX 86400` as a fast-path duplicate guard, AND always enforce deterministic Firestore document IDs (e.g., `txRef`, `${tournamentId}_${uid}`, `${tournamentId}_${uid}_refund`, `webhookEventId`) inside `db.runTransaction` so Redis restarts or evictions can never allow double-spends or double-credits.
3. **Append-Only Ledger:** Never overwrite or delete transaction history. Record every movement as an immutable document with `type`, `crownsAmount`, `status`, `referenceId`, `createdAt`, and `completedAt`.
4. **Integer Math Only:** Compute platform cuts (`5%` tournament entry, `8%` withdrawal, `2%` purchase) and prize splits using integer `Math.floor` / remainder-safe rounding so `sum(payouts) + organizerCut + platformFee === totalEscrowPot` with zero Crown creation or loss.
5. **Tournament State Machine:** Enforce strict transitions:
   `DRAFT -> REGISTRATION_OPEN -> LOCKED -> IN_PROGRESS -> SETTLING -> COMPLETED` (or `CANCELLED` with 100% escrow refund). Reject entries, withdrawals, or payouts outside their permitted state.
6. **Webhook & Payment Verification:** Verify Didit `x-signature` HMAC-SHA256 on the captured raw request body (using `crypto.timingSafeEqual`) and Flutterwave `verif-hash` using `crypto.timingSafeEqual`, AND always re-verify Flutterwave deposits server-side via `/transactions/:id/verify` (`status`, `amount`, `currency`) before crediting Crowns. Fail closed if webhook secrets are missing in production.

---

## 4. Low-Cost, High-Scale Architecture (Redis + Firestore + Socket.IO)

To serve thousands of concurrent users cheaply on a small Node instance:

1. **Hot State in Redis, Cold State in Firestore:**
   - Keep live chess boards, clocks, matchmaking queues, presence, active tournament brackets, and rate-limit counters in **Redis**.
   - Flush to **Firestore** only on lifecycle boundaries (match created, match completed, tournament created/settled, wallet transaction).
2. **Zero Unbounded Firestore Reads:**
   - Never call `.collection('...').get()` without a strict `.limit()` or pagination cursor.
   - Cache public high-read endpoints (leaderboards, active tournament lists, public profiles) in **Redis** with short TTLs (30s–60s) + random **TTL jitter** (5–15s) to prevent thundering herds.
   - Use `.select(...)` field projections when only a subset of fields is needed.
3. **No Sequential Hotspots:** Use random UUIDs / Firestore auto-IDs for transactions, games, and ledger entries.
4. **Socket.IO Memory & Concurrency Discipline:**
   - Authenticate every socket in `io.use(...)` middleware before joining rooms.
   - Always clean up custom Maps/timers/listeners inside `socket.on('disconnect')`.
   - Rate-limit high-frequency socket events (`move`, `chat`, `rematch`, `join_queue`) per socket.
   - Emit lean plain objects (DTOs), never raw Firestore snapshots or circular structures.
   - Disable `perMessageDeflate` under high concurrency if RSS memory grows due to `zlib` fragmentation.
   - Prepare for horizontal scaling with `@socket.io/redis-adapter` (two separate pub/sub Redis clients).

---

## 5. Frontend Architecture (`apps/web` — Next.js 14 App Router)

1. **Server Components by Default:** Keep `"use client"` pushed down to interactive leaf components. Never expose admin credentials or server-only env vars to client components.
2. **Data Fetching & State:**
   - Use **TanStack React Query** (`useQuery` / `useMutation`) for server data and mutations. Avoid raw `fetch()`/`axios` inside `useEffect` when a React Query hook fits.
   - Use **Zustand** only for client session (`auth.store`), UI shell (`ui.store`), and live WebSocket board state (`game.store`). Do not duplicate server data in Zustand.
3. **Resilient UI States:** Every async page/widget must handle **Loading** (skeleton), **Error** (actionable retry), **Empty**, and **Unauthenticated** states cleanly—never leave blank screens or infinite skeletons.
4. **Component Discipline:** Keep components focused (< ~250 lines). Reuse UI primitives in `components/ui/` and brand tokens (`#0D1017`, `#C9A84C`). Ensure mobile responsiveness (`360px` width without horizontal overflow) and accessible touch targets (`>= 44px`).
5. **Navigation & Assets:** Use `next/link` and `next/navigation` (never raw `<a>` for internal routes). Use `next/image` where configured.

---

## 6. Testing & Verification Standards

1. **Test Critical Paths:** Every financial, matchmaking, PvP, or tournament change must cover: happy path, validation failure, unauthorized/IDOR attempt, duplicate/idempotent retry, and concurrent race condition (e.g., double-spend).
2. **Pre-Completion Gate:**
   - `pnpm --filter @checkmate/shared-types build` (if shared types changed)
   - `pnpm --filter @checkmate/api typecheck`
   - `pnpm --filter @checkmate/web typecheck`
   - Relevant automated simulation/test suites (`pnpm --filter @checkmate/api test:*`)
   - `code-reviewer` subagent sign-off with zero unresolved Critical/High issues.
