import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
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
import Timer from '../components/Timer'

const QUIZ_SIZE = 12
const SECONDS_PER_QUESTION = 90

type Phase = 'loading' | 'testing' | 'results'

interface QuizResult {
  question: Question
  userAnswer: string
  isCorrect: boolean
  nodeName: string
}

export default function Quiz() {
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
  const [results, setResults] = useState<QuizResult[]>([])
  const [dotResults, setDotResults] = useState<('correct' | 'incorrect' | null)[]>([])
  const [timerRunning, setTimerRunning] = useState(false)

  // Session-first
  const [sessionId, setSessionId] = useState<string | null>(null)

  // Load quiz questions
  useEffect(() => {
    if (!user || knowledge.length === 0) return

    async function loadData() {
      try {
        // Create session first
        const { data: sessionData, error: sessionError } = await supabase
          .from('sessions')
          .insert({
            user_id: user!.id,
            session_type: 'quiz',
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

        // Get recent quiz sessions to find least-quizzed nodes
        const { data: sessionHistoryData } = await supabase
          .from('sessions')
          .select('focus_node_id')
          .eq('user_id', user!.id)
          .eq('session_type', 'quiz')
          .order('created_at', { ascending: false })
          .limit(50)

        const quizNodeCounts = new Map<string, number>()
        for (const s of sessionHistoryData ?? []) {
          const nid = (s as { focus_node_id: string | null }).focus_node_id
          if (nid) {
            quizNodeCounts.set(nid, (quizNodeCounts.get(nid) ?? 0) + 1)
          }
        }

        // Load questions, encompassings, nodes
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
        const allNodes = (nodesRes.data as KnowledgeNode[]) ?? []
        setEncompassings((encRes.data as Encompassing[]) ?? [])
        setNodes(allNodes)

        const nodeMap = new Map(allNodes.map((n) => [n.id, n]))

        const nodeScores: { nodeId: string; score: number; section: string }[] = []
        for (const uk of knowledge) {
          const node = nodeMap.get(uk.node_id)
          if (!node) continue

          const quizCount = quizNodeCounts.get(uk.node_id) ?? 0
          const targetDifficulty = Math.max(1, Math.min(5, uk.star_rating))

          const availableQs = allQuestions.filter(
            (q) => q.node_id === uk.node_id && Math.abs(q.difficulty - targetDifficulty) <= 1
          )
          if (availableQs.length === 0) continue

          const score = 10 - quizCount + Math.random() * 2
          nodeScores.push({ nodeId: uk.node_id, score, section: node.section })
        }

        nodeScores.sort((a, b) => b.score - a.score)

        const quantNodes = nodeScores.filter((n) => n.section === 'quant')
        const verbalNodes = nodeScores.filter((n) => n.section === 'verbal')

        const selectedNodeIds: string[] = []
        let qi = 0
        let vi = 0
        while (selectedNodeIds.length < QUIZ_SIZE && (qi < quantNodes.length || vi < verbalNodes.length)) {
          if (qi < quantNodes.length) {
            selectedNodeIds.push(quantNodes[qi].nodeId)
            qi++
          }
          if (selectedNodeIds.length >= QUIZ_SIZE) break
          if (vi < verbalNodes.length) {
            selectedNodeIds.push(verbalNodes[vi].nodeId)
            vi++
          }
        }

        const selectedQuestions: Question[] = []
        for (const nodeId of selectedNodeIds) {
          const uk = knowledge.find((k) => k.node_id === nodeId)
          const targetDiff = Math.max(1, Math.min(5, uk?.star_rating ?? 3))

          const candidates = allQuestions.filter(
            (q) =>
              q.node_id === nodeId &&
              Math.abs(q.difficulty - targetDiff) <= 1 &&
              !selectedQuestions.some((sq) => sq.id === q.id)
          )

          if (candidates.length > 0) {
            const pick = candidates[Math.floor(Math.random() * candidates.length)]
            selectedQuestions.push(pick)
          }
        }

        const finalQuestions = selectedQuestions
          .sort(() => Math.random() - 0.5)
          .slice(0, QUIZ_SIZE)

        if (finalQuestions.length === 0) {
          setError('No questions available for a quiz right now.')
          return
        }

        setQuestions(finalQuestions)
        setPhase('testing')
        setTimerRunning(true)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load quiz data')
      }
    }

    loadData()
  }, [user, knowledge.length > 0])

  const currentQuestion = questions[currentIndex] ?? null

  const handleAnswer = useCallback(
    (selected: string) => {
      if (!currentQuestion || phase !== 'testing') return

      const correct =
        selected.toLowerCase() === currentQuestion.correct_answer.toLowerCase()

      const node = nodes.find((n) => n.id === currentQuestion.node_id)

      setResults((prev) => [
        ...prev,
        {
          question: currentQuestion,
          userAnswer: selected,
          isCorrect: correct,
          nodeName: node?.display_name ?? currentQuestion.node_id,
        },
      ])
      setDotResults((prev) => [...prev, correct ? 'correct' : 'incorrect'])

      // Log response with session_id
      if (user && sessionId) {
        supabase
          .from('responses')
          .insert({
            user_id: user.id,
            question_id: currentQuestion.id,
            session_id: sessionId,
            selected_answer: selected,
            is_correct: correct,
          })
          .then(() => {})
      }

      if (currentIndex + 1 < questions.length) {
        setCurrentIndex((prev) => prev + 1)
      } else {
        completeQuiz([
          ...results,
          {
            question: currentQuestion,
            userAnswer: selected,
            isCorrect: correct,
            nodeName: node?.display_name ?? currentQuestion.node_id,
          },
        ])
      }
    },
    [currentQuestion, phase, currentIndex, questions.length, results, user, nodes, sessionId]
  )

  const handleTimeUp = useCallback(() => {
    setTimerRunning(false)
    completeQuiz(results)
  }, [results])

  const completeQuiz = useCallback(
    async (allResults: QuizResult[]) => {
      setTimerRunning(false)

      if (!user || knowledge.length === 0) {
        setPhase('results')
        return
      }

      const nodeAccuracy = new Map<string, { correct: number; total: number }>()
      for (const result of allResults) {
        const existing = nodeAccuracy.get(result.question.node_id) ?? { correct: 0, total: 0 }
        existing.total++
        if (result.isCorrect) existing.correct++
        nodeAccuracy.set(result.question.node_id, existing)
      }

      let currentKnowledge = [...knowledge]

      for (const [nodeId, stats] of nodeAccuracy) {
        const accuracy = stats.total > 0 ? stats.correct / stats.total : 0

        currentKnowledge = processRepetition({
          userKnowledge: currentKnowledge,
          nodeId,
          accuracy,
          encompassings,
        })

        const nodeUk = currentKnowledge.find((uk) => uk.node_id === nodeId)
        if (nodeUk) {
          nodeUk.learning_speed = updateLearningSpeed(nodeUk, accuracy)
        }
      }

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

        // Update profile counters
        await incrementCounters({
          questionsAnswered: allResults.length,
        })
      } catch (err) {
        console.error('Failed to save quiz results:', err)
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

    return (
      <div className="min-h-screen bg-bg-primary">
        <div className="max-w-3xl mx-auto px-4 py-8">
          <h1 className="text-[22px] font-semibold text-text-primary mb-2">
            Quiz Complete
          </h1>
          <p className="text-[15px] text-text-secondary mb-6">
            {totalCorrect}/{results.length} correct ({accuracy}%)
          </p>

          <div className="space-y-6 mb-8">
            {results.map((result, i) => (
              <div key={i} className="border-b border-bg-tertiary pb-6">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-[13px] text-text-muted">
                    Question {i + 1} — {result.nodeName}
                  </div>
                  {!result.isCorrect && (
                    <button
                      onClick={() =>
                        navigate(
                          `/drill/${encodeURIComponent(result.question.node_id)}?difficulty=${result.question.difficulty}`
                        )
                      }
                      className="text-[13px] text-accent hover:text-accent-hover transition-colors"
                    >
                      Remediate
                    </button>
                  )}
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
          <span className="text-[13px] text-text-muted">Weekly Quiz</span>
          <div className="flex items-center gap-4">
            <Timer
              totalSeconds={QUIZ_SIZE * SECONDS_PER_QUESTION}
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
