# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

AXIOM — Adaptive GRE Score Maximization Engine. Multi-user adaptive GRE prep tool built on Math Academy's learning science (knowledge graph, FIRe spaced repetition, interleaving). Target: 340 (170Q/170V).

## Commands

### App (React frontend)
```bash
cd app && npm run dev       # Start Vite dev server (localhost:5173)
cd app && npm run build     # TypeScript check + Vite production build
cd app && npm run lint      # ESLint
```

### Pipeline (data scripts, run with tsx)
```bash
cd pipeline
npm run seed-graph          # Insert 32 knowledge nodes + prerequisite/encompassing edges
npm run parse-vocab         # Parse 6 vocab text files → output/vocab-parsed.json
npm run seed-vocab          # Insert vocab into Supabase (batch 500)
npm run parse-questions     # Parse text-file questions → output/questions-parsed.json
npm run seed-questions      # Insert questions + derive implicit_exercises (batch 100)
npm run generate            # AI-generate questions with Claude Sonnet 4 (requires ANTHROPIC_API_KEY)
```

Pipeline must run in order: seed-graph → parse-vocab → seed-vocab → parse-questions → seed-questions → generate.

There is also `npm run parse-pdf` (parse-questions-pdf.ts) for PDF question parsing, and `pipeline/src/run-migration.ts` for applying the SQL migration directly via PostgreSQL pooler (requires `SUPABASE_DB_PASSWORD`).

### Database
SQL migration is at `supabase/migrations/001_initial_schema.sql`. Apply via Supabase MCP (`apply_migration`), Dashboard SQL Editor, or `tsx pipeline/src/run-migration.ts`. Supabase project ref: `rrxztyfzanxrphylsshx`.

## Environment Variables

**App** (`app/.env`) — prefixed with `VITE_` for Vite exposure:
- `VITE_SUPABASE_URL` — Supabase project URL
- `VITE_SUPABASE_ANON_KEY` — Supabase publishable key (`sb_publishable_...`)

**Pipeline** (`.env` at repo root, loaded via dotenv):
- `SUPABASE_URL` — same project URL
- `SUPABASE_SERVICE_ROLE_KEY` — server-side key (`sb_secret_...`)
- `ANTHROPIC_API_KEY` — for `npm run generate`
- `SUPABASE_DB_PASSWORD` — only for run-migration.ts

## Architecture

**Monorepo** with two workspaces (`package.json` at root):
- `app/` — React 19 + Vite 7 + Tailwind v4 + Supabase client + react-router-dom v7
- `pipeline/` — Node/TypeScript data scripts (tsx runner, no compile step)

