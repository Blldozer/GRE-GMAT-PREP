# AXIOM — Adaptive GRE Score Maximization Engine (v3)

## What This Is

A multi-user adaptive GRE prep tool inspired by Math Academy's learning science architecture. Uses a knowledge graph with encompassing relationships, fractional implicit repetition, per-user learning speed calibration, and a structured diagnostic→drill→checkpoint loop to systematically eliminate weaknesses and push toward 340.

Three initial users. Each gets their own diagnostic profile, knowledge profile, mastery tracking, and personalized task selection.

**Target score: 340. 170Q / 170V.** Every missed question is a diagnosable, fixable error.

---

## Learning Science Foundation

This system is built on principles from Justin Skycak's work at Math Academy (documented in "The Math Academy Way"), adapted for GRE prep. The key insight: **an adaptive learning system should emulate the decisions of an expert tutor** by combining a knowledge graph (what does the tutor know about the subject?), a student model (what does the tutor know about the student?), and a task selection algorithm (what should the student work on next to maximize learning per unit time?).

### Core Cognitive Learning Strategies Implemented

1. **Mastery Learning**: Don't advance difficulty until you've demonstrated proficiency at the current level. Prerequisites must be solid before building on them.

2. **Spaced Repetition with Fractional Implicit Repetition (FIRe)**: Review previously learned material at optimal intervals. In hierarchical knowledge, practice on advanced topics "trickles down" to count as partial review of simpler component skills, dramatically reducing the total number of explicit reviews needed.

3. **Interleaving (Mixed Practice)**: Checkpoint tests and quizzes mix topics. This creates "desirable difficulty" that promotes superior retention and generalization compared to blocked practice (drilling the same type of problem repeatedly).

4. **The Testing Effect (Retrieval Practice)**: Being tested on material strengthens memory more than re-studying it. The system is fundamentally test-driven: you prove knowledge by solving problems, not by reading explanations.

5. **Minimizing Associative Interference**: Avoid teaching highly similar concepts back to back (e.g., permutations and combinations in the same session). Space related concepts apart to reduce confusion.

6. **Layering**: Move students forward to new topics as soon as prerequisites are mastered. New layers of knowledge that exercise prerequisite skills further ingrain existing knowledge, increasing structural integrity and making it easier to assimilate new material.

7. **Targeted Remediation**: When a student plateaus on a topic, don't just repeat the same drill. Trace back through the knowledge graph to identify the specific prerequisite gap causing the struggle, and remediate that gap directly.

---

## Core Design Principles

### 1. Train/Test Split

**Training data (use freely):**
- ETS sample questions PDF, math review, math conventions
- All textbook questions (Princeton Review 1,027 Questions, Math Workout, GRE Premium Prep, etc.)
- Community practice questions (testprepreview, thoughtco, magoosh samples)
- Vocabulary lists (all six sources)
- Exam design specifications
- AI-generated questions (built at build time using exam design specs)

**Holdout data (NEVER include in the tool):**
- ETS PowerPrep Online Practice Tests 1 & 2
- `gre-paper-practice-book.pdf`
- Any future official ETS practice material

### 2. Pre-Generated Question Bank with Full Explanations

Claude API generates questions at **build time**, not during sessions. Every question includes:

```json
{
  "question_text": "...",
  "choices": [{"label": "A", "text": "...", "is_correct": false}, ...],
  "correct_answer": "B",
  "explanation_correct": "B is correct because...",
  "explanation_wrong": {
    "A": "A is wrong because [specific error]...",
    "C": "C is wrong because [common trap]...",
    "D": "D is wrong because...",
    "E": "E is wrong because..."
  },
  "strategy_note": "When you see [pattern], the efficient approach is..."
}
```

Drilling is fully offline. No API calls during practice. The API fires again only for batch refills when the bank runs thin on a specific (topic, subtopic, difficulty) slot.

### 3. Khan Academy-Style Learning Loop

```
DIAGNOSTIC → MASTERY DASHBOARD → MINI DRILLS → CHECKPOINT TEST → RECALIBRATE → repeat
```

(Detailed flow described in The Learning Loop section below.)

### 4. Multi-User Support

