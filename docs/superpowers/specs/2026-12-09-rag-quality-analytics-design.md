# Design Specification: RAG Quality & Usage Analytics

> **Status**: Draft — Pending Spec Review  
> **Date**: 2026-12-09  
> **Branch**: `feat/rag-quality-analytics`  
> **Scope**: Sub-Project 3 of 3 (`RAG Quality & Usage Analytics`)  
> **Compatibility**: Strictly additive; zero impact on SSE streaming latency, existing chat history, or dashboard metrics.

---

## 1. Overview & Goals

Instrument DocMind's RAG pipeline to capture retrieval quality, response latency, grounding/refusal rates, and provider usage per assistant turn, allow users to rate assistant responses with Thumbs Up / Thumbs Down in AI Chat, and display aggregated quality & usage insights on the Dashboard.

### Non-Regression & Governance Guarantees
* **Zero Streaming Delay**: Telemetry is persisted after `appendExchange` inside a guarded `try/catch` so a telemetry write error never aborts or degrades a RAG response.
* **User Isolation**: All `rag_query_logs` rows and analytics aggregations are strictly scoped to `req.user.id`.
* **Architecture & Design System Compliance**: Drizzle ORM + Zod validation per `AGENTS.md`; Swiss-precision cards, Recharts charts, and WCAG 2.1 AA contrast per `client/docs/DESIGN_SYSTEM.md`.

---

## 2. Shared Contracts (`shared/`)

### 2.1 Zod Schemas (`shared/src/schemas.ts`)
```ts
export const ragFeedbackValueSchema = z.enum(['up', 'down']).nullable();
export const ragFeedbackRequestSchema = z.object({
  feedback: ragFeedbackValueSchema,
});
```

### 2.2 TypeScript DTOs (`shared/src/types.ts`)
* `export type RagFeedbackValue = 'up' | 'down' | null;`
* Extend `ChatMessageDTO` with optional `feedback?: RagFeedbackValue;`.
* Add `RagAnalyticsDailyPointDTO` and `RagAnalyticsDTO`:
  ```ts
  export interface RagAnalyticsDailyPointDTO {
    date: string;
    queries: number;
    grounded: number;
    refusals: number;
  }

  export interface RagAnalyticsDTO {
    totalQueries: number;
    groundedRatePercent: number;
    refusalRatePercent: number;
    avgSimilarityPercent: number;
    avgFirstTokenMs: number;
    avgTotalMs: number;
    feedback: {
      up: number;
      down: number;
      satisfactionPercent: number | null;
    };
    providerBreakdown: {
      ollama: number;
      gemini: number;
    };
    dailyTrend: RagAnalyticsDailyPointDTO[];
  }
  ```

---

## 3. Database & Backend (`server/`)

### 3.1 Drizzle Schema (`server/src/core/db/schema.ts`)
* Add `ragQueryLogs = pgTable('rag_query_logs', ...)` with:
  * `id` (`uuid`, PK)
  * `userId` (`uuid`, FK `users.id` cascade)
  * `sessionId` (`uuid`, FK `chatSessions.id` set null)
  * `messageId` (`uuid`, unique, FK `chatMessages.id` cascade)
  * `provider` (`varchar(20)`, `'ollama' | 'gemini'`)
  * `retrievalMs` (`integer`), `firstTokenMs` (`integer`), `totalMs` (`integer`)
  * `retrievedChunks` (`integer`), `citedChunks` (`integer`)
  * `avgSimilarity` (`real`), `isRefusal` (`boolean`)
  * `feedback` (`varchar(10)`, nullable `'up' | 'down'`)
  * `createdAt` (`timestamptz`, defaultNow)
  * Index `idx_rag_logs_user_created` on `(userId, createdAt)`
* Generate Drizzle migration (`npx --workspace=server drizzle-kit generate`).

### 3.2 Instrumentation (`server/src/features/rag/context.orchestrator.ts`)
* Measure `retrievalMs`, `firstTokenMs` (on first emitted token), and `totalMs`.
* Compute `avgSimilarity` across retrieved chunks (`0` if empty), `citedChunks = emittedCitations.length`, and `isRefusal` (`chunks.length === 0` or refusal prefix with `0` citations).
* Persist via optional `ragAnalyticsService.recordQueryLog(...)` after `appendExchange` (non-blocking `try/catch`).

### 3.3 Endpoints & History Integration
* **`PATCH /api/v1/chat/messages/:id/feedback`**: Validates `uuidParamSchema` + `ragFeedbackRequestSchema`, verifies ownership via `rag_query_logs` / `chat_sessions`, updates `feedback`, returns `{ messageId, feedback }`.
* **`GET /api/v1/dashboard/rag-analytics`**: Returns `RagAnalyticsDTO` for the authenticated user over the last 7 days (zero-filled daily trend).
* **`history.repository.ts`**: Left-joins `ragQueryLogs.feedback` when loading `getSessionMessages` so resumed sessions preserve feedback state.

---

## 4. Frontend UI (`client/`)

### 4.1 AI Chat Feedback (`client/src/features/chat/`)
* Add `submitMessageFeedback(messageId, feedback)` in `chat.api.ts` and optimistic toggle support in `chatStore.ts` / `ChatView.tsx`.
* Render accessible **Thumbs Up / Thumbs Down** buttons (`aria-pressed`) below completed assistant turns in `ChatTurnItem.tsx`.

### 4.2 Dashboard Analytics (`client/src/features/dashboard/`)
* Add `fetchRagAnalytics()` in `dashboard.api.ts` and `useRagAnalytics()` in `useDashboard.ts`.
* Create `RagAnalyticsSection.tsx` rendered in `DashboardView.tsx` showing:
  * 4 summary metrics: Grounded Rate, Avg Similarity, Avg Latency, Satisfaction Rate.
  * 7-day Recharts `BarChart` (`grounded` vs `refusals`) and `Ollama` vs `Gemini` provider split, with a clean empty state when `totalQueries === 0`.

---

## 5. Error Handling & Testing

* **Server**: `ragAnalytics.test.ts` (service math, zero-query edge case, 7-day zero-fill, cross-user `404` on feedback, API endpoints) + `rag.api.test.ts` (telemetry recording on grounded & refusal turns, stream resilience if telemetry fails).
* **Client**: `ChatView.test.tsx` (Thumbs Up/Down toggle + `aria-pressed`) + `DashboardView.test.tsx` (`RagAnalyticsSection` KPIs, provider split, empty state).
* **Full Suite**: `npm run typecheck`, `npm test`, and `npm run build` across all workspaces.
