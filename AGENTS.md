# CheckMate — Master Agent & Engineering Constitution (`AGENTS.md`)

Real-money competitive chess platform (`100 Crowns = $1.00 USD`). A bug here can lose players' money.
Read this and [`docs/CODE_STANDARDS.md`](docs/CODE_STANDARDS.md) (plus matching skills in `.agents/skills/`) before making changes.

---

## 1. Stack & Workspace Map

| Workspace | Stack | Ownership |
| :--- | :--- | :--- |
| `packages/shared-types` | TypeScript | Single source of truth for domain types, Zod contracts, ELO/Rank engine (`rpToRank`, `getRankProgress`), time controls, tournament payout math (`calculateTournamentPayouts`), and API/Socket payloads. |
| `apps/api` | Node.js, Express 5, Socket.IO, Redis (`ioredis`), Firebase Admin (Firestore), Zod, Stockfish, Flutterwave, Didit, Resend | Authoritative chess engine, matchmaking, tournament escrow/brackets, wallet ledger, webhooks, and REST/WS APIs. |
| `apps/web` | Next.js 16 (App Router / Turbopack), React 19, Tailwind CSS, TanStack React Query, Zustand, `react-chessboard`, Firebase Web Auth, Playwright E2E | Game-first Grandmaster Noir UI (`#101216` rail, `#161920` canvas, `#1E222B` tiles, `#C9A84C` Antique Gold + `#8E732F` 3D lip, `Space Grotesk` + `JetBrains Mono`). |

---

## 2. Non-Negotiable Business & Financial Invariants

1. **Currency:** `100 Crowns = $1.00 USD` (integer Crowns or integer cents only — never floating-point money math).
2. **Fee Structure (env-configurable in `apps/api/src/config/env.config.ts`, never hardcoded):**
   - **1v1 PvP Match Rake:** `0%` (winner receives 100% of the wager pot).
   - **Crown Purchase Fee:** `2%` (`CROWN_PURCHASE_FEE_PERCENT`).
   - **Withdrawal / Payout Fee:** `8%` (`WITHDRAWAL_FEE_PERCENT`).
   - **Paid Tournament Entry Platform Fee:** `5%` (`TOURNAMENT_PLATFORM_FEE_PERCENT`).
   - **Max Organizer Cut:** `15%` cap (`MAX_ORGANIZER_CUT_PERCENT`).
3. **Tournament Engine (v1 Scope):**
   - **Single-Elimination Knockout** (`8, 16, 32, 64`), supporting **Player-Funded**, **Organizer-Funded (Sponsored / Freeroll)**, and **Official** (`isOfficial: true`).
   - **Strict Server Escrow:** Organizers never hold prize funds; payouts settle atomically on completion (`sum(payouts) + organizerCut + platformFee === totalEscrowPot`).
   - **Anti-Abuse:** Auto-cancel + 100% repeat-safe batch refund if minimum players are not met; organizers cannot join their own paid/prize tournaments; high-tier organizer limits require Didit KYC.
4. **KYC (Didit):** Reuse unexpired/unabandoned `kycSessionUrl`; clear only on `Expired`/`Abandoned` webhook, 7-day fallback expiry, or `failed` status.

---

## 3. Working Rules (Before Writing Code / Always / Ask First / Never)

### Before writing code
1. Search the repo for an existing function, type, schema, or component that already does the job.
2. Extend what exists instead of writing a second version.
3. If the same **rule** is needed in two places, move it to one shared home and update all callers.
4. For non-trivial changes, state your plan and the files you will touch first.

### Always
- Change balances only inside a Firestore `db.runTransaction` together with an append-only ledger entry — never run emails, socket emits, or external HTTP calls inside a transaction callback.
- Keep the server 100% authoritative for moves, clocks, results, and payouts.
- Validate every boundary input (HTTP, webhooks, sockets) with Zod and derive `uid` strictly from the verified Firebase token.
- Make every money operation idempotent via deterministic Firestore document IDs created inside the transaction.
- Add or update tests for every bug fix and every money or game-engine change.

### Ask first
- Changing fees, payout splits, ledger/game data shapes, Firestore security rules, or auth architecture.
- Adding a new dependency or a new workspace package.
- Data migrations, production deploys, or major framework upgrades (e.g., major Next.js / React / Express bumps).

### Never
- Introduce `any`, `@ts-ignore`, `@ts-expect-error`, empty `catch {}`, or `console.log` in production paths.
- Disable, skip, or weaken a test to make it pass.
- Commit secrets or log tokens, webhook secrets, bank details, or KYC PII.
- Touch production data or run production deploys without explicit user approval.

---

## 4. Mandatory Skill Routing

Read the matching skill file before starting work in that area:

| Task Area | Required Skill / Rule |
| :--- | :--- |
| Any code change (architecture, types, layering) | `.agents/skills/checkmate-code-standards/SKILL.md` + `docs/CODE_STANDARDS.md` |
| Auth, wallet, escrow, tournaments, webhooks, KYC | `.agents/skills/checkmate-security-financial-audit/SKILL.md` |
| Writing or running tests, concurrency & QA | `.agents/skills/checkmate-qa-testing/SKILL.md` + `.agents/rules/testing.md` |
| Firestore queries, Redis caching, Socket.IO, Next.js perf | `.agents/skills/checkmate-scale-performance/SKILL.md` + `.agents/rules/firebase-firestore.md` |
| UI design, layout, animations | `.agents/skills/ui-ux-pro-max/SKILL.md` + `ux-motion` |
| Next.js pages/components | `.agents/rules/next-js.md` |
| Express routes/controllers/services | `.agents/rules/node-js-express-js.md` |
| New / upgraded SDKs, frameworks, or 3rd-party products | `context7-mcp` (`resolve-library-id` + `query-docs`) + `search_marketplace` |

### New Tech & Anti-Hallucination Rule (MUST)
Whenever introducing, integrating, or upgrading **any** external product, SDK, framework, or cloud service (e.g., Upstash, Flutterwave, Didit, Next.js, Expo, Firebase, Railway, Playwright):
1. **Check installed skills first** (`.agents/skills/` and installed plugin skills).
2. **Search the Agent Marketplace** (`search_marketplace`) to see if an official plugin or skill already exists for that product.
3. **Verify current official docs live** using **Context7** (`resolve-library-id` → `query-docs`) or live web search — **never guess endpoints, headers, SDK signatures, or config flags from memory**.
4. For recurring CheckMate integrations, save a concise reusable skill in `.agents/skills/` so future agents follow the verified contract automatically.

---

## 5. Mandatory `code-reviewer` Subagent & Verification Gate

Before declaring **any** coding task complete:

1. **Invoke the independent `code-reviewer` subagent** (`invoke_subagent`) on all created/modified files to audit against CheckMate's 4 pillars:
   - Code Standards & Monorepo Hygiene
   - Security & Financial Integrity
   - Scale & Cost Guardrails
   - QA & Edge-Case Verification
2. **Auto-fix all Critical and High findings** before finishing.
3. **Run static verification & relevant tests from repo root:**
   ```bash
   pnpm --filter @checkmate/shared-types build   # if shared-types changed
   pnpm --filter @checkmate/api typecheck
   pnpm --filter @checkmate/web typecheck
   pnpm --filter @checkmate/web lint
   pnpm --filter @checkmate/api <test-script>    # relevant test:* scripts
   ```
4. Report what changed, what was run, the results, anything not verified, and a concise **CodeRabbit-AGY Review Summary**.
