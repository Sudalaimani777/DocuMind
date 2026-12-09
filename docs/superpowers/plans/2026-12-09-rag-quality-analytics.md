# RAG Quality & Usage Analytics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Instrument DocMind's RAG pipeline with per-turn retrieval, latency, grounding, and provider telemetry, add Thumbs Up / Thumbs Down feedback on assistant messages in AI Chat, and display aggregated RAG Quality & Usage analytics on the Dashboard.

**Architecture:** Add shared Zod schemas and DTOs (`RagFeedbackValue`, `RagAnalyticsDTO`) in `@documind/shared`. Create a `rag_query_logs` Drizzle table (`users` cascade, `chat_sessions` set null, `chat_messages` unique cascade) with a generated SQL migration. Instrument `ContextOrchestrator` to record metrics non-blockingly after `appendExchange`, expose `PATCH /api/v1/chat/messages/:id/feedback` and `GET /api/v1/dashboard/rag-analytics`, and add feedback buttons in `ChatTurnItem` plus `RagAnalyticsSection` in `DashboardView`.

**Tech Stack:** TypeScript 5.7, Zod, Drizzle ORM (`pgTable`), Vitest, Express, React 19, TanStack Query, Zustand, Recharts, Tailwind CSS.

**Spec:** [2026-12-09-rag-quality-analytics-design.md](file:///c:/Users/SudalaimaniKannan/Documents/Codings/Projects/DocuMind/docs/superpowers/specs/2026-12-09-rag-quality-analytics-design.md)

## Global Constraints

* Zero Docker or containerization configs.
* Telemetry persistence in `ContextOrchestrator` must be wrapped in `try/catch` so telemetry errors never break or delay SSE streaming.
* Strict per-user isolation (`userId`) on all `rag_query_logs` queries and feedback mutations.
* Follow `AGENTS.md` and `client/docs/DESIGN_SYSTEM.md`; **never run `git commit` or `git push` without explicit developer approval**.

## Review Focus

1. **Telemetry failure during RAG stream**: `recordQueryLog` rejects/throws → chat response and `done` SSE event must still succeed.
2. **Cross-user feedback mutation**: User B sends `PATCH /api/v1/chat/messages/:id/feedback` for User A's message → must return `404 Not Found`.
3. **Zero-query empty state**: New user with `0` RAG queries → `GET /api/v1/dashboard/rag-analytics` returns `0` rates, `satisfactionPercent: null`, and a 7-day zero-filled `dailyTrend`; `RagAnalyticsSection` renders a clean empty state without NaN/divide-by-zero.
4. **Feedback toggle-off**: Clicking an already-active Thumbs Up (or Thumbs Down) sends `feedback: null` and clears `aria-pressed`.
5. **Pre-analytics legacy assistant message**: Rating an older assistant message that has no `rag_query_logs` row yet → verifies session ownership and upserts/records feedback cleanly without `500`.

---

### Task 1: Shared Contracts (`shared/`)

**Files:**
- Modify: `shared/src/schemas.ts`
- Modify: `shared/src/types.ts`
- Test: `shared/tests/schemas.test.ts`

**Interfaces:**
- Produces: `ragFeedbackValueSchema`, `ragFeedbackRequestSchema`, `RagFeedbackValue`, `RagAnalyticsDailyPointDTO`, `RagAnalyticsDTO`, `ChatMessageDTO.feedback?`

- [ ] **Step 1: Write failing tests in `shared/tests/schemas.test.ts`**

Test `ragFeedbackRequestSchema` accepts `{ feedback: 'up' }`, `{ feedback: 'down' }`, `{ feedback: null }`, and rejects `{ feedback: 'invalid' }`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test --workspace=shared`
Expected: FAIL (`ragFeedbackRequestSchema` not exported).

- [ ] **Step 3: Implement schemas & DTOs in `shared/src/schemas.ts` and `shared/src/types.ts`**

Add `ragFeedbackValueSchema`, `ragFeedbackRequestSchema`, `RagFeedbackValue`, `RagAnalyticsDailyPointDTO`, `RagAnalyticsDTO`, and optional `feedback?: RagFeedbackValue` on `ChatMessageDTO`.

- [ ] **Step 4: Run tests and build `shared`**

Run: `npm test --workspace=shared; npm run build --workspace=shared; npm run typecheck --workspace=shared`
Expected: PASS and exit 0.

---

### Task 2: Drizzle Schema & Migration (`server/`)

**Files:**
- Modify: `server/src/core/db/schema.ts`
- Generate: `server/drizzle/0005_*.sql` (via `npx --workspace=server drizzle-kit generate`)
- Test: `server/tests/db.test.ts`

- [ ] **Step 1: Add `ragQueryLogs` table and relations to `server/src/core/db/schema.ts`**

Include `id`, `userId`, `sessionId`, `messageId` (unique FK to `chatMessages.id` cascade), `provider`, `retrievalMs`, `firstTokenMs`, `totalMs`, `retrievedChunks`, `citedChunks`, `avgSimilarity` (`real`), `isRefusal` (`boolean`), `feedback`, `createdAt`, and `idx_rag_logs_user_created`.

- [ ] **Step 2: Generate Drizzle migration and verify schema tests**

Run: `npx --workspace=server drizzle-kit generate; npx --workspace=server vitest run tests/db.test.ts; npm run typecheck --workspace=server`
Expected: Migration SQL generated and `db.test.ts` + `typecheck` PASS.

---

### Task 3: `RagAnalyticsRepository` & `RagAnalyticsService` (`server/`)

**Files:**
- Create: `server/src/features/rag/ragAnalytics.repository.ts`
- Create: `server/src/features/rag/ragAnalytics.service.ts`
- Test: `server/tests/ragAnalytics.test.ts`

**Interfaces:**
- Produces: `IRagAnalyticsRepository`, `DrizzleRagAnalyticsRepository`, `RagAnalyticsService` (`recordQueryLog`, `setMessageFeedback`, `getAnalyticsForUser`)

- [ ] **Step 1: Write failing unit tests in `server/tests/ragAnalytics.test.ts`**

Test:
- Zero-query user returns `totalQueries: 0`, `groundedRatePercent: 0`, `satisfactionPercent: null`, and 7 zero-filled `dailyTrend` days.
- Aggregates `groundedRatePercent`, `refusalRatePercent`, `avgSimilarityPercent`, `avgFirstTokenMs`, `avgTotalMs`, `feedback` (`up`, `down`, `satisfactionPercent`), and `providerBreakdown`.
- `setMessageFeedback` updates feedback for owned message and throws `NotFoundError` for missing/cross-user message.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx --workspace=server vitest run tests/ragAnalytics.test.ts`
Expected: FAIL (files do not exist).

- [ ] **Step 3: Implement `ragAnalytics.repository.ts` and `ragAnalytics.service.ts`**

- [ ] **Step 4: Run test to verify it passes**

Run: `npx --workspace=server vitest run tests/ragAnalytics.test.ts; npm run typecheck --workspace=server`
Expected: PASS.

---

### Task 4: Instrument `ContextOrchestrator` & Wire Feedback + Analytics Routes (`server/`)

**Files:**
- Modify: `server/src/features/rag/context.orchestrator.ts`
- Modify: `server/src/features/chat-history/history.repository.ts` (left-join `ragQueryLogs.feedback` onto `ChatMessageDTO.feedback`)
- Modify: `server/src/features/chat-history/history.service.ts`
- Modify: `server/src/features/chat-history/history.controller.ts`
- Modify: `server/src/features/chat-history/history.routes.ts` (`PATCH /sessions` sibling: `PATCH /messages/:id/feedback`)
- Modify: `server/src/features/dashboard/dashboard.service.ts`
- Modify: `server/src/features/dashboard/dashboard.controller.ts`
- Modify: `server/src/features/dashboard/dashboard.routes.ts` (`GET /rag-analytics`)
- Modify: `server/src/app.ts`
- Test: `server/tests/rag.api.test.ts`, `server/tests/ragAnalytics.test.ts`, `server/tests/dashboard.test.ts`

- [ ] **Step 1: Write failing tests in `rag.api.test.ts`, `ragAnalytics.test.ts`, `dashboard.test.ts`**

Test:
- `ContextOrchestrator` records `rag_query_logs` on grounded & refusal turns, and continues streaming normally if `recordQueryLog` rejects.
- `PATCH /api/v1/chat/messages/:id/feedback` validates body and returns `{ messageId, feedback }` (or `404` for unowned).
- `GET /api/v1/dashboard/rag-analytics` returns `RagAnalyticsDTO`.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx --workspace=server vitest run tests/rag.api.test.ts tests/ragAnalytics.test.ts tests/dashboard.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement instrumentation, endpoints, and `app.ts` wiring**

- [ ] **Step 4: Run server tests and typecheck**

Run: `npx --workspace=server vitest run tests/rag.api.test.ts tests/ragAnalytics.test.ts tests/dashboard.test.ts tests/history.api.test.ts; npm run typecheck --workspace=server`
Expected: PASS.

---

### Task 5: Client AI Chat Feedback UI (`client/`)

**Files:**
- Modify: `client/src/features/chat/api/chat.api.ts`
- Modify: `client/src/features/chat/store/chatStore.ts`
- Modify: `client/src/features/chat/components/ChatTurnItem.tsx`
- Modify: `client/src/features/chat/views/ChatView.tsx`
- Test: `client/tests/ChatView.test.tsx`

- [ ] **Step 1: Write failing test in `client/tests/ChatView.test.tsx`**

Verify clicking Thumbs Up / Thumbs Down calls `PATCH /chat/messages/:id/feedback`, toggles `aria-pressed`, and clicking again sends `null`.

- [ ] **Step 2: Run test to verify failure**

Run: `npx --workspace=client vitest run tests/ChatView.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `submitMessageFeedback`, `setMessageFeedback` in `chatStore.ts`, and Thumbs Up/Down buttons in `ChatTurnItem.tsx` + `ChatView.tsx`**

- [ ] **Step 4: Run test and typecheck**

Run: `npx --workspace=client vitest run tests/ChatView.test.tsx; npm run typecheck --workspace=client`
Expected: PASS.

---

### Task 6: Client Dashboard RAG Quality & Usage Section (`client/`)

**Files:**
- Modify: `client/src/features/dashboard/api/dashboard.api.ts`
- Modify: `client/src/features/dashboard/hooks/useDashboard.ts`
- Create: `client/src/features/dashboard/components/RagAnalyticsSection.tsx`
- Modify: `client/src/features/dashboard/views/DashboardView.tsx`
- Test: `client/tests/DashboardView.test.tsx`

- [ ] **Step 1: Write failing tests in `client/tests/DashboardView.test.tsx`**

Verify `RagAnalyticsSection` renders Grounded Rate, Avg Similarity, Avg Latency, Satisfaction Rate, Provider Split (`Ollama` / `Gemini`), and a clean empty state when `totalQueries === 0`.

- [ ] **Step 2: Run test to verify failure**

Run: `npx --workspace=client vitest run tests/DashboardView.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `fetchRagAnalytics`, `useRagAnalytics`, `RagAnalyticsSection.tsx`, and mount in `DashboardView.tsx`**

- [ ] **Step 4: Run test and typecheck**

Run: `npx --workspace=client vitest run tests/DashboardView.test.tsx; npm run typecheck --workspace=client`
Expected: PASS.

---

### Task 7: Cross-Workspace Verification

- [ ] **Step 1: Run `npm run typecheck`** across all workspaces → exit 0.
- [ ] **Step 2: Run `npm test --workspace=shared`, `npm test --workspace=server`, `npm test --workspace=client`** → all pass.
- [ ] **Step 3: Run `npm run build`** → exit 0.
- [ ] **Step 4: Present summary and ask developer for git commit approval (per `AGENTS.md`).**
