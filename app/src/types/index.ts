// AXIOM — TypeScript interfaces matching the database schema

export interface KnowledgeNode {
  id: string
  section: string
  topic: string
  subtopic: string
  display_name: string
  intrinsic_difficulty: number
  description: string
}

export interface Prerequisite {
  id: string
  from_node: string
  to_node: string
}

export interface Encompassing {
  id: string
  parent_node: string
  child_node: string
  weight: number
}

export interface QuestionChoice {
  label: string
  text: string
  is_correct: boolean
}

export interface Question {
  id: string
  node_id: string
  question_type: string
  difficulty: number
  question_text: string
  passage_text?: string
  choices: QuestionChoice[]
  correct_answer: string
  explanation_correct: string
  explanation_wrong: Record<string, string>
  strategy_note?: string
  implicit_exercises?: { node_id: string; weight: number }[]
  source: string
  source_detail?: string
  is_holdout: boolean
  flagged: boolean
  created_at: string
}

export interface VocabWord {
  id: string
  word: string
  definition: string
  example_sentence?: string
  synonyms?: string[]
  antonyms?: string[]
  difficulty_tier: number
  source: string
  created_at: string
}

export interface UserKnowledge {
  id: string
  user_id: string
  node_id: string
  rep_count: number
  memory: number
  interval_days: number
  last_rep_date?: string
  learning_speed: number
  total_attempted: number
  total_correct: number
  accuracy: number
  avg_time_seconds?: number
  highest_difficulty_passed: number
  star_rating: number
}

export interface UserVocabProgress {
  id: string
  user_id: string
  vocabulary_id: string
  ease_factor: number
  interval_days: number
  next_review_date: string
  times_seen: number
  times_correct: number
  last_reviewed?: string
}

export interface Response {
  id: string
  user_id: string
  question_id: string
  session_id?: string
  selected_answer: string
  is_correct: boolean
  time_spent_seconds?: number
  reviewed_explanation: boolean
  created_at: string
}

export type SessionType =
  | 'diagnostic'
  | 'mini_drill'
  | 'checkpoint_test'
  | 'quiz'
  | 'section_sim'
  | 'vocab_review'
  | 'remediation'

export interface Session {
  id: string
  user_id: string
  session_type: SessionType
  section?: string
  focus_node_id?: string
  focus_difficulty?: number
  question_count?: number
  correct_count?: number
  total_time_seconds?: number
  completed: boolean
  reviews_knocked_out?: number
  created_at: string
}

export interface UserProfile {
  id: string
  display_name: string | null
  exam_date: string | null
  target_score: number | null
  has_completed_diagnostic: boolean
  drills_since_checkpoint: number
  total_study_time_seconds: number
  total_questions_answered: number
  days_active: number
  last_active_date: string | null
  created_at: string
  updated_at: string
}

export interface DrillLog {
  id: string
  user_id: string
  session_id?: string
  node_id: string
  difficulty: number
  accuracy: number
  learning_speed_after?: number
  completed_at: string
}