Shared question bank + shared knowledge graph. Per-user: knowledge profile, response history, learning speeds, spaced repetition schedules, progression state.

---

## The Knowledge Graph

### Structure

The GRE content domain is encoded as a **directed knowledge graph** with two types of relationships:

1. **Prerequisite edges**: Topic A is a prerequisite for Topic B (you should learn A before B)
2. **Encompassing edges with weights**: Topic B encompasses Topic A with weight w ∈ (0, 1] (practicing B implicitly exercises A, with w representing the fraction of A that is practiced)

The graph is smaller than Math Academy's (they have thousands of topics; we have ~50 GRE subtopics). But the encompassings still matter enormously for efficient review.

### GRE Encompassing Graph

```
QUANT KNOWLEDGE GRAPH (prerequisite + encompassing relationships)
═══════════════════════════════════════════════════════════════

arithmetic/integers ──────────────────────────────────────┐
arithmetic/fractions_decimals ────────────────────────────┤
arithmetic/percents ←──(encompasses: fractions 0.6) ──────┤
arithmetic/ratios ←──(encompasses: fractions 0.7) ────────┤
arithmetic/exponents_roots ───────────────────────────────┤
arithmetic/number_properties ─────────────────────────────┘
    ↓ (all are prerequisites for algebra)                   
algebra/equations ←──(encompasses: integers 0.8, fractions 0.5)
algebra/inequalities ←──(encompasses: equations 0.7, number_properties 0.4)
algebra/functions ←──(encompasses: equations 0.6, coordinate_geometry 0.3)
algebra/coordinate_geometry ←──(encompasses: equations 0.8, lines_angles 0.3)
algebra/word_problems ←──(encompasses: equations 0.9, percents 0.5, ratios 0.6)
    ↓
geometry/lines_angles
geometry/triangles ←──(encompasses: lines_angles 0.5, equations 0.3)
geometry/circles ←──(encompasses: equations 0.3)
geometry/quadrilaterals ←──(encompasses: triangles 0.3, lines_angles 0.4)
geometry/polygons ←──(encompasses: triangles 0.4)
geometry/3d_geometry ←──(encompasses: circles 0.3, quadrilaterals 0.3)
    ↓
data_analysis/descriptive_stats ←──(encompasses: fractions 0.4, percents 0.5)
data_analysis/probability ←──(encompasses: fractions 0.7, counting 0.5)
data_analysis/counting ←──(encompasses: number_properties 0.3)
data_analysis/distributions ←──(encompasses: descriptive_stats 0.6, percents 0.4)
data_analysis/data_interpretation ←──(encompasses: percents 0.7, ratios 0.5, descriptive_stats 0.4)

CROSS-TYPE ENCOMPASSINGS (question types that exercise subtopics):
quantitative_comparison on any subtopic ←──(encompasses: that subtopic 0.6, number_properties 0.3)
  [QC problems always implicitly test number properties because you must consider special cases]
word_problems ←──(encompasses: the underlying math subtopic 0.8)
data_interpretation ←──(encompasses: the underlying computation subtopic 0.7)
```

```
VERBAL KNOWLEDGE GRAPH
═══════════════════════

vocabulary/text_completion_1blank ←──(encompasses: core vocabulary knowledge 1.0)
vocabulary/text_completion_2blank ←──(encompasses: text_completion_1blank 0.7)
vocabulary/text_completion_3blank ←──(encompasses: text_completion_2blank 0.6)
vocabulary/sentence_equivalence ←──(encompasses: core vocabulary knowledge 0.8)

reading_comprehension/detail ──────────────────────────────────┐
reading_comprehension/main_idea ←──(encompasses: detail 0.3) ──┤
reading_comprehension/inference ←──(encompasses: detail 0.5) ──┤
reading_comprehension/function ←──(encompasses: main_idea 0.4) │
reading_comprehension/strengthen_weaken ←──(encompasses: inference 0.6)
reading_comprehension/author_perspective ←──(encompasses: main_idea 0.3, inference 0.4)
```

### Why This Matters

