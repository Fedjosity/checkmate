# CheckMate Code & Architecture Standards

Goal: clean, safe, readable code that serves **thousands of concurrent players cheaply**.
**MUST** = never skip. **SHOULD** = skip only with a written reason.

---

## 1. One Rule, One Home (MUST)

Changing a business or technical rule should mean changing **one place**.

| Responsibility | Single Authoritative Home |
| :--- | :--- |
| Domain types, Zod-inferred contracts, ELO/Rank math, time controls, tournament payout math, socket event names | `packages/shared-types` *(extract `packages/money` or `packages/game-rules` only when a second runtime consumer justifies it)* |
| Crown balance changes & append-only ledger | `apps/api` ledger/wallet/tournament services inside `db.runTransaction` |
| Secrets, fees, limits, and environment values | `apps/api/src/config/env.config.ts` (validated at startup) |
| Errors and API response envelope | `AppError`, `success()`, `error()` |
| Web UI primitives & Grandmaster Noir tokens | `apps/web/components/ui/`, `apps/web/app/globals.css`, `tailwind.config.ts` |

- Prefer `type X = z.infer<typeof XSchema>` when a Zod schema defines a payload; never hand-write duplicate types that repeat a schema.
- Search before writing. Extend what exists instead of writing a second version.
- Share code when it is the **same rule**, not just similar-looking lines. If two things change for different reasons, keep them apart.
- No "flexible" helpers full of boolean flags. No layer or package with no current user.
- Build `packages/shared-types` first (`pnpm --filter @checkmate/shared-types build`) whenever shared code changes.

---

## 2. Readable Code & Type Safety (SHOULD / MUST)

- Names say what the thing does: `lockWagerForMatch`, not `handleData`.
- One job per function. Return early instead of deep nesting.
- Files stay under ~250 lines where practical; split by responsibility, not just to hit a number.
- Named constants instead of magic numbers. Comments explain **why**, not what.
- Delete dead and commented-out code.
- **MUST:** TypeScript `strict` enabled (plan enabling `noUncheckedIndexedAccess` cleanly per package). Zero `any`, `Record<string, any>`, `@ts-ignore`, or `@ts-expect-error` in new/refactored code — use `unknown` then narrow or parse with Zod.

---

## 3. Backend (`apps/api` — Express 5 + Socket.IO)

- **Strict Layering:**
  - `routes/*.routes.ts`: route paths, auth middleware, rate limiters, and Zod validation middleware only. Zero business logic.
  - `controllers/*.controller.ts`: thin HTTP adapters. Express 5 forwards rejected async handlers to the global error handler, so avoid redundant `try/catch` boilerplate in controllers unless translating a specific error.
  - `services/*.service.ts`: business logic, state machines, and Firestore/Redis data access.
- **Validation & Auth (MUST):**
  - Validate body, params, query, webhooks, and socket payloads with Zod. Reject or strip unknown fields; never pass raw `req.body` into Firestore `.set()` or `.update()`.
  - Derive `uid` strictly from the verified Firebase token (`req.user.uid` / `socket.data.uid`), never from `req.body` or URL params. Verify ownership/role before acting.
  - Admin actions require an explicit server-side role check and an audit record.
- **Logging Hygiene (MUST):** Use `logger` (Winston), never `console.log` in production paths. Never log tokens, webhook secrets, bank account numbers, KYC PII, or full authorization headers.

---

## 4. Money, Ledger & Tournament Escrow (MUST)

- **Atomic Transactions:** Every Crown balance change (1v1 wager lock/payout, deposit credit, two-phase withdrawal debit/refund, tournament entry, sponsor lock, refund, settlement) executes in one `db.runTransaction`: read, check `availableBalance >= amount`, then write balance **and** ledger entry together.
- **Transaction Purity:** Firestore transaction callbacks can retry multiple times. **Never** send emails, emit Socket.IO events, or call external HTTP APIs (Flutterwave/Didit/Resend) inside `db.runTransaction`.
- **Idempotency:** Each money operation uses a deterministic Firestore document ID (e.g., `txRef`, `${tournamentId}_${uid}_entry`, `${tournamentId}_${uid}_refund`, `webhookEventId`) created inside that same transaction. That Firestore record is the source of truth. Redis may cache a *completed* result, but must **never** mark a request as done before the Firestore transaction commits.
- **Immutable Ledger:** Ledger entries never change. A withdrawal's lifecycle status lives on a separate operation document; each money movement or reversal writes a new append-only ledger entry.
- **Integers Only:** All Crown amounts, fees (`0%` 1v1 rake, `2%` purchase, `5%` paid tournament entry, `8%` withdrawal, `<= 15%` organizer cut), and prize splits use integer math with explicit remainder rules. Assert and test `sum(payouts) + organizerCut + platformFee === totalEscrowPot`.
- **Reconciliation:** Run periodic/daily reconciliation comparing ledger sums vs. user balances vs. Flutterwave settlements. Alert on any discrepancy; never auto-correct silently.
- **Tournament State Machine:** `DRAFT -> REGISTRATION_OPEN -> LOCKED -> IN_PROGRESS -> SETTLING -> COMPLETED`. Cancellation transitions through `CANCELLING -> CANCELLED` with 100% refunds in small repeat-safe batches. Final podium + organizer + platform settlement runs in one atomic transaction.

