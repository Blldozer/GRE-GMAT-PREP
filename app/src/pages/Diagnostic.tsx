import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useUserKnowledge } from '../hooks/useUserKnowledge'
import { useProfile } from '../hooks/useProfile'
import {
  initDiagnostic,
  selectNextQuestion,
  processAnswer,
  isDiagnosticComplete,
  computeInitialKnowledge,
} from '../lib/diagnostic'
import type { DiagnosticState } from '../lib/diagnostic'
import type { KnowledgeNode, Prerequisite, Encompassing, Question } from '../types'
import QuestionRenderer from '../components/QuestionRenderer'
import ProgressDots from '../components/ProgressDots'
import MasteryMap from '../components/MasteryMap'

type Phase = 'loading' | 'running' | 'feedback' | 'results'

export default function Diagnostic() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { updateKnowledge } = useUserKnowledge()
  const { incrementCounters } = useProfile()

  const [phase, setPhase] = useState<Phase>('loading')
  const [error, setError] = useState<string | null>(null)

  // Data from Supabase
  const [nodes, setNodes] = useState<KnowledgeNode[]>([])
  const [prerequisites, setPrerequisites] = useState<Prerequisite[]>([])
  const [encompassings, setEncompassings] = useState<Encompassing[]>([])
  const [allQuestions, setAllQuestions] = useState<Question[]>([])

  // Session-first: session created on mount
  const [sessionId, setSessionId] = useState<string | null>(null)

  // Diagnostic state
  const [diagState, setDiagState] = useState<DiagnosticState | null>(null)
  const [currentQuestion, setCurrentQuestion] = useState<Question | null>(null)
  const [userAnswer, setUserAnswer] = useState<string>('')
  const [lastCorrect, setLastCorrect] = useState<boolean | null>(null)
  const [results, setResults] = useState<('correct' | 'incorrect' | null)[]>([])

  // Load all required data on mount
  useEffect(() => {
    if (!user) return

    async function loadData() {
      try {
        // Create session first (session-first pattern)
        const { data: sessionData, error: sessionError } = await supabase
          .from('sessions')
          .insert({
            user_id: user!.id,
            session_type: 'diagnostic',
            completed: false,
          })
          .select('id')
          .single()

        if (sessionError) throw sessionError
        setSessionId(sessionData.id)

        const [nodesRes, prereqRes, encRes, questionsRes] = await Promise.all([
          supabase.from('knowledge_nodes').select('*'),
          supabase.from('prerequisites').select('*'),
          supabase.from('encompassings').select('*'),
          supabase.from('questions').select('*').eq('is_holdout', false).eq('flagged', false),
        ])

        if (nodesRes.error) throw nodesRes.error
        if (prereqRes.error) throw prereqRes.error
        if (encRes.error) throw encRes.error
        if (questionsRes.error) throw questionsRes.error

        const loadedNodes = (nodesRes.data as KnowledgeNode[]) ?? []
        const loadedPrereqs = (prereqRes.data as Prerequisite[]) ?? []
        const loadedEnc = (encRes.data as Encompassing[]) ?? []
        const loadedQuestions = (questionsRes.data as Question[]) ?? []

        setNodes(loadedNodes)
        setPrerequisites(loadedPrereqs)
        setEncompassings(loadedEnc)
        setAllQuestions(loadedQuestions)

        // Initialize diagnostic
        const state = initDiagnostic(loadedNodes, loadedPrereqs)
        setDiagState(state)

        // Select first question
        const firstQ = selectNextQuestion(state, loadedQuestions)
        if (firstQ) {
          setCurrentQuestion(firstQ)
          setPhase('running')
        } else {
          setError('No questions available for the diagnostic.')
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load diagnostic data')
      }
    }

    loadData()
  }, [user])

  // Handle answer submission
  const handleAnswer = useCallback(
    (selected: string) => {
      if (!diagState || !currentQuestion || phase !== 'running') return

      setUserAnswer(selected)
      const isCorrect =
        selected.toLowerCase() === currentQuestion.correct_answer.toLowerCase()
      setLastCorrect(isCorrect)

      setResults((prev) => [...prev, isCorrect ? 'correct' : 'incorrect'])

      // Process the answer and update diagnostic state
      const newState = processAnswer(
        diagState,
        currentQuestion,
        isCorrect,
        prerequisites,
        encompassings
      )
      setDiagState(newState)

      // Log response with session_id
      if (user && sessionId) {
        supabase.from('responses').insert({
          user_id: user.id,
          question_id: currentQuestion.id,
          session_id: sessionId,
          selected_answer: selected,
          is_correct: isCorrect,
        }).then(() => {})
      }

      setPhase('feedback')

      // Auto-advance after 2 seconds
      setTimeout(() => {
        advanceToNext(newState)
      }, 2000)
    },
    [diagState, currentQuestion, phase, prerequisites, encompassings, user, sessionId]
  )

  // Advance to next question or complete
  const advanceToNext = useCallback(
    (state: DiagnosticState) => {
      if (isDiagnosticComplete(state)) {
        finishDiagnostic(state)
        return
      }

      const nextQ = selectNextQuestion(state, allQuestions)
      if (!nextQ) {
        finishDiagnostic(state)
        return
      }

      setCurrentQuestion(nextQ)
      setUserAnswer('')
      setLastCorrect(null)
      setPhase('running')
    },
    [allQuestions]
  )

  // Complete the diagnostic
  const finishDiagnostic = useCallback(
    async (state: DiagnosticState) => {
      if (!user) return

      // Compute initial knowledge from evidence map
      const initialKnowledge = computeInitialKnowledge(state, nodes)

      // Insert into Supabase
      try {
        await updateKnowledge(initialKnowledge)

        // Update session as completed
        const totalCorrect = state.questionHistory.filter((h) => h.correct).length
        if (sessionId) {
          await supabase
            .from('sessions')
            .update({
              question_count: state.totalQuestions,
              correct_count: totalCorrect,
              completed: true,
            })
            .eq('id', sessionId)
        }

        // Update profile: set diagnostic complete, increment counters
        await incrementCounters({
          questionsAnswered: state.totalQuestions,
          setDiagnosticComplete: true,
        })
      } catch (err) {
        console.error('Failed to save diagnostic results:', err)
      }

      setPhase('results')
    },
    [user, nodes, updateKnowledge, sessionId, incrementCounters]
  )

  // Handle "Next" button click during feedback (overrides auto-advance)
  const handleNextClick = useCallback(() => {
    if (diagState && phase === 'feedback') {
      advanceToNext(diagState)
    }
  }, [diagState, phase, advanceToNext])

  // Keyboard shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (phase === 'running' && !userAnswer) {
        const key = e.key.toUpperCase()
        if (['A', 'B', 'C', 'D', 'E'].includes(key)) {
          handleAnswer(key)
        }
      }
      if (phase === 'feedback' && e.key === 'Enter') {
        handleNextClick()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [phase, userAnswer, handleAnswer, handleNextClick])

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
    const totalAnswered = diagState?.totalQuestions ?? 0
    const totalCorrect = diagState?.questionHistory.filter((h) => h.correct).length ?? 0
    const accuracy = totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0

    // Build user knowledge for mastery map display
    const initialKnowledge = diagState ? computeInitialKnowledge(diagState, nodes) : []

    return (
      <div className="min-h-screen bg-bg-primary">
        <div className="max-w-4xl mx-auto px-4 py-8">
          <h1 className="text-[22px] font-semibold text-text-primary mb-2">
            Diagnostic Complete
          </h1>
          <p className="text-[15px] text-text-secondary mb-8">
            {totalCorrect}/{totalAnswered} correct ({accuracy}%) — Your knowledge map has been initialized.
          </p>

          <div className="mb-8">
            <MasteryMap
              knowledgeNodes={nodes}
              userKnowledge={initialKnowledge.map((uk) => ({
                id: '',
                user_id: user?.id ?? '',
                node_id: uk.node_id ?? '',
                rep_count: uk.rep_count ?? 0,
                memory: uk.memory ?? 1,
                interval_days: uk.interval_days ?? 1,
                last_rep_date: uk.last_rep_date,
                learning_speed: uk.learning_speed ?? 1,
                total_attempted: uk.total_attempted ?? 0,
                total_correct: uk.total_correct ?? 0,
                accuracy: uk.accuracy ?? 0,
                avg_time_seconds: uk.avg_time_seconds,
                highest_difficulty_passed: uk.highest_difficulty_passed ?? 0,
                star_rating: uk.star_rating ?? 0,
              }))}
              onNodeClick={() => {}}
            />
          </div>

          <button
            onClick={() => navigate('/')}
            className="px-6 py-3 bg-accent text-white rounded hover:bg-accent-hover transition-colors text-[15px] font-semibold"
          >
            Go to Dashboard
          </button>
        </div>
      </div>
    )
  }

  // Running or feedback phase
  return (
    <div className="min-h-screen bg-bg-primary">
      <div className="max-w-3xl mx-auto px-4 py-8">
        {/* Minimal header */}
        <div className="flex items-center justify-between mb-2">
          <span className="text-[13px] text-text-muted">
            Adaptive Diagnostic
          </span>
          <ProgressDots
            total={40}
            current={diagState?.totalQuestions ?? 0}
            results={results}
          />
        </div>

        <div className="text-[13px] text-text-secondary mb-6">
          Question {(diagState?.totalQuestions ?? 0) + (phase === 'running' ? 1 : 0)} of ~40
        </div>

        <div className="border-t border-bg-tertiary pt-6" />

        {/* Question */}
        {currentQuestion && (
          <div>
            <QuestionRenderer
              question={currentQuestion}
              onAnswer={handleAnswer}
              showFeedback={phase === 'feedback'}
              userAnswer={phase === 'feedback' ? userAnswer : undefined}
              disabled={phase === 'feedback'}
            />

            {/* Brief feedback indicator during diagnostic */}
            {phase === 'feedback' && lastCorrect !== null && (
              <div className="mt-6">
                <div
                  className={`rounded px-5 py-3 text-[18px] font-semibold ${
                    lastCorrect
                      ? 'bg-correct-bg text-correct'
                      : 'bg-incorrect-bg text-incorrect'
                  }`}
                >
                  {lastCorrect ? 'Correct' : 'Incorrect'}
                </div>

                <button
                  onClick={handleNextClick}
                  className="mt-4 px-6 py-3 bg-accent text-white rounded hover:bg-accent-hover transition-colors text-[15px]"
                >
                  Next
                </button>
              </div>
            )}

            {/* Submit button when in running phase and answer selected */}
            {phase === 'running' && !userAnswer && (
              <div className="mt-6 text-[13px] text-text-muted">
                Select an answer to continue
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
