import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useUserKnowledge } from '../hooks/useUserKnowledge'
import { useProfile } from '../hooks/useProfile'
import { processRepetition } from '../lib/spaced-repetition'
import { updateLearningSpeed } from '../lib/learning-speed'
import type { Question, Encompassing, KnowledgeNode, DrillLog } from '../types'
import QuestionRenderer from '../components/QuestionRenderer'
import FeedbackPanel from '../components/FeedbackPanel'
import ProgressDots from '../components/ProgressDots'
import StarRating from '../components/StarRating'
import Timer from '../components/Timer'

const CHECKPOINT_SIZE = 12
const SECONDS_PER_QUESTION = 105

type Phase = 'loading' | 'testing' | 'results'

interface TestResult {
  question: Question
  userAnswer: string
  isCorrect: boolean
}

export default function CheckpointTest() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { knowledge, updateKnowledge } = useUserKnowledge()
  const { incrementCounters } = useProfile()

  const [phase, setPhase] = useState<Phase>('loading')
  const [error, setError] = useState<string | null>(null)
  const [questions, setQuestions] = useState<Question[]>([])
  const [encompassings, setEncompassings] = useState<Encompassing[]>([])
  const [nodes, setNodes] = useState<KnowledgeNode[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [results, setResults] = useState<TestResult[]>([])
  const [dotResults, setDotResults] = useState<('correct' | 'incorrect' | null)[]>([])
  const [timerRunning, setTimerRunning] = useState(false)

  // Session-first
  const [sessionId, setSessionId] = useState<string | null>(null)

  // Before/after star ratings for comparison
  const [beforeRatings, setBeforeRatings] = useState<Map<string, number>>(new Map())
  const [afterRatings, setAfterRatings] = useState<Map<string, number>>(new Map())

  // Load checkpoint questions
  useEffect(() => {
    if (!user || knowledge.length === 0) return

    async function loadData() {
      try {
        // Create session first
        const { data: sessionData, error: sessionError } = await supabase
          .from('sessions')
          .insert({
            user_id: user!.id,
            session_type: 'checkpoint_test',
            completed: false,
          })
          .select('id')
          .single()

        if (sessionError) throw sessionError
        setSessionId(sessionData.id)

        // Get answered question IDs
        const { data: responseData } = await supabase
          .from('responses')
          .select('question_id')
          .eq('user_id', user!.id)

        const answeredIds = new Set(
          (responseData ?? []).map((r: { question_id: string }) => r.question_id)
        )

        // Get recent drills to determine recently-drilled nodes
        const { data: drillData } = await supabase
          .from('drill_log')
          .select('*')
          .eq('user_id', user!.id)
          .order('completed_at', { ascending: false })
          .limit(10)

        const recentDrills = (drillData as DrillLog[]) ?? []
        const recentNodeIds = [...new Set(recentDrills.map((d) => d.node_id))]

        // Load all questions and graph data
        const [questionsRes, encRes, nodesRes] = await Promise.all([
          supabase
            .from('questions')
            .select('*')
            .eq('is_holdout', false)
            .eq('flagged', false),
          supabase.from('encompassings').select('*'),
          supabase.from('knowledge_nodes').select('*'),
        ])

        if (questionsRes.error) throw questionsRes.error

        const allQuestions = ((questionsRes.data as Question[]) ?? []).filter(
          (q) => !answeredIds.has(q.id)
        )
        setEncompassings((encRes.data as Encompassing[]) ?? [])
        setNodes((nodesRes.data as KnowledgeNode[]) ?? [])

        // Record before ratings
        const beforeMap = new Map<string, number>()
        for (const uk of knowledge) {
          beforeMap.set(uk.node_id, uk.star_rating)
        }
        setBeforeRatings(beforeMap)

        // Build checkpoint question set
        const recentQuestions = allQuestions.filter((q) =>
          recentNodeIds.includes(q.node_id)
        )
        const masteredQuestions = allQuestions.filter((q) => {
          const uk = knowledge.find((k) => k.node_id === q.node_id)
          return uk && uk.star_rating >= 3 && !recentNodeIds.includes(q.node_id)
        })
        const stretchQuestions = allQuestions.filter((q) => {
          const uk = knowledge.find((k) => k.node_id === q.node_id)
          return uk && q.difficulty > uk.highest_difficulty_passed
        })

        const shuffle = <T,>(arr: T[]): T[] => arr.sort(() => Math.random() - 0.5)

        const recentCount = Math.ceil(CHECKPOINT_SIZE * 0.6)
        const masteredCount = Math.ceil(CHECKPOINT_SIZE * 0.3)
        const stretchCount = CHECKPOINT_SIZE - recentCount - masteredCount

        const selectedQuestions: Question[] = [
          ...shuffle(recentQuestions).slice(0, recentCount),
          ...shuffle(masteredQuestions).slice(0, masteredCount),
          ...shuffle(stretchQuestions).slice(0, stretchCount),
        ]

        if (selectedQuestions.length < CHECKPOINT_SIZE) {
          const selectedIds = new Set(selectedQuestions.map((q) => q.id))
          const filler = shuffle(
            allQuestions.filter((q) => !selectedIds.has(q.id))
          ).slice(0, CHECKPOINT_SIZE - selectedQuestions.length)
          selectedQuestions.push(...filler)
        }

        const finalQuestions = shuffle(selectedQuestions).slice(0, CHECKPOINT_SIZE)

        if (finalQuestions.length === 0) {
          setError('No unseen questions available for a checkpoint test.')
          return
        }

        setQuestions(finalQuestions)
        setPhase('testing')
        setTimerRunning(true)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load checkpoint data')
      }
    }

    loadData()
  }, [user, knowledge.length > 0])

  const currentQuestion = questions[currentIndex] ?? null

  // Handle answer (no feedback during test)
  const handleAnswer = useCallback(
    (selected: string) => {
      if (!currentQuestion || phase !== 'testing') return

      const correct =
        selected.toLowerCase() === currentQuestion.correct_answer.toLowerCase()

      setResults((prev) => [
        ...prev,
        { question: currentQuestion, userAnswer: selected, isCorrect: correct },
      ])
      setDotResults((prev) => [...prev, correct ? 'correct' : 'incorrect'])

      // Log response with session_id
      if (user && sessionId) {
        supabase.from('responses').insert({
          user_id: user.id,
          question_id: currentQuestion.id,
          session_id: sessionId,
          selected_answer: selected,
          is_correct: correct,
        }).then(() => {})
      }

      if (currentIndex + 1 < questions.length) {
        setCurrentIndex((prev) => prev + 1)
      } else {
        completeTest([
          ...results,
          { question: currentQuestion, userAnswer: selected, isCorrect: correct },
        ])
      }
    },
    [currentQuestion, phase, currentIndex, questions.length, results, user, sessionId]
  )

  const handleTimeUp = useCallback(() => {
    setTimerRunning(false)
    completeTest(results)
  }, [results])

  // Complete the test and process results
  const completeTest = useCallback(
    async (allResults: TestResult[]) => {
      setTimerRunning(false)

      if (!user || knowledge.length === 0) {
        setPhase('results')
        return
      }

      // Process spaced repetition for each answered question
      let currentKnowledge = [...knowledge]

      const nodeAccuracy = new Map<string, { correct: number; total: number }>()
      for (const result of allResults) {
        const existing = nodeAccuracy.get(result.question.node_id) ?? { correct: 0, total: 0 }
        existing.total++
        if (result.isCorrect) existing.correct++
        nodeAccuracy.set(result.question.node_id, existing)
      }

      for (const [testNodeId, stats] of nodeAccuracy) {
        const accuracy = stats.total > 0 ? stats.correct / stats.total : 0

        currentKnowledge = processRepetition({
          userKnowledge: currentKnowledge,
          nodeId: testNodeId,
          accuracy,
          encompassings,
        })

        const nodeUk = currentKnowledge.find((uk) => uk.node_id === testNodeId)
        if (nodeUk) {
          nodeUk.learning_speed = updateLearningSpeed(nodeUk, accuracy)
        }
      }

      // Record after ratings
      const afterMap = new Map<string, number>()
      for (const uk of currentKnowledge) {
        afterMap.set(uk.node_id, uk.star_rating)
      }
      setAfterRatings(afterMap)

      // Save to Supabase
      try {
        await updateKnowledge(
          currentKnowledge.map((uk) => ({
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
        const totalCorrect = allResults.filter((r) => r.isCorrect).length
        if (sessionId) {
          await supabase
            .from('sessions')
            .update({
              question_count: allResults.length,
              correct_count: totalCorrect,
              completed: true,
            })
            .eq('id', sessionId)
        }

        // Reset drills_since_checkpoint counter
        await incrementCounters({
          questionsAnswered: allResults.length,
          resetDrills: true,
        })
      } catch (err) {
        console.error('Failed to save checkpoint results:', err)
      }

      setPhase('results')
    },
    [user, knowledge, encompassings, updateKnowledge, sessionId, incrementCounters]
  )

  // Keyboard shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (phase === 'testing') {
        const key = e.key.toUpperCase()
        if (['A', 'B', 'C', 'D', 'E'].includes(key)) {
          handleAnswer(key)
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [phase, handleAnswer])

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

  if (phase === 'results') {
    const totalCorrect = results.filter((r) => r.isCorrect).length
    const accuracy = results.length > 0
      ? Math.round((totalCorrect / results.length) * 100)
      : 0

    const testedNodeIds = [...new Set(results.map((r) => r.question.node_id))]

    return (
      <div className="min-h-screen bg-bg-primary">
        <div className="max-w-3xl mx-auto px-4 py-8">
          <h1 className="text-[22px] font-semibold text-text-primary mb-2">
            Checkpoint Complete
          </h1>
          <p className="text-[15px] text-text-secondary mb-6">
            {totalCorrect}/{results.length} correct ({accuracy}%)
          </p>

          {testedNodeIds.length > 0 && (
            <div className="bg-bg-secondary rounded p-5 mb-6">
              <h3 className="text-[13px] font-semibold text-text-secondary uppercase tracking-wide mb-3">
                Mastery Changes
              </h3>
              <div className="space-y-2">
                {testedNodeIds.map((nid) => {
                  const node = nodes.find((n) => n.id === nid)
                  const before = beforeRatings.get(nid) ?? 0
                  const after = afterRatings.get(nid) ?? before
                  const changed = before !== after

                  return (
                    <div
                      key={nid}
                      className="flex items-center justify-between py-1"
                    >
                      <span className="text-[14px] text-text-primary">
                        {node?.display_name ?? nid}
                      </span>
                      <div className="flex items-center gap-2">
                        <StarRating rating={before} size="sm" />
                        {changed && (
                          <>
                            <span className="text-text-muted text-[14px]">→</span>
                            <StarRating rating={after} size="sm" />
                          </>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          <div className="space-y-6 mb-8">
            {results.map((result, i) => (
              <div key={i} className="border-b border-bg-tertiary pb-6">
                <div className="text-[13px] text-text-muted mb-2">
                  Question {i + 1}
                </div>
                <p className="text-[15px] text-text-primary mb-3 leading-[1.7]">
                  {result.question.question_text.slice(0, 300)}
                  {result.question.question_text.length > 300 ? '...' : ''}
                </p>
                <FeedbackPanel
                  question={result.question}
                  userAnswer={result.userAnswer}
                  isCorrect={result.isCorrect}
                />
              </div>
            ))}
          </div>

          <button
            onClick={() => navigate('/')}
            className="px-6 py-3 bg-accent text-white rounded hover:bg-accent-hover transition-colors text-[15px] font-semibold"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    )
  }

  // Testing phase
  return (
    <div className="min-h-screen bg-bg-primary">
      <div className="max-w-3xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[13px] text-text-muted">Checkpoint Test</span>
          <div className="flex items-center gap-4">
            <Timer
              totalSeconds={CHECKPOINT_SIZE * SECONDS_PER_QUESTION}
              onTimeUp={handleTimeUp}
              running={timerRunning}
            />
            <ProgressDots
              total={questions.length}
              current={currentIndex}
              results={dotResults}
            />
          </div>
        </div>

        <div className="text-[13px] text-text-secondary mb-6">
          Question {currentIndex + 1} of {questions.length}
        </div>

        <div className="border-t border-bg-tertiary pt-6" />

        {currentQuestion && (
          <QuestionRenderer
            question={currentQuestion}
            onAnswer={handleAnswer}
            showFeedback={false}
            disabled={false}
          />
        )}
      </div>
    </div>
  )
}