---

## 5. Webhooks & KYC (MUST)

- Capture and verify the **raw request body**. Compare secrets and HMAC signatures with `crypto.timingSafeEqual`. If a webhook secret is missing in production, fail closed (`401`/`403`).
- **Flutterwave:** v3 sends the secret hash in `verif-hash`; v4 sends an HMAC in `flutterwave-signature` — match the API version in use. Before crediting Crowns, always re-verify server-side via Flutterwave's verify endpoint and match `status`, `amount`, `currency`, and `tx_ref` against **our own** pending record.
- **Didit KYC:** Follow current Didit webhook signature verification (prefer `X-Signature-V2` and reject timestamps older than 5 minutes). Reuse unexpired/unabandoned `kycSessionUrl`; clear it only on `Expired`/`Abandoned` webhook, 7-day fallback expiry, or `failed` status.
- Record processed webhook event IDs, respond quickly, and stay idempotent on retries and out-of-order deliveries.

---

## 6. Game Integrity (MUST)

- The server validates every move (`chess.js`) and owns the clock, checkmate/timeout detection, and result. Clients only display.
- Tag moves with match ID and move/ply number so duplicate and out-of-order socket events are safely ignored.
- On reconnect, the server sends the full authoritative game state (Socket.IO does not guarantee delivery by default).
- Live games must survive an API restart: persist active moves and clocks in Redis (with persistence enabled in production).
- Enforce explicit rules for disconnects, abandonment, and unrecoverable state (when to forfeit vs. void and refund).
- Settle each match exactly once, keyed deterministically by match ID.
- Record move timestamps for fair-play/anti-cheat review (Stockfish evaluation / collusion flagging).

---

## 7. Cost & Scale (Redis + Firestore + Socket.IO)

- **Hot State in Redis, Cold State in Firestore:** Keep live boards, clocks, matchmaking queues, presence, and rate-limit counters in Redis; write durable records to Firestore on lifecycle boundaries.
- **Money Never Waits:** Financial ledger and escrow records write to Firestore immediately — never "flushed later."
- **Bounded Queries:** Every Firestore list query has a `.limit()` (and cursor where paginated). Never read an entire collection.
- **Cached Public Reads:** Cache high-read public endpoints (leaderboards, public tournament lists, public profiles) in Redis for `30–60s` with random jitter (`5–15s`) and version-key invalidation on mutations.
- **IDs:** Use auto-IDs for high-volume records; deterministic IDs where idempotency requires them.
- **Socket.IO Discipline:** Authenticate sockets in `io.use(...)` before joining rooms, rate-limit high-frequency events (`move`, `chat`, `rematch`), and clean up Maps/timers/listeners on `disconnect`. Multi-instance scaling requires `@socket.io/redis-adapter` (and sticky sessions if HTTP long-polling is enabled).
- Load-test before claiming any capacity number.

---

## 8. Security & Platform Hygiene

- **Firestore Security Rules:** Deny by default. Clients can **never** directly write balances, ledger entries, games, results, roles, or KYC status. Test security rules with the Firebase Emulator. *(Admin SDK bypasses rules, so `apps/api` must still enforce every auth/ownership check.)*
- Commit `pnpm-lock.yaml` and keep dependencies patched.
- Run on a supported Node.js LTS and supported Next.js version. **Note: Next.js 14 is past security-fix support — plan the upgrade to Next.js 15/16 as its own dedicated task.**

---

## 9. Frontend (`apps/web` — Next.js App Router)

- Server Components by default; `"use client"` only on interactive leaves. Never expose server-only secrets to client code.
- TanStack React Query (`useQuery` / `useMutation`) for server data; Zustand only for auth session (`auth.store`), UI shell (`ui.store`), and live WebSocket board state (`game.store`).
- Every async view handles **Loading** (skeleton), **Error** (with Retry), **Empty**, and **Unauthenticated** states.
- Works cleanly at `360px` mobile width with zero horizontal overflow and `>= 44px` touch targets. Use `next/link` and `next/image`.
- Strictly follow CheckMate's **Grandmaster Noir** matte dark system (`#101216` rail, `#161920` canvas, `#1E222B` tiles, `#C9A84C` Antique Gold with `#8E732F` 3D lip on primary CTAs/active clocks).

---

## 10. Testing & Enforcement

Rules checked by tools are followed far more reliably than rules agents only read.

- **CI Gate (every PR):** install from lockfile (`--frozen-lockfile`), build `@checkmate/shared-types`, lint, typecheck, and run tests. Block merge on failure.
- **Lint Enforcement:** Ban `any`, `console.log`, floating promises, and cross-layer imports. Periodically check for duplicate/dead code (`knip` / `jscpd`).
- **Required Test Matrix for Money & Game Changes:** happy path, invalid input, wrong user/IDOR, idempotent retry, concurrent double-spend/race, and mid-flight failure.
- Test Firestore transactions and security rules on the Firebase Emulator, and verify contention behavior in staging.
- Require `code-reviewer` subagent pass with **zero open Critical or High findings**, plus human approval for money, auth, and security-rule changes.

---

## 11. Keeping This Useful

When an agent or developer repeats a mistake, add a lint rule or automated test first; if that is not possible, add one clear line here. Delete outdated rules immediately.