When a user correctly completes a word problem drill on rate/time/distance (algebra/word_problems, difficulty 4), the system awards:
- Full repetition credit to `algebra/word_problems`
- 0.9 implicit credit to `algebra/equations`
- 0.6 implicit credit to `arithmetic/ratios`
- 0.5 implicit credit to `arithmetic/percents`
- Transitive trickle-down (discounted) through further encompassings

This means the user doesn't need a separate drill on basic equations if they're consistently doing well on word problems. **The system compresses review into the highest-level tasks that implicitly cover due reviews on lower-level skills** — exactly Math Academy's "repetition compression."

---

## The Student Model

### Knowledge Profile

Each user has a **knowledge profile**: for every node in the knowledge graph, how well do they know it?

This is measured as accumulated spaced repetition credit (similar to Math Academy's approach). More successful repetitions = higher credit = longer intervals before next review needed.

```
For each user, for each (topic, subtopic):
  rep_count: float       — accumulated spaced repetition credits (can be fractional due to FIRe)
  memory: float          — estimated current retention (decays over time)
  interval_days: float   — days until next review is ideally due
  last_rep_date: date    — when the last repetition occurred
  learning_speed: float  — per-user per-topic speed multiplier (calibrated from performance)
  star_rating: 0-5       — derived display value
```

### Per-User Learning Speed

Each user has a learning speed for each subtopic, calibrated from observed performance:

```
learning_speed = student_ability_factor / topic_difficulty_factor

Where:
  student_ability_factor = rolling accuracy on this subtopic (exponential moving average)
  topic_difficulty_factor = intrinsic difficulty of the subtopic (calibrated from aggregate data across all users)

Effects:
  speed > 1.0 → topic is easy for this student → spaced repetition advances faster, longer intervals
  speed = 1.0 → normal pace
  speed < 1.0 → topic is hard for this student → repetitions are more frequent, 
                 AND implicit repetition credit is DISCARDED in favor of forced explicit review
```

The "force explicit review when speed < 1.0" rule is directly from Math Academy: when a topic is difficult for a student relative to their ability, they often struggle to absorb implicit repetitions from more advanced topics, so they need direct practice.

### Mastery Levels (Star Ratings)

Derived from the knowledge profile for display:

```
★☆☆☆☆  Beginner    — rep_count < 1 OR accuracy < 40%
★★☆☆☆  Developing  — rep_count 1-2 AND accuracy 40-60%
★★★☆☆  Proficient  — rep_count 2-3 AND accuracy 60-75% AND highest_difficulty_passed >= 3
★★★★☆  Advanced    — rep_count 3-5 AND accuracy 75-90% AND highest_difficulty_passed >= 4
★★★★★  Expert      — rep_count 5+ AND accuracy > 90% AND highest_difficulty_passed = 5
```

---

## Spaced Repetition with Fractional Implicit Repetition

### Core Algorithm (adapted from Skycak's published high-level model)

```
After a learning task is completed (drill, checkpoint question, etc.):

For the directly-practiced topic:
  if passed:
    raw_delta = +1.0 * quality_factor  (quality_factor based on accuracy: all correct = 1.0, some wrong = 0.5)
  if failed:
    raw_delta = -1.0 * overdue_factor  (overdue_factor grows if review was severely overdue)

  rep_count = max(0, rep_count + learning_speed * raw_delta)
  memory = max(0, memory + raw_delta)

  Compute next interval: interval_days = base_interval * growth_rate^rep_count
    where base_interval ≈ 1 day, growth_rate ≈ 2.0 (doubles each successful rep)

For encompassed topics (trickle-down):
  Walk the encompassing graph downward from the practiced topic.
  For each encompassed topic reached:
    implicit_credit = raw_delta * product_of_weights_along_path
    
    if topic's learning_speed >= 1.0:
      rep_count += implicit_credit * early_discount_factor
      (early_discount_factor reduces credit if the review came before it was due)
    else:
      DISCARD implicit credit — force explicit review instead
      (student struggles with this topic, needs direct practice)

For encompassing topics (penalty flows upward on failure):
  if failed:
    Walk the encompassing graph UPWARD from the failed topic.
    For each encompassing topic reached:
      penalty = |raw_delta| * product_of_weights_along_path
      rep_count = max(0, rep_count - penalty)
      (if you can't do the component skill, you can't do the advanced skill either)
```

### Repetition Compression (Review Selection)

When selecting what to review, the system finds the **minimum set of tasks that covers all due reviews**:

```
1. Collect all topics where memory has decayed below threshold (review is due)
2. Sort by urgency (most overdue first)
3. For each due topic, check if it can be "knocked out" by an encompassing topic
   that is ALSO due or that could serve as a new learning task
4. Choose the smallest set of tasks that implicitly covers all due reviews
5. Prefer new lessons over explicit reviews when possible (layering principle:
   learning new material that encompasses due reviews is maximally efficient)
```

This is the "domino toppling" insight from Math Academy: choose tasks whose implicit repetitions cascade through the graph to cover as many due reviews as possible.

---

## The Diagnostic Algorithm

### Design (adapted from Math Academy's approach)

Rather than a flat 40-question test that samples uniformly, the diagnostic leverages the knowledge graph:

```
1. Start at medium difficulty (level 3) on a topic near the middle of the graph
2. If correct: infer positive evidence for that topic AND its prerequisites
   → Jump to a harder topic or a topic further up the graph
3. If wrong: infer negative evidence for that topic AND its post-requisites
   → Jump to an easier topic or a topic further down the graph
4. Use binary-search-like logic on the knowledge graph to find the "knowledge frontier"
   (the boundary between what the user knows and doesn't know)
5. Each answer provides information about multiple topics through graph inference,
   so the diagnostic needs far fewer questions than the number of topics

Evidence weighting:
- Correct answer: strong positive evidence for the tested topic, 
  decaying positive evidence for prerequisites (closer prereqs = stronger evidence)
- Wrong answer: strong negative evidence for the tested topic,
  decaying negative evidence for post-requisites
- Time taken: if correct but very slow, discount the positive evidence
  (might not know it well enough to build on)
```

**Target: 30-40 questions to estimate mastery across all ~50 subtopics.** This is feasible because graph inference allows each question to provide information about 3-5 related topics.

After diagnostic:
- Establish initial knowledge profile (rep_count, memory, star ratings for all subtopics)
- Identify the "knowledge frontier": topics the user is ready to learn/improve
- Identify any foundational gaps below expected level (e.g., an Econ major who has forgotten geometry basics)

---

## The Task Selection Algorithm

### What Should the Student Work on Next?

The system selects the **learning task that maximizes learning efficiency** (learning per unit of time):

```
1. REVIEW SELECTION (highest priority: don't let knowledge decay)
   - Collect all topics with due reviews (memory below threshold)
   - Apply repetition compression: find minimum task set that covers all due reviews
   - If possible, knock out reviews with NEW lessons (layering)
   - If not, schedule explicit review drills

2. NEW LEARNING (advance the knowledge frontier)
   - Find all subtopics where:
     a) All prerequisites are at ★★★ (Proficient) or above
     b) The subtopic itself is below ★★★★★ (Expert)
     c) There are unseen questions available at the appropriate difficulty
   - Among candidates, choose the one that:
     a) Has the lowest current mastery (biggest room for improvement)
     b) Maximizes implicit review coverage (encompasses the most due/soon-due topics)
     c) Respects associative interference: avoid topics too similar to what was drilled recently
   - If Quant gap to 170 > Verbal gap to 170: bias toward Quant tasks (and vice versa)

3. REMEDIATION (triggered by plateaus)
   - If student fails a mini drill twice in a row without improvement:
     → Trace back through knowledge graph to find the prerequisite(s) where they're getting stuck
     → Force a remedial drill on those specific prerequisites
     → Then re-attempt the original drill
```

### Mini Drill Design

- **4-6 questions** on ONE subtopic at a targeted difficulty
- **Untimed** — the goal is learning
- **Immediate feedback** after each question: full explanation (correct + all wrong + strategy note)
- Questions within a drill should be **varied** (different surface presentations of the same underlying concept, not carbon copies)
- After completing: summary + mastery update + next recommendation

### Checkpoint Test Design

Triggered after 3-4 mini drills. Implements **interleaving**:

- **10-15 questions**, **TIMED** (GRE pacing)
- **60%** from recently drilled topics (did learning stick under time pressure?)
- **30%** from previously mastered topics (retention check — interleaved review)
- **10%** stretch questions at +1 difficulty above current mastery (ceiling test)
- Questions drawn from **different subtopics** to prevent blocked practice
- Results update knowledge profile, recalculate star ratings, trigger repetition schedule updates

### Quiz Design (separate from checkpoint — pure audit)

Periodic quizzes (every 5-7 days) inspired by Math Academy's approach:

- Mix of topics selected from the knowledge profile, prioritizing:
  - Topics with the fewest recent quizzes
  - Topics not encompassed by other quizzable topics (avoids redundancy)
- Difficulty adapted to the student so expected accuracy is ~80%
  - If student scores > 85%: increase difficulty next quiz
  - If student scores < 70%: decrease difficulty
- When a student misses a quiz question: immediate remedial review on that topic

---

## The Learning Loop (Detailed)

```
┌─────────────────────────────────────────────────────────────┐
│  ONBOARDING                                                 │
│  1. Create account                                          │
│  2. Adaptive diagnostic (30-40 questions, graph-inferred)   │
│  3. Results: knowledge frontier identified, star ratings    │
│     set, foundational gaps flagged                          │
│                                                             │
│              ↓                                              │
│                                                             │
│  DAILY SESSION (recommended: 45-60 min)                     │
│                                                             │
│  Step 1: DUE REVIEWS (if any)                               │
│    System performs repetition compression:                   │
│    "You have 5 due reviews. These can be covered by         │
│     2 tasks (1 new lesson + 1 review drill)."               │
│    Complete the compressed review set.                       │
│    → Implicit repetitions trickle down, updating schedules  │
│                                                             │
│  Step 2: MINI DRILLS (2-3 per session)                      │
│    System recommends: lowest mastery subtopic that           │
│    maximizes learning efficiency (considering encompassings) │
│    "Recommended: Probability ★★☆ Difficulty 3"              │
│    [Start] or [Choose Different]                             │
│    4-6 questions, untimed, immediate rich feedback           │
│    After drill: mastery update + recommendation              │
│                                                             │
│  Step 3: CHECKPOINT TEST (after every 3-4 mini drills)      │
│    10-15 questions, timed, interleaved                       │
│    Results update knowledge profile globally                 │
│    "Your accuracy on Probability improved from 45% to 72%"  │
│    Star ratings recalculated                                 │
│                                                             │
│  Step 4: VOCAB REVIEW (5-10 min)                             │
│    Spaced repetition flashcards                              │
│    30 new words + all review-due words                       │
│                                                             │
│              ↓ (next day, loop back to Step 1)               │
│                                                             │
│  WEEKLY QUIZ                                                 │
│    Interleaved audit across all learned topics               │
│    Difficulty adapted to ~80% expected accuracy              │
│    Missed questions trigger immediate remediation            │
│                                                             │
│  SECTION SIMULATION (when 70%+ subtopics at ★★★+)           │
│    27 questions, strict time limit, unseen questions only    │
│    Score estimate based on accuracy by difficulty            │
│                                                             │
│  REGRESSION DETECTION (continuous)                           │
│    If any topic drops 1+ stars between checkpoints:          │
│    → Flag, force remedial drill before next checkpoint       │
│    If student plateaus on a drill (fails twice, no progress):│
│    → Trace prerequisite gap, remediate directly              │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

---

## Technical Architecture

### Stack
- **Frontend:** React (Vite) + Tailwind CSS
- **Backend / Database:** Supabase (PostgreSQL + Auth + Edge Functions)
- **AI Layer:** Anthropic Claude API (claude-sonnet-4-20250514) — BUILD TIME for question bank generation + batch refills
- **Data Pipeline:** Python scripts for parsing, extraction, generation

### Database Schema

```sql
-- ═══════════════════════════════════════════════
-- KNOWLEDGE GRAPH
-- ═══════════════════════════════════════════════

-- Nodes in the knowledge graph
CREATE TABLE knowledge_nodes (
  id TEXT PRIMARY KEY, -- e.g., 'quant/arithmetic/percents'
  section TEXT NOT NULL CHECK (section IN ('quant', 'verbal')),
  topic TEXT NOT NULL,
  subtopic TEXT NOT NULL,
  display_name TEXT NOT NULL, -- e.g., 'Percents'
  intrinsic_difficulty REAL DEFAULT 1.0, -- calibrated over time from aggregate user data
  description TEXT -- what this node covers
);

-- Prerequisite edges: learn A before B
CREATE TABLE prerequisites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_node TEXT NOT NULL REFERENCES knowledge_nodes(id), -- prerequisite
  to_node TEXT NOT NULL REFERENCES knowledge_nodes(id),   -- depends on prerequisite
  UNIQUE(from_node, to_node)
);