### Frontend Structure (`app/src/`)
- **pages/** — Route components. `MiniDrill` and `Analytics` are fully implemented; `Dashboard`, `Diagnostic`, `CheckpointTest`, `Quiz`, `SectionSim`, `VocabReview`, `QuestionEntry` are placeholders.
- **components/** — `QuestionRenderer` (handles all 10+ question types), `FeedbackPanel`, `MasteryMap`, `StarRating`, `ProgressDots`, `Timer`, `Layout`, `ProtectedRoute`.
- **hooks/** — `useAuth` (Supabase auth state), `useKeyboard` (global shortcuts), `useQuestions` (fetch with filters), `useUserKnowledge` (fetch/update user_knowledge).
- **lib/** — Core algorithms (see below). Also `supabase.ts` (client init).
- **types/index.ts** — All TypeScript interfaces matching the DB schema.

### Routing (`App.tsx`)
React Router v7 BrowserRouter. All routes except `/login` are wrapped in `ProtectedRoute` (redirects to `/login` if unauthenticated) and `Layout`. Dynamic route: `/drill/:nodeId` accepts `?difficulty=N` query param.

### Knowledge Graph
32 nodes (22 quant + 10 verbal) connected by **prerequisite edges** (learn A before B) and **encompassing edges with weights** (practicing B implicitly exercises A at weight w ∈ (0,1]). The encompassing graph enables Fractional Implicit Repetition (FIRe) — practicing an advanced topic gives partial spaced-rep credit to all its component skills, reducing explicit review load.

### Core Algorithms (`app/src/lib/`)
- **spaced-repetition.ts** — FIRe engine. On correct: +1.0 credit to direct node, trickle-down implicit credit through encompassing graph (product of weights). On fail: penalty propagates upward. If `learning_speed < 1.0` for a node, implicit credit is discarded (forces explicit review). Interval = 2^rep_count days.
- **diagnostic.ts** — Binary-search on knowledge graph. Starts at difficulty 3, mid-graph. 40 questions max or until all nodes at confidence > 0.7. Each answer propagates decaying evidence to prerequisites (correct) or post-requisites (wrong). Outputs initial `user_knowledge` for all 32 nodes.
- **task-selection.ts** — Priority: (1) due reviews compressed via encompassing graph (minimum covering set, memory < 0.5 threshold), (2) new learning at knowledge frontier (prerequisites at 3+ stars), (3) remediation (2+ consecutive failures → trace prerequisite gap). Biases toward section with lower average mastery.
- **learning-speed.ts** — Per-user per-node EMA (α=0.3) of accuracy / intrinsic difficulty. Range [0.2, 3.0]. Speed < 1.0 forces explicit review.
- **score-estimation.ts** — 70% star_rating + 30% accuracy → mastery per section → GRE score (130 + mastery × 40).

### Pipeline Internals
- **parse-questions-txt.ts** — Infers `node_id` from content keywords and `question_type` from format. Supports standard (QUESTION N:) and reading comprehension (PASSAGE N:) formats.
- **utils/implicit-exercises.ts** — BFS traversal of encompassing graph; accumulates weight products along paths, prunes at < 0.05. Used by seed-questions and generate to tag every question.
- **generate-questions.ts** — Targets 15 questions per (node_id, difficulty) cell. Fetches 3 existing questions as few-shot examples. 3 concurrent API calls with 1s delay between batches. Validates output before insertion.
- Source data lives in `files/` (6 vocab .txt files + 4 question .txt files + reference PDFs).

### Question Bank
Pre-generated at **build time** with Claude API. No API calls during practice sessions. Every question has: `explanation_correct`, `explanation_wrong` (per choice), `strategy_note`, and `implicit_exercises` (derived from encompassing graph).

### Database Schema (10 tables)
Shared: `knowledge_nodes`, `prerequisites`, `encompassings`, `questions`, `vocabulary`.
Per-user (RLS enforced): `user_knowledge`, `user_vocab_progress`, `responses`, `sessions`, `drill_log`.

## Key Constraints

- **Train/test split**: `gre-paper-practice-book.pdf` and PowerPrep 1&2 are HOLDOUT — never parse or include in the question bank.
- **Supabase keys use new format**: `sb_publishable_...` (client, replaces anon) and `sb_secret_...` (server, replaces service_role). Drop-in compatible with `createClient()`.
- **All algorithms run client-side** — 3 users, 32-node graph. No Edge Functions needed.
- **Tailwind v4** — Uses CSS `@theme` block in `app/src/index.css`, no `tailwind.config.js`.
- **No tests exist yet** — there is no test framework configured in either workspace.

## Design Rules

- Dark mode only. Background: `#0D0F11`. Single accent: `#4A9EF5`. Full palette defined in `app/src/index.css` @theme block.
- Drill screen = sacred space: nothing but the question. No sidebar, no chrome.
- Feedback shows the user's wrong answer explanation FIRST, others collapsed.
- Star colors: red(1) → orange(2) → amber(3) → green(4) → blue(5). Only animation in the app.
- Keyboard-first: A-E select, Enter submit, Space expand, D/V/C from dashboard.
- No gamification, badges, social features, tutorials, push notifications, or animations beyond star upgrades.
- Typography: Inter for all text, JetBrains Mono for numeric entry/math only.
- Instant page transitions (no animated slides). Design reference points: MonkeyType, Linear, Chess.com analysis board.
