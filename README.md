# Log Triage Playcards

A playbook-driven security log triage application that evaluates pasted log batches against standardized escalation guidelines and generates color-coded, multi-card triage playcards.

## What It Does

Instead of manually sifting through noisy logs and guessing severity levels, paste a multi-source log snippet (authentication alerts, WAF events, network reconnaissance, endpoint logs) to get structured, repeatable **4-part Playcards**:

1. **Severity Rating & Color:** `SEV-1` (Red), `SEV-2` (Orange), `SEV-3` (Yellow), or `SEV-4` (Blue) with automatic `+1` severity modifiers.
2. **Short Read:** 1–2 plain-English sentences summarizing what happened and whether it was blocked or successful.
3. **Plain-Language Warning Signs:** Human-readable red flags mapped back to verbatim log excerpts.
4. **What To Do Next:** Prioritized verification steps, escalation target, and a one-click **Copy Escalation Note** button.

## System Architecture

The application separates strict, repeatable rules (handled in deterministic TypeScript) from judgment-based log correlation (handled by the LLM) to keep triage outputs consistent and trustworthy.

```text
[User Pastes Logs + Context Toggles]
                 │
                 ▼
┌─────────────────────────────────────────┐
│  1. Deterministic Pre-Processor (TS)    │
│  • Parse timestamps & anchor latest 24h │
│  • Flag if no timestamps found          │
│  • Strip out-of-scope (CPU/RAM/health)  │
└────────────────┬────────────────────────┘
                 │ (Cleaned Logs + Metadata)
                 ▼
┌─────────────────────────────────────────┐
│  2. Triage Engine (LLM + Playbook JSON) │
│  • Correlate multi-source lines         │
│  • Match scenarios & apply +1 modifiers │
│  • Generate structured multi-card JSON  │
└────────────────┬────────────────────────┘
                 │ (Raw Playcards)
                 ▼
┌─────────────────────────────────────────┐
│  3. Post-Generation Validator (TS)      │
│  • Validate Zod schema & business rules │
│  • Sort SEV-1 → SEV-4                   │
│  • Retry once on failure                │
└────────────────┬────────────────────────┘
                 │ (Verified Result)
                 ▼
┌─────────────────────────────────────────┐
│  4. Persistence (PostgreSQL)            │
│  • Save TriageRun + Playcards (user_id) │
└────────────────┬────────────────────────┘
                 │
                 ▼
      [Render Multi-Card UI]
```

### How It Works

1. **Deterministic Pre-Processor:** Before the AI ever sees the logs, plain TypeScript parses timestamps across common formats, anchors the batch to the latest 24-hour window (trimming older entries with a notice), alerts if no timestamps exist, and strips out-of-scope infrastructure health lines (CPU, memory, disk, routine heartbeats).
2. **Triage Engine:** The cleaned logs and optional analyst context flags (*Production Asset*, *Privileged/VIP User*, *Active Maintenance*) are evaluated against the structured `playbook.json` scenarios. Related lines are grouped into one incident, while unrelated issues are split into separate playcards.
3. **Post-Generation Validator:** Every generated playcard is checked against a strict Zod schema and business rules—enforcing exact severity-to-color mappings, verifying that evidence excerpts actually exist in the input logs, and sorting cards from `SEV-1` (Red) down to `SEV-4` (Blue).
4. **Persistence:** Results are saved atomically in PostgreSQL using a one-to-many (`triage_runs` → `playcards`) relational schema scoped per user. Only batch metadata and key evidence excerpts are stored—avoiding database bloat from full raw log dumps.

## Key Features (v1)

* **Deterministic Pre-Processing:** Anchors analysis to the latest 24-hour window found in the logs, alerts if no timestamps are present, and strips out-of-scope system health lines before AI evaluation.
* **Multi-Card Output:** Correlates related log lines into a single incident card while splitting distinct issues into separate cards sorted from `SEV-1` to `SEV-4`.
* **Post-Generation Validation:** Enforces strict Zod schemas, verifies evidence excerpts against input logs, and normalizes severity-to-color mappings.
* **Per-User Run History:** Persists triage metadata and generated playcards in PostgreSQL with severity filtering.

## Tech Stack

* **Frontend & API:** SvelteKit (Svelte 5) + TypeScript + Tailwind CSS
* **AI & Validation:** Vercel AI SDK (`ai`, `@ai-sdk/google`) + Zod
* **Database:** PostgreSQL + Drizzle ORM

## Local Setup

### 1. Prerequisites

* Node.js 20+
* Docker (for local PostgreSQL)
* A Google AI Studio API key (`GOOGLE_GENERATIVE_AI_API_KEY`)

### 2. Start PostgreSQL

```bash
docker run --name triage-pg \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=triage_app \
  -p 5436:5432 \
  -d postgres:16
```

### 3. Configure Environment Variables

Copy `.env.example` to `.env` and add your API key:

```env
DATABASE_URL=postgres://postgres:postgres@localhost:5436/triage_app
GOOGLE_GENERATIVE_AI_API_KEY=your_api_key_here
```

### 4. Install, Push Schema & Run

```bash
npm install
npx drizzle-kit push
npm run dev
```

Open `http://localhost:5173` and click **Load Sample Logs** → **Generate Playcards** to test the full pipeline.

## Roadmap (v2)

* Expand `src/lib/data/playbook.json` with Cloud IAM and identity misconfiguration scenarios.
* Add full user authentication for multi-analyst environments.
* Support optional log file uploads and RAG-backed playbook retrieval as scenarios grow.