-- Encompassing edges: practicing B implicitly exercises A
CREATE TABLE encompassings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_node TEXT NOT NULL REFERENCES knowledge_nodes(id), -- advanced topic (B)
  child_node TEXT NOT NULL REFERENCES knowledge_nodes(id),  -- component skill (A)
  weight REAL NOT NULL CHECK (weight > 0 AND weight <= 1),  -- fraction of A exercised by B
  UNIQUE(parent_node, child_node)
);

-- ═══════════════════════════════════════════════
-- QUESTION BANK (shared across all users)
-- ═══════════════════════════════════════════════

CREATE TABLE questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id TEXT NOT NULL REFERENCES knowledge_nodes(id),
  question_type TEXT NOT NULL,
  -- Quant: 'quantitative_comparison', 'multiple_choice_single', 'multiple_choice_multi', 
  --        'numeric_entry', 'data_interpretation'
  -- Verbal: 'text_completion_1blank', 'text_completion_2blank', 'text_completion_3blank', 
  --         'sentence_equivalence', 'reading_comp_single', 'reading_comp_multi', 
  --         'reading_comp_select_in_passage'
  difficulty INTEGER NOT NULL CHECK (difficulty BETWEEN 1 AND 5),
  question_text TEXT NOT NULL,
  passage_text TEXT,
  choices JSONB NOT NULL,
  correct_answer TEXT NOT NULL,
  explanation_correct TEXT NOT NULL,
  explanation_wrong JSONB NOT NULL, -- {"A": "why wrong", "C": "why wrong (common trap)"}
  strategy_note TEXT,
  -- Encompassing metadata: which OTHER nodes does this question implicitly exercise?
  -- (Derived from the encompassing graph, but can be overridden per question)
  implicit_exercises JSONB, -- [{"node_id": "quant/arithmetic/percents", "weight": 0.7}]
  source TEXT NOT NULL CHECK (source IN ('ets_official', 'prep_book', 'community', 'ai_generated')),
  source_detail TEXT,
  is_holdout BOOLEAN DEFAULT FALSE,
  flagged BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ═══════════════════════════════════════════════
