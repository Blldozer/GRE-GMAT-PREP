import { useState, useEffect, useCallback } from 'react'
import { useParams, useSearchParams, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useUserKnowledge } from '../hooks/useUserKnowledge'
import { useProfile } from '../hooks/useProfile'
import { processRepetition } from '../lib/spaced-repetition'
import { updateLearningSpeed } from '../lib/learning-speed'
import type { Question, Encompassing, KnowledgeNode } from '../types'
import QuestionRenderer from '../components/QuestionRenderer'
import FeedbackPanel from '../components/FeedbackPanel'
import ProgressDots from '../components/ProgressDots'
import StarRating from '../components/StarRating'

const DRILL_SIZE = 5

type Phase = 'loading' | 'question' | 'feedback' | 'summary'

interface DrillResult {
  question: Question
  userAnswer: string
  isCorrect: boolean
  timeSpent: number
}

export default function MiniDrill() {
  const { nodeId: rawNodeId } = useParams<{ nodeId: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { knowledge, updateKnowledge } = useUserKnowledge()
  const { incrementCounters } = useProfile()

  const nodeId = decodeURIComponent(rawNodeId ?? '')
  const difficulty = parseInt(searchParams.get('difficulty') ?? '3', 10)

  const [phase, setPhase] = useState<Phase>('loading')
  const [error, setError] = useState<string | null>(null)
  const [questions, setQuestions] = useState<Question[]>([])
  const [encompassings, setEncompassings] = useState<Encompassing[]>([])
  const [node, setNode] = useState<KnowledgeNode | null>(null)
  const [currentIndex, setCurrentIndex] = useState(0)
  const [results, setResults] = useState<DrillResult[]>([])
  const [dotResults, setDotResults] = useState<('correct' | 'incorrect' | null)[]>([])
  const [userAnswer, setUserAnswer] = useState('')
  const [isCorrect, setIsCorrect] = useState(false)
  const [questionStartTime, setQuestionStartTime] = useState(Date.now())

  // Session-first
  const [sessionId, setSessionId] = useState<string | null>(null)

  // Before/after star ratings for summary
  const [beforeStars, setBeforeStars] = useState(0)
  const [afterStars, setAfterStars] = useState(0)

  // Load questions and data
  useEffect(() => {
    if (!user || !nodeId) return

    async function loadData() {
      try {
        // Create session first
        const { data: sessionData, error: sessionError } = await supabase
          .from('sessions')
          .insert({
            user_id: user!.id,
            session_type: 'mini_drill',
            focus_node_id: nodeId,
            focus_difficulty: difficulty,
            completed: false,
          })
          .select('id')
          .single()

        if (sessionError) throw sessionError
        setSessionId(sessionData.id)

        // Get already-answered question IDs for this user
        const { data: responseData } = await supabase
          .from('responses')
          .select('question_id')
          .eq('user_id', user!.id)

        const answeredIds = new Set(
          (responseData ?? []).map((r: { question_id: string }) => r.question_id)
        )

        // Fetch questions for this node and difficulty
        let query = supabase
          .from('questions')
          .select('*')
          .eq('node_id', nodeId)
          .eq('is_holdout', false)
          .eq('flagged', false)

        const { data: exactData } = await query.eq('difficulty', difficulty).limit(DRILL_SIZE * 2)

        let candidates = ((exactData as Question[]) ?? []).filter(
          (q) => !answeredIds.has(q.id)
        )

        if (candidates.length < DRILL_SIZE) {
          const { data: expandedData } = await supabase
            .from('questions')
            .select('*')
            .eq('node_id', nodeId)
            .eq('is_holdout', false)
            .eq('flagged', false)
            .gte('difficulty', Math.max(1, difficulty - 1))
            .lte('difficulty', Math.min(5, difficulty + 1))
            .limit(DRILL_SIZE * 3)

          candidates = ((expandedData as Question[]) ?? []).filter(
            (q) => !answeredIds.has(q.id)
          )
        }

        const shuffled = candidates.sort(() => Math.random() - 0.5)
        const drillQuestions = shuffled.slice(0, DRILL_SIZE)

        if (drillQuestions.length === 0) {
          setError('No unseen questions available for this topic and difficulty.')
          return
        }

        const [encRes, nodeRes] = await Promise.all([
          supabase.from('encompassings').select('*'),
          supabase.from('knowledge_nodes').select('*').eq('id', nodeId).single(),
        ])

        setQuestions(drillQuestions)
        setEncompassings((encRes.data as Encompassing[]) ?? [])
        setNode((nodeRes.data as KnowledgeNode) ?? null)

        const currentUk = knowledge.find((k) => k.node_id === nodeId)
        setBeforeStars(currentUk?.star_rating ?? 0)

        setPhase('question')
        setQuestionStartTime(Date.now())
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load drill questions')
      }
    }

    loadData()
  }, [user, nodeId, difficulty])

  const currentQuestion = questions[currentIndex] ?? null

  // Handle answer submission
  const handleAnswer = useCallback(
    (selected: string) => {
      if (!currentQuestion || phase !== 'question') return

      const timeSpent = Math.round((Date.now() - questionStartTime) / 1000)
      const correct =
        selected.toLowerCase() === currentQuestion.correct_answer.toLowerCase()

      setUserAnswer(selected)
      setIsCorrect(correct)
      setResults((prev) => [
        ...prev,
        { question: currentQuestion, userAnswer: selected, isCorrect: correct, timeSpent },
      ])
      setDotResults((prev) => [...prev, correct ? 'correct' : 'incorrect'])
      setPhase('feedback')

      // Log response with session_id
      if (user && sessionId) {
        supabase.from('responses').insert({
          user_id: user.id,
          question_id: currentQuestion.id,
          session_id: sessionId,
          selected_answer: selected,
          is_correct: correct,
          time_spent_seconds: timeSpent,
        }).then(() => {})
      }
    },
    [currentQuestion, phase, questionStartTime, user, sessionId]
  )

  // Advance to next question or summary
  const handleNext = useCallback(async () => {
    if (currentIndex + 1 < questions.length) {
      setCurrentIndex((prev) => prev + 1)
      setUserAnswer('')
      setIsCorrect(false)
      setPhase('question')
      setQuestionStartTime(Date.now())
    } else {
      await completeDrill()
    }
  }, [currentIndex, questions.length])

  // Complete the drill: update spaced repetition, learning speed, and save
  const completeDrill = useCallback(async () => {
    if (!user || knowledge.length === 0) {
      setPhase('summary')
      return
    }

    const allResults = [...results]
    const totalCorrect = allResults.filter((r) => r.isCorrect).length
    const drillAccuracy = allResults.length > 0
      ? allResults.filter((r) => r.isCorrect).length / allResults.length
      : 0

    // Process spaced repetition
    const updatedKnowledge = processRepetition({
      userKnowledge: knowledge,
      nodeId,
      accuracy: drillAccuracy,
      encompassings,
    })

    // Update learning speed for the drilled node
    const nodeUk = updatedKnowledge.find((uk) => uk.node_id === nodeId)
    if (nodeUk) {
      nodeUk.learning_speed = updateLearningSpeed(nodeUk, drillAccuracy)

      if (drillAccuracy >= 0.5 && difficulty > nodeUk.highest_difficulty_passed) {
        nodeUk.highest_difficulty_passed = difficulty
      }
    }

    // Save to Supabase
    try {
      await updateKnowledge(
        updatedKnowledge.map((uk) => ({
          node_id: uk.node_id,
          rep_count: uk.rep_count,
          memory: uk.memory,
          interval_days: uk.interval_days,
          last_rep_date: uk.last_rep_date,
          learning_speed: uk.learning_speed,
          total_attempted: uk.total_attempted,
          total_correct: uk.total_correct,
          accuracy: uk.accuracy,
          highest_difficulty_passed: uk.highest_difficulty_passed,
          star_rating: uk.star_rating,
        }))
      )

      // Update session as completed
      const totalTime = allResults.reduce((sum, r) => sum + r.timeSpent, 0)
      if (sessionId) {
        await supabase
          .from('sessions')
          .update({
            question_count: allResults.length,
            correct_count: totalCorrect,
            total_time_seconds: totalTime,
            completed: true,
          })
          .eq('id', sessionId)
      }

      // Create drill log entry
      await supabase.from('drill_log').insert({
        user_id: user.id,
        session_id: sessionId,
        node_id: nodeId,
        difficulty,
        accuracy: drillAccuracy,
        learning_speed_after: nodeUk?.learning_speed ?? 1.0,
      })

      // Update profile counters: increment drills_since_checkpoint
      await incrementCounters({
        questionsAnswered: allResults.length,
        studyTimeSeconds: totalTime,
        incrementDrills: true,
      })

      setAfterStars(nodeUk?.star_rating ?? beforeStars)
    } catch (err) {
      console.error('Failed to save drill results:', err)
    }

    setPhase('summary')
  }, [user, knowledge, nodeId, difficulty, results, encompassings, beforeStars, updateKnowledge, sessionId, incrementCounters])

  // Keyboard shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (phase === 'question' && !userAnswer) {
        const key = e.key.toUpperCase()
        if (['A', 'B', 'C', 'D', 'E'].includes(key)) {
          handleAnswer(key)
        }
      }
      if (phase === 'feedback' && e.key === 'Enter') {
        handleNext()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [phase, userAnswer, handleAnswer, handleNext])

  // --- Render ---

  if (error) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center">
        <div className="text-center">
          <p className="text-incorrect text-[16px] mb-4">{error}</p>
          <button
            onClick={() => navigate('/')}
            className="px-6 py-3 bg-accent text-white rounded hover:bg-accent-hover transition-colors"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    )
  }

  if (phase === 'loading') {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center">
        <p className="text-text-muted text-[15px]">Loading...</p>
      </div>
    )
  }

  if (phase === 'summary') {
    const totalCorrect = results.filter((r) => r.isCorrect).length
    const totalTime = results.reduce((sum, r) => sum + r.timeSpent, 0)
    const accuracy = results.length > 0
      ? Math.round((totalCorrect / results.length) * 100)
      : 0

    return (
      <div className="min-h-screen bg-bg-primary">
        <div className="max-w-3xl mx-auto px-4 py-8">
          <h1 className="text-[22px] font-semibold text-text-primary mb-2">
            Drill Complete
          </h1>
          <p className="text-[15px] text-text-secondary mb-6">
            {node?.display_name ?? nodeId} — Difficulty {difficulty}
          </p>

          <div className="grid grid-cols-3 gap-4 mb-6">
            <div className="bg-bg-secondary rounded p-4 text-center">
              <div className="text-[13px] text-text-secondary mb-1">Accuracy</div>
              <div className="text-[22px] font-semibold text-text-primary">
                {accuracy}%
              </div>
              <div className="text-[13px] text-text-muted">
                {totalCorrect}/{results.length}
              </div>
            </div>
            <div className="bg-bg-secondary rounded p-4 text-center">
              <div className="text-[13px] text-text-secondary mb-1">Time</div>
              <div className="text-[22px] font-semibold text-text-primary">
                {Math.floor(totalTime / 60)}:{String(totalTime % 60).padStart(2, '0')}
              </div>
              <div className="text-[13px] text-text-muted">
                ~{Math.round(totalTime / Math.max(1, results.length))}s per question
              </div>
            </div>
            <div className="bg-bg-secondary rounded p-4 text-center">
              <div className="text-[13px] text-text-secondary mb-1">Mastery</div>
              <div className="flex items-center justify-center gap-2 mt-1">
                <StarRating rating={beforeStars} size="sm" />
                <span className="text-text-muted text-[14px]">→</span>
                <StarRating rating={afterStars} size="sm" />
              </div>
            </div>
          </div>

          <div className="space-y-4 mb-8">
            {results.map((result, i) => (
              <div
                key={i}
                className={`rounded p-4 ${
                  result.isCorrect ? 'bg-correct-bg' : 'bg-incorrect-bg'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <span
                    className={`text-[14px] font-semibold ${
                      result.isCorrect ? 'text-correct' : 'text-incorrect'
                    }`}
                  >
                    {result.isCorrect ? 'Correct' : 'Incorrect'}
                  </span>
                  <span className="text-[13px] text-text-muted">
                    Q{i + 1} — {result.timeSpent}s
                  </span>
                </div>
                <p className="text-[14px] text-text-primary line-clamp-2">
                  {result.question.question_text.slice(0, 150)}
                  {result.question.question_text.length > 150 ? '...' : ''}
                </p>
              </div>
            ))}
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => navigate('/')}
              className="px-5 py-2.5 bg-bg-secondary text-text-primary rounded hover:bg-bg-tertiary transition-colors text-[15px]"
            >
              Back to Dashboard
            </button>
            <button
              onClick={() => {
                window.location.reload()
              }}
              className="px-5 py-2.5 bg-accent text-white rounded hover:bg-accent-hover transition-colors text-[15px]"
            >
              Drill Again
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Question or feedback phase
  return (
    <div className="min-h-screen bg-bg-primary">
      <div className="max-w-3xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[13px] text-text-muted">
            Mini Drill: {node?.display_name ?? nodeId} — Difficulty {difficulty}
          </span>
          <ProgressDots
            total={questions.length}
            current={currentIndex}
            results={dotResults}
          />
        </div>

        <div className="text-[13px] text-text-secondary mb-6">
          Question {currentIndex + 1} of {questions.length}
        </div>

        <div className="border-t border-bg-tertiary pt-6" />

        {currentQuestion && (
          <div>
            <QuestionRenderer
              question={currentQuestion}
              onAnswer={handleAnswer}
              showFeedback={phase === 'feedback'}
              userAnswer={phase === 'feedback' ? userAnswer : undefined}
              disabled={phase === 'feedback'}
            />

            {phase === 'feedback' && (
              <>
                <FeedbackPanel
                  question={currentQuestion}
                  userAnswer={userAnswer}
                  isCorrect={isCorrect}
                />

                <button
                  onClick={handleNext}
                  className="mt-6 px-6 py-3 bg-accent text-white rounded hover:bg-accent-hover transition-colors text-[15px]"
                >
                  {currentIndex + 1 < questions.length
                    ? 'Next Question'
                    : 'See Results'}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
