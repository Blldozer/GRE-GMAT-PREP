import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useUserKnowledge } from '../hooks/useUserKnowledge'
import { useProfile } from '../hooks/useProfile'
import { estimateScore } from '../lib/score-estimation'
import { selectNextTask } from '../lib/task-selection'
import type { TaskRecommendation } from '../lib/task-selection'
import type {
  KnowledgeNode,
  Prerequisite,
  Encompassing,
  DrillLog,
  Session,
} from '../types'
import MasteryMap from '../components/MasteryMap'
import StarRating from '../components/StarRating'

export default function Dashboard() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { knowledge, loading: knowledgeLoading } = useUserKnowledge()
  const { profile, loading: profileLoading } = useProfile()

  const [nodes, setNodes] = useState<KnowledgeNode[]>([])
  const [prerequisites, setPrerequisites] = useState<Prerequisite[]>([])
  const [encompassings, setEncompassings] = useState<Encompassing[]>([])
  const [recentDrills, setRecentDrills] = useState<DrillLog[]>([])
  const [recentSessions, setRecentSessions] = useState<Session[]>([])
  const [recommendation, setRecommendation] = useState<TaskRecommendation | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [vocabDueCount, setVocabDueCount] = useState(0)

  // Redirect new users based on profile state
  useEffect(() => {
    if (profileLoading) return
    if (!profile) return

    if (!profile.has_completed_diagnostic) {
      if (!profile.display_name) {
        navigate('/setup', { replace: true })
      } else {
        navigate('/diagnostic', { replace: true })
      }
    }
  }, [profile, profileLoading, navigate])

  // Load graph data and recent sessions
  useEffect(() => {
    if (!user) return

    async function loadData() {
      try {
        const [nodesRes, prereqRes, encRes, drillsRes, sessionsRes, vocabRes] =
          await Promise.all([
            supabase.from('knowledge_nodes').select('*'),
            supabase.from('prerequisites').select('*'),
            supabase.from('encompassings').select('*'),
            supabase
              .from('drill_log')
              .select('*')
              .eq('user_id', user!.id)
              .order('completed_at', { ascending: false })
              .limit(20),
            supabase
              .from('sessions')
              .select('*')
              .eq('user_id', user!.id)
              .order('created_at', { ascending: false })
              .limit(30),
            supabase
              .from('user_vocab_progress')
              .select('id', { count: 'exact' })
              .eq('user_id', user!.id)
              .lte('next_review_date', new Date().toISOString().split('T')[0]),
          ])

        if (nodesRes.error) throw nodesRes.error
        if (prereqRes.error) throw prereqRes.error
        if (encRes.error) throw encRes.error

        setNodes((nodesRes.data as KnowledgeNode[]) ?? [])
        setPrerequisites((prereqRes.data as Prerequisite[]) ?? [])
        setEncompassings((encRes.data as Encompassing[]) ?? [])
        setRecentDrills((drillsRes.data as DrillLog[]) ?? [])
        setRecentSessions((sessionsRes.data as Session[]) ?? [])
        setVocabDueCount(vocabRes.count ?? 0)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load dashboard data')
      } finally {
        setLoading(false)
      }
    }

    loadData()
  }, [user])

  // Compute recommendation when data is ready
  useEffect(() => {
    if (knowledge.length === 0 || nodes.length === 0) return

    const rec = selectNextTask(
      knowledge,
      nodes,
      prerequisites,
      encompassings,
      recentDrills
    )
    setRecommendation(rec)
  }, [knowledge, nodes, prerequisites, encompassings, recentDrills])

  // Keyboard shortcuts (D, C only — H/A/V handled by Layout)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return

      const key = e.key.toUpperCase()
      if (key === 'D' && recommendation) {
        navigate(`/drill/${encodeURIComponent(recommendation.nodeId)}?difficulty=${recommendation.difficulty}`)
      } else if (key === 'C') {
        navigate('/checkpoint')
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [recommendation, navigate])

  const handleNodeClick = useCallback(
    (nodeId: string) => {
      const uk = knowledge.find((k) => k.node_id === nodeId)
      const difficulty = Math.max(1, (uk?.highest_difficulty_passed ?? 0) + 1)
      navigate(`/drill/${encodeURIComponent(nodeId)}?difficulty=${Math.min(5, difficulty)}`)
    },
    [knowledge, navigate]
  )

  const handleStartDrill = useCallback(() => {
    if (!recommendation) return
    navigate(
      `/drill/${encodeURIComponent(recommendation.nodeId)}?difficulty=${recommendation.difficulty}`
    )
  }, [recommendation, navigate])

  // --- Render ---

  if (loading || knowledgeLoading || profileLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <p className="text-text-muted text-[15px]">Loading...</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <p className="text-incorrect text-[16px]">{error}</p>
      </div>
    )
  }

  // New user — no knowledge rows yet (fallback, profile redirect should handle this)
  if (knowledge.length === 0) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="bg-bg-secondary rounded p-8 text-center mt-8">
          <h2 className="text-[22px] font-semibold text-text-primary mb-3">
            Welcome to AXIOM
          </h2>
          <p className="text-[15px] text-text-secondary mb-6 max-w-md mx-auto">
            Take a 30-40 question adaptive diagnostic to map your current knowledge.
          </p>
          <button
            onClick={() => navigate('/diagnostic')}
            className="px-8 py-4 bg-accent text-white rounded hover:bg-accent-hover transition-colors text-[16px] font-semibold"
          >
            Take Diagnostic
          </button>
        </div>
      </div>
    )
  }

  // Compute scores
  const scores = estimateScore(knowledge)

  // Compute session streak
  const streak = computeStreak(recentSessions)
  const totalQuestionsAnswered = recentSessions.reduce(
    (sum, s) => sum + (s.question_count ?? 0),
    0
  )

  // Exam countdown
  const daysUntilExam = profile?.exam_date
    ? Math.ceil(
        (new Date(profile.exam_date).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
      )
    : null

  // Checkpoint nudge
  const shouldTakeCheckpoint = (profile?.drills_since_checkpoint ?? 0) >= 4

  // Find the node display name for the recommendation
  const recNode = recommendation
    ? nodes.find((n) => n.id === recommendation.nodeId)
    : null
  const recUk = recommendation
    ? knowledge.find((k) => k.node_id === recommendation.nodeId)
    : null

  const displayName = profile?.display_name || user?.email?.split('@')[0] || ''

  return (
    <div className="max-w-5xl mx-auto">
      {/* Greeting */}
      <h1 className="text-[22px] font-semibold text-text-primary tracking-tight">
        {displayName ? `Welcome back, ${displayName}` : 'AXIOM'}
      </h1>

      {/* Exam countdown */}
      {daysUntilExam !== null && daysUntilExam > 0 && (
        <p className="text-[14px] text-text-secondary mt-1">
          {daysUntilExam} day{daysUntilExam !== 1 ? 's' : ''} until exam
        </p>
      )}

      {/* Top row: Score + Streak */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
        {/* Estimated Score Card */}
        <div className="bg-bg-secondary rounded p-5">
          <h3 className="text-[13px] font-semibold text-text-secondary uppercase tracking-wide mb-3">
            Estimated Score
          </h3>
          <div className="text-[28px] font-semibold text-text-primary tracking-tight">
            {scores.total}
            <span className="text-text-muted text-[16px] ml-2">/ 340</span>
          </div>
          <div className="flex gap-6 mt-2 text-[14px]">
            <span className="text-text-secondary">
              Q: <span className="text-text-primary font-semibold">{scores.quant}</span>
            </span>
            <span className="text-text-secondary">
              V: <span className="text-text-primary font-semibold">{scores.verbal}</span>
            </span>
          </div>
          {/* Progress bar */}
          <div className="mt-3 h-1.5 bg-bg-tertiary rounded-full overflow-hidden">
            <div
              className="h-full bg-accent rounded-full transition-all duration-600"
              style={{ width: `${((scores.total - 260) / 80) * 100}%` }}
            />
          </div>
        </div>

        {/* Session Streak Card */}
        <div className="bg-bg-secondary rounded p-5">
          <h3 className="text-[13px] font-semibold text-text-secondary uppercase tracking-wide mb-3">
            Session Streak
          </h3>
          <div className="text-[28px] font-semibold text-text-primary tracking-tight">
            {streak} day{streak !== 1 ? 's' : ''}
          </div>
          <div className="text-[14px] text-text-secondary mt-1">
            {totalQuestionsAnswered} questions answered
          </div>
          {/* Week indicator */}
          <div className="flex gap-2 mt-3">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, i) => (
              <div
                key={i}
                className={`w-6 h-6 rounded text-[11px] flex items-center justify-center ${
                  i < streak
                    ? 'bg-accent text-white'
                    : 'bg-bg-tertiary text-text-muted'
                }`}
              >
                {day}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Checkpoint nudge */}
      {shouldTakeCheckpoint && (
        <div className="bg-accent/10 border border-accent/30 rounded p-4 mt-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[15px] text-text-primary font-semibold">
                Time for a checkpoint
              </p>
              <p className="text-[13px] text-text-secondary mt-0.5">
                You've completed {profile?.drills_since_checkpoint} drills since your last checkpoint test.
              </p>
            </div>
            <button
              onClick={() => navigate('/checkpoint')}
              className="px-5 py-2.5 bg-accent text-white rounded hover:bg-accent-hover transition-colors text-[14px] font-semibold"
            >
              Take Checkpoint
            </button>
          </div>
        </div>
      )}

      {/* Recommended Next Card */}
      {recommendation && (
        <div className="bg-bg-secondary rounded p-5 mt-4">
          <h3 className="text-[13px] font-semibold text-text-secondary uppercase tracking-wide mb-3">
            Recommended Next
          </h3>
          <div className="flex items-center gap-3 mb-2">
            <span className="text-[16px] font-semibold text-text-primary">
              {recommendation.type === 'review_drill'
                ? 'Review Drill'
                : recommendation.type === 'new_learning'
                ? 'Mini Drill'
                : 'Remediation'}
              : {recNode?.display_name ?? recommendation.nodeId}
            </span>
            {recUk && <StarRating rating={recUk.star_rating} size="sm" />}
            <span className="text-[13px] text-text-muted">
              Difficulty {recommendation.difficulty}
            </span>
          </div>
          <p className="text-[14px] text-text-secondary mb-4">
            {recommendation.reason}
          </p>
          {recommendation.reviewsCoveredImplicitly &&
            recommendation.reviewsCoveredImplicitly.length > 0 && (
              <p className="text-[13px] text-text-muted mb-4">
                Also implicitly reviews:{' '}
                {recommendation.reviewsCoveredImplicitly
                  .map((id) => nodes.find((n) => n.id === id)?.display_name ?? id)
                  .join(', ')}
              </p>
            )}
          <div className="flex gap-3">
            <button
              onClick={handleStartDrill}
              className="px-5 py-2.5 bg-accent text-white rounded hover:bg-accent-hover transition-colors text-[15px] font-semibold"
            >
              Start Drill
              <kbd className="ml-2 text-[11px] text-white/60 bg-white/10 px-1.5 py-0.5 rounded">
                D
              </kbd>
            </button>
          </div>
        </div>
      )}

      {/* Mastery Map */}
      <div className="bg-bg-secondary rounded p-5 mt-4">
        <h3 className="text-[13px] font-semibold text-text-secondary uppercase tracking-wide mb-4">
          Mastery Map
        </h3>
        <MasteryMap
          knowledgeNodes={nodes}
          userKnowledge={knowledge}
          onNodeClick={handleNodeClick}
        />
      </div>

      {/* Quick Actions */}
      <div className="mt-4">
        <h3 className="text-[13px] font-semibold text-text-secondary uppercase tracking-wide mb-3">
          Quick Actions
        </h3>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => navigate('/vocab')}
            className="px-5 py-2.5 bg-bg-secondary text-text-primary rounded hover:bg-bg-tertiary transition-colors text-[14px]"
          >
            Vocab Review{vocabDueCount > 0 ? ` (${vocabDueCount} due)` : ''}
          </button>
          <button
            onClick={() => navigate('/checkpoint')}
            className="px-5 py-2.5 bg-bg-secondary text-text-primary rounded hover:bg-bg-tertiary transition-colors text-[14px]"
          >
            Checkpoint Test
            <kbd className="ml-2 text-[11px] text-text-muted bg-bg-tertiary px-1.5 py-0.5 rounded">
              C
            </kbd>
          </button>
          <button
            onClick={() => navigate('/analytics')}
            className="px-5 py-2.5 bg-bg-secondary text-text-primary rounded hover:bg-bg-tertiary transition-colors text-[14px]"
          >
            Analytics
          </button>
        </div>
      </div>
    </div>
  )
}

// --- Helpers ---

function computeStreak(sessions: Session[]): number {
  if (sessions.length === 0) return 0

  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const sessionDates = new Set(
    sessions
      .filter((s) => s.completed)
      .map((s) => {
        const d = new Date(s.created_at)
        d.setHours(0, 0, 0, 0)
        return d.getTime()
      })
  )

  let streak = 0
  const oneDay = 24 * 60 * 60 * 1000

  for (let i = 0; i < 30; i++) {
    const checkDate = new Date(today.getTime() - i * oneDay).getTime()
    if (sessionDates.has(checkDate)) {
      streak++
    } else if (i > 0) {
      break
    }
  }

  return streak
}