-- VOCABULARY (shared)
-- ═══════════════════════════════════════════════

CREATE TABLE vocabulary (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  word TEXT NOT NULL UNIQUE,
  definition TEXT NOT NULL,
  example_sentence TEXT,
  synonyms TEXT[],
  antonyms TEXT[],
  difficulty_tier TEXT CHECK (difficulty_tier IN ('basic', 'common', 'advanced', 'rare')),
  source TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ═══════════════════════════════════════════════
-- PER-USER STATE
-- ═══════════════════════════════════════════════

-- Per-user knowledge profile (one row per user per knowledge node)
CREATE TABLE user_knowledge (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  node_id TEXT NOT NULL REFERENCES knowledge_nodes(id),
  rep_count REAL DEFAULT 0, -- accumulated spaced repetition credits (fractional via FIRe)
  memory REAL DEFAULT 1.0, -- current estimated retention (decays over time)
  interval_days REAL DEFAULT 1.0, -- days until next review is ideally due
  last_rep_date TIMESTAMPTZ,
  learning_speed REAL DEFAULT 1.0, -- per-user per-topic calibrated speed
  total_attempted INTEGER DEFAULT 0,
  total_correct INTEGER DEFAULT 0,
  accuracy REAL DEFAULT 0.0,
  avg_time_seconds REAL,
  highest_difficulty_passed INTEGER DEFAULT 0,
  star_rating INTEGER DEFAULT 0 CHECK (star_rating BETWEEN 0 AND 5),
  UNIQUE(user_id, node_id)
);

-- Per-user vocabulary progress (spaced repetition)
CREATE TABLE user_vocab_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  vocabulary_id UUID NOT NULL REFERENCES vocabulary(id),
  ease_factor REAL DEFAULT 2.5,
  interval_days INTEGER DEFAULT 1,
  next_review_date DATE DEFAULT CURRENT_DATE,
  times_seen INTEGER DEFAULT 0,
  times_correct INTEGER DEFAULT 0,
  last_reviewed TIMESTAMPTZ,
  UNIQUE(user_id, vocabulary_id)
);

