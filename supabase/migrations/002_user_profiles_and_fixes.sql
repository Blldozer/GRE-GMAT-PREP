-- =============================================
-- 002_user_profiles_and_fixes.sql
-- User profiles, session linkage, profile counters
-- =============================================

-- =============================================
-- 1a. USER PROFILES TABLE
-- =============================================

CREATE TABLE user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT,
  exam_date DATE,
  target_score INTEGER CHECK (target_score IS NULL OR target_score BETWEEN 260 AND 340),
  has_completed_diagnostic BOOLEAN DEFAULT FALSE,
  drills_since_checkpoint INTEGER DEFAULT 0,
  total_study_time_seconds INTEGER DEFAULT 0,
  total_questions_answered INTEGER DEFAULT 0,
  days_active INTEGER DEFAULT 0,
  last_active_date DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================
-- 1b. RLS POLICIES
-- =============================================

ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own profile"
  ON user_profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid());

CREATE POLICY "Users can insert their own profile"
  ON user_profiles FOR INSERT
  TO authenticated
  WITH CHECK (id = auth.uid());

CREATE POLICY "Users can update their own profile"
  ON user_profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

CREATE POLICY "Users can delete their own profile"
  ON user_profiles FOR DELETE
  TO authenticated
  USING (id = auth.uid());

-- =============================================
-- 1b. TRIGGER: auto-create profile on user signup
-- =============================================

CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.user_profiles (id)
  VALUES (NEW.id)
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION handle_new_user();

-- =============================================
-- 1b. RPC: increment_profile_counters
-- Atomically updates counters after a session
-- =============================================

CREATE OR REPLACE FUNCTION increment_profile_counters(
  p_questions_answered INTEGER DEFAULT 0,
  p_study_time_seconds INTEGER DEFAULT 0,
  p_increment_drills BOOLEAN DEFAULT FALSE,
  p_reset_drills BOOLEAN DEFAULT FALSE,
  p_set_diagnostic_complete BOOLEAN DEFAULT FALSE
)
RETURNS VOID AS $$
DECLARE
  v_today DATE := CURRENT_DATE;
  v_last_active DATE;
BEGIN
  -- Get current last_active_date
  SELECT last_active_date INTO v_last_active
  FROM user_profiles
  WHERE id = auth.uid();

  UPDATE user_profiles SET
    total_questions_answered = total_questions_answered + p_questions_answered,
    total_study_time_seconds = total_study_time_seconds + p_study_time_seconds,
    drills_since_checkpoint = CASE
      WHEN p_reset_drills THEN 0
      WHEN p_increment_drills THEN drills_since_checkpoint + 1
      ELSE drills_since_checkpoint
    END,
    has_completed_diagnostic = CASE
      WHEN p_set_diagnostic_complete THEN TRUE
      ELSE has_completed_diagnostic
    END,
    days_active = CASE
      WHEN v_last_active IS NULL OR v_last_active < v_today THEN days_active + 1
      ELSE days_active
    END,
    last_active_date = v_today,
    updated_at = NOW()
  WHERE id = auth.uid();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =============================================
-- 1c. BACKFILL existing users
-- =============================================

INSERT INTO user_profiles (id, has_completed_diagnostic)
SELECT
  u.id,
  EXISTS (SELECT 1 FROM user_knowledge uk WHERE uk.user_id = u.id) AS has_completed_diagnostic
FROM auth.users u
ON CONFLICT (id) DO NOTHING;
