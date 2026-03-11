-- =============================================
-- 001_initial_schema.sql
-- Initial database schema for GRE & GMAT Prep
-- =============================================

-- =============================================
-- KNOWLEDGE GRAPH
-- =============================================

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

-- =============================================
-- QUESTION BANK (shared across all users)
-- =============================================

CREATE TABLE questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id TEXT NOT NULL REFERENCES knowledge_nodes(id),
  question_type TEXT NOT NULL,
  difficulty INTEGER NOT NULL CHECK (difficulty BETWEEN 1 AND 5),
  question_text TEXT NOT NULL,
  passage_text TEXT,
  choices JSONB NOT NULL,
  correct_answer TEXT NOT NULL,
  explanation_correct TEXT NOT NULL,
  explanation_wrong JSONB NOT NULL,
  strategy_note TEXT,
  implicit_exercises JSONB,
  source TEXT NOT NULL CHECK (source IN ('ets_official', 'prep_book', 'community', 'ai_generated')),
  source_detail TEXT,
  is_holdout BOOLEAN DEFAULT FALSE,
  flagged BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================
-- VOCABULARY (shared)
-- =============================================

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

-- =============================================
-- PER-USER STATE
-- =============================================

-- Per-user knowledge profile (one row per user per knowledge node)
CREATE TABLE user_knowledge (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  node_id TEXT NOT NULL REFERENCES knowledge_nodes(id),
  rep_count REAL DEFAULT 0,
  memory REAL DEFAULT 1.0,
  interval_days REAL DEFAULT 1.0,
  last_rep_date TIMESTAMPTZ,
  learning_speed REAL DEFAULT 1.0,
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

-- Per-user sessions (must be created BEFORE responses, which references it)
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
  reviews_knocked_out JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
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

-- Drill log for progression tracking
CREATE TABLE drill_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  session_id UUID REFERENCES sessions(id),
  node_id TEXT NOT NULL REFERENCES knowledge_nodes(id),
  difficulty INTEGER NOT NULL,
  accuracy REAL NOT NULL,
  learning_speed_after REAL,
  completed_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================
-- PERFORMANCE INDEXES
-- =============================================

CREATE INDEX idx_questions_node_difficulty ON questions(node_id, difficulty);
CREATE INDEX idx_questions_source ON questions(source);
CREATE INDEX idx_user_knowledge_user_id ON user_knowledge(user_id);
CREATE INDEX idx_user_knowledge_node_id ON user_knowledge(node_id);
CREATE INDEX idx_responses_user_id ON responses(user_id);
CREATE INDEX idx_responses_question_id ON responses(question_id);
CREATE INDEX idx_user_vocab_progress_user_review ON user_vocab_progress(user_id, next_review_date);
CREATE INDEX idx_drill_log_user_node ON drill_log(user_id, node_id);

-- =============================================
-- ROW LEVEL SECURITY
-- =============================================

-- Public/shared tables: read-only for authenticated users
ALTER TABLE knowledge_nodes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read knowledge_nodes"
  ON knowledge_nodes FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE prerequisites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read prerequisites"
  ON prerequisites FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE encompassings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read encompassings"
  ON encompassings FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE questions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read questions"
  ON questions FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE vocabulary ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read vocabulary"
  ON vocabulary FOR SELECT
  TO authenticated
  USING (true);

-- Per-user tables: full access only to own rows
ALTER TABLE user_knowledge ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can manage their own knowledge"
  ON user_knowledge FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

ALTER TABLE user_vocab_progress ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can manage their own vocab progress"
  ON user_vocab_progress FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

ALTER TABLE responses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can manage their own responses"
  ON responses FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can manage their own sessions"
  ON sessions FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

ALTER TABLE drill_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can manage their own drill log"
  ON drill_log FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