-- Per-user question responses
CREATE TABLE responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  question_id UUID NOT NULL REFERENCES questions(id),
  session_id UUID REFERENCES sessions(id),
  selected_answer TEXT NOT NULL,
  is_correct BOOLEAN NOT NULL,
  time_spent_seconds INTEGER,
  reviewed_explanation BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Per-user sessions
CREATE TABLE sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  session_type TEXT NOT NULL CHECK (session_type IN (
    'diagnostic', 'mini_drill', 'checkpoint_test', 'quiz', 'section_sim', 'vocab_review', 'remediation'
  )),
  section TEXT,
  focus_node_id TEXT REFERENCES knowledge_nodes(id),
  focus_difficulty INTEGER,
  question_count INTEGER,
  correct_count INTEGER,
  total_time_seconds INTEGER,
  completed BOOLEAN DEFAULT FALSE,
  -- For repetition compression tracking:
  reviews_knocked_out JSONB, -- list of node_ids that received implicit credit from this session
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Drill log for progression tracking
CREATE TABLE drill_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  session_id UUID REFERENCES sessions(id),
  node_id TEXT NOT NULL REFERENCES knowledge_nodes(id),
  difficulty INTEGER NOT NULL,
  accuracy REAL NOT NULL,
  learning_speed_after REAL, -- updated learning speed after this drill
  completed_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

