import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useUserKnowledge } from '../hooks/useUserKnowledge'
import { useProfile } from '../hooks/useProfile'
import { estimateScore } from '../lib/score-estimation'
import type { Question, KnowledgeNode } from '../types'
import QuestionRenderer from '../components/QuestionRenderer'
import FeedbackPanel from '../components/FeedbackPanel'
import ProgressDots from '../components/ProgressDots'
import Timer from '../components/Timer'

const SECTION_CONFIG = {
  quant: { questions: 27, minutes: 47, label: 'Quantitative Reasoning' },
  verbal: { questions: 27, minutes: 41, label: 'Verbal Reasoning' },
} as const

type SectionChoice = 'quant' | 'verbal'
type Phase = 'choose' | 'loading' | 'testing' | 'results'

interface SimResult {
  question: Question
  userAnswer: string
  isCorrect: boolean
  nodeName: string
}

export default function SectionSim() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { knowledge } = useUserKnowledge()
  const { incrementCounters } = useProfile()

  const [phase, setPhase] = useState<Phase>('choose')
  const [section, setSection] = useState<SectionChoice>('quant')
  const [error, setError] = useState<string | null>(null)
  const [questions, setQuestions] = useState<Question[]>([])
  const [nodes, setNodes] = useState<KnowledgeNode[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [results, setResults] = useState<SimResult[]>([])
  const [dotResults, setDotResults] = useState<('correct' | 'incorrect' | null)[]>([])
  const [timerRunning, setTimerRunning] = useState(false)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [expandedResults, setExpandedResults] = useState<Set<number>>(new Set())

  const config = SECTION_CONFIG[section]

  // Load simulation questions
  const startSimulation = useCallback(
    async (sec: SectionChoice) => {
      if (!user) return

      setSection(sec)
      setPhase('loading')

      try {
        // Create session first
        const { data: sessionData, error: sessionError } = await supabase
          .from('sessions')
          .insert({
            user_id: user.id,
            session_type: 'section_sim',
            section: sec,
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
          .eq('user_id', user.id)

        const answeredIds = new Set(
          (responseData ?? []).map((r: { question_id: string }) => r.question_id)
        )

        // Load all questions and nodes
        const [questionsRes, nodesRes] = await Promise.all([
          supabase
            .from('questions')
            .select('*')
            .eq('is_holdout', false)
            .eq('flagged', false),
          supabase.from('knowledge_nodes').select('*'),
        ])

        if (questionsRes.error) throw questionsRes.error

        const allNodes = (nodesRes.data as KnowledgeNode[]) ?? []
        setNodes(allNodes)

        const sectionNodeIds = new Set(
          allNodes.filter((n) => n.section === sec).map((n) => n.id)
        )

        const unseenQuestions = ((questionsRes.data as Question[]) ?? []).filter(
          (q) => !answeredIds.has(q.id) && sectionNodeIds.has(q.node_id)
        )

        const cfg = SECTION_CONFIG[sec]

        const easyPool = unseenQuestions.filter((q) => q.difficulty <= 2)
        const medPool = unseenQuestions.filter((q) => q.difficulty === 3)
        const hardPool = unseenQuestions.filter((q) => q.difficulty >= 4)

        const shuffle = <T,>(arr: T[]): T[] => [...arr].sort(() => Math.random() - 0.5)

        const easyCount = Math.round(cfg.questions * 0.2)
        const medCount = Math.round(cfg.questions * 0.5)
        const hardCount = cfg.questions - easyCount - medCount

        const selected: Question[] = [
          ...shuffle(easyPool).slice(0, easyCount),
          ...shuffle(medPool).slice(0, medCount),
          ...shuffle(hardPool).slice(0, hardCount),
        ]

        if (selected.length < cfg.questions) {
          const selectedIds = new Set(selected.map((q) => q.id))
          const filler = shuffle(
            unseenQuestions.filter((q) => !selectedIds.has(q.id))
          ).slice(0, cfg.questions - selected.length)
          selected.push(...filler)
        }

        const finalQuestions = shuffle(selected).slice(0, cfg.questions)

        if (finalQuestions.length === 0) {
          setError('No unseen questions available for this section simulation.')
          return
        }

        setQuestions(finalQuestions)
        setPhase('testing')
        setTimerRunning(true)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load simulation')
      }
    },
    [user]
  )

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
        completeSimulation([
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
    completeSimulation(results)
  }, [results])

  const completeSimulation = useCallback(
    async (allResults: SimResult[]) => {
      setTimerRunning(false)

      if (!user) {
        setPhase('results')
        return
      }

      try {
        // Update session as completed
        const totalCorrect = allResults.filter((r) => r.isCorrect).length
        if (sessionId) {
          await supabase
            .from('sessions')
            .update({
              question_count: allResults.length,
              correct_count: totalCorrect,
              total_time_seconds: SECTION_CONFIG[section].minutes * 60,
              completed: true,
            })
            .eq('id', sessionId)
        }

        // Update profile counters
        await incrementCounters({
          questionsAnswered: allResults.length,
          studyTimeSeconds: SECTION_CONFIG[section].minutes * 60,
        })
      } catch (err) {
        console.error('Failed to save simulation results:', err)
      }

      setPhase('results')
    },
    [user, section, sessionId, incrementCounters]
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

  // --- Score estimation ---

  function estimateSectionScore(allResults: SimResult[]): number {
    if (allResults.length === 0) return 130

    let weightedCorrect = 0
    let totalWeight = 0

    for (const r of allResults) {
      const weight = r.question.difficulty
      totalWeight += weight
      if (r.isCorrect) weightedCorrect += weight
    }

    const weightedAccuracy = totalWeight > 0 ? weightedCorrect / totalWeight : 0
    return Math.max(130, Math.min(170, 130 + Math.round(weightedAccuracy * 40)))
  }

  function getNodeAccuracy(allResults: SimResult[]) {
    const nodeStats = new Map<string, { correct: number; total: number; name: string }>()
    for (const r of allResults) {
      const existing = nodeStats.get(r.question.node_id) ?? {
        correct: 0,
        total: 0,
        name: r.nodeName,
      }
      existing.total++
      if (r.isCorrect) existing.correct++
      nodeStats.set(r.question.node_id, existing)
    }
    return nodeStats
  }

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

  if (phase === 'choose') {
    return (
      <div className="min-h-screen bg-bg-primary">
        <div className="max-w-3xl mx-auto px-4 py-8">
          <h1 className="text-[22px] font-semibold text-text-primary mb-2">
            Section Simulation
          </h1>
          <p className="text-[15px] text-text-secondary mb-8">
            Full timed section under test conditions. Unseen questions only.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              onClick={() => startSimulation('quant')}
              className="bg-bg-secondary rounded p-6 text-left hover:bg-bg-tertiary transition-colors cursor-pointer"
            >
              <h2 className="text-[18px] font-semibold text-text-primary mb-2">
                Quantitative Reasoning
              </h2>
              <p className="text-[14px] text-text-secondary mb-3">
                27 questions in 47 minutes
              </p>
              <p className="text-[13px] text-text-muted">
                Arithmetic, algebra, geometry, data analysis
              </p>
            </button>

            <button
              onClick={() => startSimulation('verbal')}
              className="bg-bg-secondary rounded p-6 text-left hover:bg-bg-tertiary transition-colors cursor-pointer"
            >
              <h2 className="text-[18px] font-semibold text-text-primary mb-2">
                Verbal Reasoning
              </h2>
              <p className="text-[14px] text-text-secondary mb-3">
                27 questions in 41 minutes
              </p>
              <p className="text-[13px] text-text-muted">
                Text completion, sentence equivalence, reading comprehension
              </p>
            </button>
          </div>

          <button
            onClick={() => navigate('/')}
            className="mt-6 px-5 py-2.5 bg-bg-secondary text-text-primary rounded hover:bg-bg-tertiary transition-colors text-[15px]"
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
        <p className="text-text-muted text-[15px]">Loading simulation...</p>
      </div>
    )
  }

  if (phase === 'results') {
    const totalCorrect = results.filter((r) => r.isCorrect).length
    const accuracy = results.length > 0
      ? Math.round((totalCorrect / results.length) * 100)
      : 0
    const scoreEstimate = estimateSectionScore(results)
    const nodeAccuracy = getNodeAccuracy(results)

    const scoreData = estimateScore(knowledge)
    const targetScore = section === 'quant' ? scoreData.quant : scoreData.verbal

    return (
      <div className="min-h-screen bg-bg-primary">
        <div className="max-w-3xl mx-auto px-4 py-8">
          <h1 className="text-[22px] font-semibold text-text-primary mb-2">
            Simulation Complete
          </h1>
          <p className="text-[15px] text-text-secondary mb-6">
            {SECTION_CONFIG[section].label}
          </p>

          <div className="grid grid-cols-3 gap-4 mb-6">
            <div className="bg-bg-secondary rounded p-4 text-center">
              <div className="text-[13px] text-text-secondary mb-1">Estimated Score</div>
              <div className="text-[28px] font-semibold text-accent">{scoreEstimate}</div>
              <div className="text-[13px] text-text-muted">out of 170</div>
            </div>
            <div className="bg-bg-secondary rounded p-4 text-center">
              <div className="text-[13px] text-text-secondary mb-1">Accuracy</div>
              <div className="text-[22px] font-semibold text-text-primary">{accuracy}%</div>
              <div className="text-[13px] text-text-muted">
                {totalCorrect}/{results.length}
              </div>
            </div>
            <div className="bg-bg-secondary rounded p-4 text-center">
              <div className="text-[13px] text-text-secondary mb-1">vs Target</div>
              <div
                className={`text-[22px] font-semibold ${
                  scoreEstimate >= targetScore ? 'text-correct' : 'text-incorrect'
                }`}
              >
                {scoreEstimate >= targetScore ? '+' : ''}
                {scoreEstimate - targetScore}
              </div>
              <div className="text-[13px] text-text-muted">target: {targetScore}</div>
            </div>
          </div>

          <div className="bg-bg-secondary rounded p-5 mb-6">
            <h3 className="text-[13px] font-semibold text-text-secondary uppercase tracking-wide mb-3">
              Accuracy by Topic
            </h3>
            <div className="space-y-2">
              {Array.from(nodeAccuracy.entries()).map(([nodeId, stats]) => {
                const pct = Math.round((stats.correct / stats.total) * 100)
                return (
                  <div key={nodeId} className="flex items-center gap-3">
                    <span className="text-[14px] text-text-primary w-48 truncate">
                      {stats.name}
                    </span>
                    <div className="flex-1 bg-bg-tertiary rounded-full h-2 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          pct >= 75 ? 'bg-correct' : pct >= 50 ? 'bg-warning' : 'bg-incorrect'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-[13px] text-text-muted w-16 text-right">
                      {stats.correct}/{stats.total} ({pct}%)
                    </span>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="space-y-2 mb-8">
            <h3 className="text-[13px] font-semibold text-text-secondary uppercase tracking-wide mb-3">
              Question Details
            </h3>
            {results.map((result, i) => (
              <div key={i} className="border-b border-bg-tertiary">
                <button
                  onClick={() =>
                    setExpandedResults((prev) => {
                      const next = new Set(prev)
                      if (next.has(i)) next.delete(i)
                      else next.add(i)
                      return next
                    })
                  }
                  className="w-full flex items-center justify-between py-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[14px] font-semibold ${
                        result.isCorrect ? 'text-correct' : 'text-incorrect'
                      }`}
                    >
                      {result.isCorrect ? 'Correct' : 'Incorrect'}
                    </span>
                    <span className="text-[13px] text-text-muted">
                      Q{i + 1} — {result.nodeName}
                    </span>
                  </div>
                  <span className="text-[12px] text-text-muted">
                    {expandedResults.has(i) ? '▾' : '▸'}
                  </span>
                </button>
                {expandedResults.has(i) && (
                  <div className="pb-4">
                    <p className="text-[14px] text-text-primary mb-3 leading-[1.7]">
                      {result.question.question_text.slice(0, 400)}
                      {result.question.question_text.length > 400 ? '...' : ''}
                    </p>
                    <FeedbackPanel
                      question={result.question}
                      userAnswer={result.userAnswer}
                      isCorrect={result.isCorrect}
                    />
                  </div>
                )}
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
          <span className="text-[13px] text-text-muted">
            {SECTION_CONFIG[section].label} Simulation
          </span>
          <div className="flex items-center gap-4">
            <Timer
              totalSeconds={config.minutes * 60}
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