## Content Domain Taxonomy (Knowledge Nodes)

### Quant (28 nodes)

```
quant/arithmetic/integers
quant/arithmetic/fractions_decimals
quant/arithmetic/percents
quant/arithmetic/ratios
quant/arithmetic/exponents_roots
quant/arithmetic/number_properties
quant/algebra/equations
quant/algebra/inequalities
quant/algebra/functions
quant/algebra/coordinate_geometry
quant/algebra/word_problems
quant/geometry/lines_angles
quant/geometry/triangles
quant/geometry/circles
quant/geometry/quadrilaterals
quant/geometry/polygons
quant/geometry/3d_geometry
quant/data_analysis/descriptive_stats
quant/data_analysis/probability
quant/data_analysis/counting
quant/data_analysis/distributions
quant/data_analysis/data_interpretation
```

### Verbal (10 nodes)

```
verbal/vocabulary/text_completion_1blank
verbal/vocabulary/text_completion_2blank
verbal/vocabulary/text_completion_3blank
verbal/vocabulary/sentence_equivalence
verbal/reading_comprehension/main_idea
verbal/reading_comprehension/detail
verbal/reading_comprehension/inference
verbal/reading_comprehension/function
verbal/reading_comprehension/strengthen_weaken
verbal/reading_comprehension/author_perspective
```

---

## Question Bank Generation Strategy

**Step 1:** Parse seed questions → tag with node_id, difficulty, question_type. Yield: ~150-500 questions.

**Step 2:** For each question, derive `implicit_exercises` from the encompassing graph (which other nodes does this question implicitly exercise?).

**Step 3:** Map coverage: for each (node_id, difficulty), count available questions. Flag gaps where count < 10.

**Step 4:** Batch-generate with Claude API using few-shot prompts from seeds + ETS design specs. Include full explanations. **Target: 800-1,200 questions minimum.**

**Step 5:** Spot-check 50 AI-generated questions for quality. Flag any bad ones.

---

## Frontend Pages

1. **Dashboard**: Mastery grid with stars, estimated score, recommended next task, streak/stats, countdown
2. **Diagnostic**: Adaptive 30-40 question assessment leveraging knowledge graph inference
3. **Mini Drill**: Focused subtopic practice, untimed, immediate rich feedback
4. **Checkpoint Test**: Timed, interleaved, updates knowledge profile globally
5. **Quiz**: Periodic audit, difficulty-adapted, immediate remediation on misses
6. **Section Simulation**: Full 27-question timed section, score estimate
7. **Vocab Review**: Spaced repetition flashcards
8. **Analytics**: Accuracy trends, star progression, checkpoint scores, time analysis, score projection, weak spots
9. **Manual Question Entry**: For adding textbook questions with full explanations

---

## Build Phases

### Phase 1: Knowledge Graph + Data Pipeline + Question Bank (Day 1-2)
- [ ] Define knowledge_nodes (all 32 nodes with descriptions)
- [ ] Define prerequisites and encompassings tables (the graph structure)
- [ ] Set up Supabase project with full schema
- [ ] Parse seed questions from training files, tag with node_ids
- [ ] Parse vocabulary lists (deduplicate across 6 sources)
- [ ] Derive implicit_exercises for each parsed question
- [ ] Identify coverage gaps, batch-generate with Claude API
- [ ] Target: 800+ questions, 2,000+ vocab words

### Phase 2: Core App + Diagnostic (Day 2-3)
- [ ] Scaffold React app (Vite + Tailwind + Supabase client)
- [ ] Auth: signup/login for multi-user
- [ ] Question rendering components (all types)
- [ ] Adaptive diagnostic: graph-inferred question selection, knowledge frontier detection
- [ ] Dashboard with mastery grid + recommendations
- [ ] Task selection algorithm (review compression + new learning + remediation)

### Phase 3: Learning Loop (Day 3-4)
- [ ] Mini drill flow with immediate feedback + full explanations
- [ ] Checkpoint test flow with interleaving + timing
- [ ] Spaced repetition engine with FIRe (implicit trickle-down)
- [ ] Learning speed calibration per user per node
- [ ] Mastery recalculation (star ratings, regression detection)
- [ ] Remediation triggers (plateau detection → prerequisite trace-back)

### Phase 4: Vocab + Simulation + Polish (Day 4-5)
- [ ] Vocab flashcard review with SM-2 spaced repetition
- [ ] Weekly quiz system (difficulty-adapted, remediation on miss)
- [ ] Section simulation (27 questions, strict timer, score estimate)
- [ ] Analytics page
- [ ] Manual question entry form
- [ ] Responsive design, loading states, error handling

### Phase 5: Bank Expansion (Ongoing)
- [ ] Enter textbook questions
- [ ] Monitor coverage, batch-generate refills
- [ ] Calibrate intrinsic_difficulty per node from aggregate user data
- [ ] Refine encompassing weights based on observed implicit repetition absorption

---

## Key References

- **The Math Academy Way** by Justin Skycak — full text freely available at: https://docs.google.com/document/d/1LLZK_34Oer9LwuqAv-pqxfXlR8n7V8zJ_MO323R7egI
- **Optimized, Individualized Spaced Repetition in Hierarchical Knowledge Structures** — https://justinmath.com/individualized-spaced-repetition-in-hierarchical-knowledge-structures/
- **How Math Academy's AI Works** — https://www.mathacademy.com/how-our-ai-works
- **Cognitive Science of Learning: Spaced Repetition** — https://justinmath.com/cognitive-science-of-learning-spaced-repetition/
- **ETS GRE Content and Structure** — https://www.ets.org/gre/score-users/about/general-test/content-structure.html
- **ETS GRE Guide to the Use of Scores** — https://www.ets.org/pdfs/gre/gre-guide-to-the-use-of-scores.pdf

---

## Success Criteria

1. **Knowledge graph with 32 nodes, 40+ encompassing edges, 50+ prerequisite edges** defined before first question is generated
2. **800+ tagged, fully-explained questions** in the bank before first user session
3. **Diagnostic accurately identifies knowledge frontier** (validated against known user profiles)
4. **Repetition compression demonstrably reduces review load** (users spend <30% of time on review, >70% on new learning)
5. **Mastery stars increase monotonically** across 2-week period for engaged users
6. **Score projection within 5 points** of official PowerPrep holdout scores
7. **Users take the real GRE and achieve target scores.** Ife targets 340.
