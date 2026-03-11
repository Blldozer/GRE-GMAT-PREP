import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useUserKnowledge } from '../hooks/useUserKnowledge'
import StarRating from '../components/StarRating'
import type { Session, KnowledgeNode, Response as ResponseType } from '../types'

interface ScorePoint {
  date: string
  score: number
}

export default function Analytics() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { knowledge } = useUserKnowledge()

  const [sessions, setSessions] = useState<Session[]>([])
  const [nodes, setNodes] = useState<KnowledgeNode[]>([])
  const [responses, setResponses] = useState<ResponseType[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user) return

    async function loadData() {
      try {
        const [sessionsRes, nodesRes, responsesRes] = await Promise.all([
          supabase
            .from('sessions')
            .select('*')
            .eq('user_id', user!.id)
            .order('created_at', { ascending: true }),
          supabase.from('knowledge_nodes').select('*'),
          supabase
            .from('responses')
            .select('*')
            .eq('user_id', user!.id)
            .order('created_at', { ascending: false })
            .limit(500),
        ])

        setSessions((sessionsRes.data as Session[]) ?? [])
        setNodes((nodesRes.data as KnowledgeNode[]) ?? [])
        setResponses((responsesRes.data as ResponseType[]) ?? [])
      } catch (err) {
        console.error('Failed to load analytics:', err)
      } finally {
        setLoading(false)
      }
    }

    loadData()
  }, [user])

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center">
        <p className="text-text-muted text-[15px]">Loading analytics...</p>
      </div>
    )
  }

  const nodeMap = new Map(nodes.map((n) => [n.id, n]))

  // --- Score Projection Data ---
  const scorePoints: ScorePoint[] = []
  const scoreSessions = sessions.filter(
    (s) =>
      s.completed &&
      (s.session_type === 'checkpoint_test' ||
        s.session_type === 'quiz' ||
        s.session_type === 'section_sim') &&
      s.question_count &&
      s.correct_count !== undefined &&
      s.correct_count !== null
  )

  for (const s of scoreSessions) {
    const accuracy = s.question_count! > 0 ? s.correct_count! / s.question_count! : 0
    const estimatedScore = 130 + Math.round(accuracy * 40)
    const date = new Date(s.created_at).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    })
    scorePoints.push({ date, score: Math.min(170, estimatedScore) })
  }

  // --- Accuracy by Topic ---
  const topicAccuracy: { nodeId: string; name: string; accuracy: number; starRating: number }[] = []
  for (const uk of knowledge) {
    const node = nodeMap.get(uk.node_id)
    if (!node || uk.total_attempted === 0) continue
    topicAccuracy.push({
      nodeId: uk.node_id,
      name: node.display_name,
      accuracy: uk.accuracy,
      starRating: uk.star_rating,
    })
  }
  topicAccuracy.sort((a, b) => a.accuracy - b.accuracy)

  // --- Weak Spots ---
  const weakSpots = knowledge
    .filter((uk) => uk.star_rating <= 2 && uk.total_attempted > 0)
    .sort((a, b) => a.star_rating - b.star_rating)

  // --- Recent Sessions ---
  const recentSessions = [...sessions]
    .reverse()
    .slice(0, 20)

  // --- Time Analysis ---
  const timeByNode = new Map<string, { totalTime: number; count: number }>()
  for (const r of responses) {
    if (r.time_spent_seconds && r.time_spent_seconds > 0) {
      // Find the question's node from knowledge (approximate by using question_id)
      // For simplicity, group by session focus_node_id or skip if unavailable
      const existing = timeByNode.get(r.question_id) ?? { totalTime: 0, count: 0 }
      existing.totalTime += r.time_spent_seconds
      existing.count++
      timeByNode.set(r.question_id, existing)
    }
  }

  // Aggregate time by knowledge node using responses
  const nodeTimeMap = new Map<string, { totalTime: number; count: number }>()
  for (const uk of knowledge) {
    if (uk.avg_time_seconds && uk.avg_time_seconds > 0) {
      nodeTimeMap.set(uk.node_id, {
        totalTime: uk.avg_time_seconds * uk.total_attempted,
        count: uk.total_attempted,
      })
    }
  }

  const timeAnalysis: { nodeId: string; name: string; avgSeconds: number }[] = []
  for (const [nodeId, stats] of nodeTimeMap) {
    const node = nodeMap.get(nodeId)
    if (!node || stats.count === 0) continue
    timeAnalysis.push({
      nodeId,
      name: node.display_name,
      avgSeconds: Math.round(stats.totalTime / stats.count),
    })
  }
  timeAnalysis.sort((a, b) => b.avgSeconds - a.avgSeconds)

  return (
    <div className="min-h-screen bg-bg-primary">
      <div className="max-w-4xl mx-auto px-4 py-8">
        <h1 className="text-[22px] font-semibold text-text-primary mb-6">Analytics</h1>

        {/* Score Projection */}
        <div className="bg-bg-secondary rounded p-5 mb-6">
          <h2 className="text-[13px] font-semibold text-text-secondary uppercase tracking-wide mb-4">
            Score Projection
          </h2>
          {scorePoints.length > 1 ? (
            <LineChart points={scorePoints} />
          ) : (
            <p className="text-[14px] text-text-muted">
              Complete more checkpoint tests or quizzes to see your score trend.
            </p>
          )}
        </div>

        {/* Accuracy by Topic */}
        <div className="bg-bg-secondary rounded p-5 mb-6">
          <h2 className="text-[13px] font-semibold text-text-secondary uppercase tracking-wide mb-4">
            Accuracy by Topic
          </h2>
          {topicAccuracy.length > 0 ? (
            <div className="space-y-2">
              {topicAccuracy.map((t) => (
                <div key={t.nodeId} className="flex items-center gap-3">
                  <span className="text-[14px] text-text-primary w-48 truncate">{t.name}</span>
                  <StarRating rating={t.starRating} size="sm" />
                  <div className="flex-1 bg-bg-tertiary rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${barColor(t.starRating)}`}
                      style={{ width: `${Math.round(t.accuracy * 100)}%` }}
                    />
                  </div>
                  <span className="text-[13px] text-text-muted w-12 text-right">
                    {Math.round(t.accuracy * 100)}%
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[14px] text-text-muted">No topic data yet.</p>
          )}
        </div>

        {/* Star Progression Grid */}
        <div className="bg-bg-secondary rounded p-5 mb-6">
          <h2 className="text-[13px] font-semibold text-text-secondary uppercase tracking-wide mb-4">
            Star Progression
          </h2>
          {knowledge.length > 0 ? (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {knowledge
                .sort((a, b) => {
                  const nodeA = nodeMap.get(a.node_id)
                  const nodeB = nodeMap.get(b.node_id)
                  return (nodeA?.section ?? '').localeCompare(nodeB?.section ?? '')
                })
                .map((uk) => {
                  const node = nodeMap.get(uk.node_id)
                  return (
                    <div
                      key={uk.node_id}
                      className="flex items-center justify-between bg-bg-tertiary rounded px-3 py-2"
                    >
                      <span className="text-[13px] text-text-primary truncate mr-2">
                        {node?.display_name ?? uk.node_id}
                      </span>
                      <StarRating rating={uk.star_rating} size="sm" />
                    </div>
                  )
                })}
            </div>
          ) : (
            <p className="text-[14px] text-text-muted">No knowledge data yet.</p>
          )}
        </div>

        {/* Recent Sessions */}
        <div className="bg-bg-secondary rounded p-5 mb-6">
          <h2 className="text-[13px] font-semibold text-text-secondary uppercase tracking-wide mb-4">
            Recent Sessions
          </h2>
          {recentSessions.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-[14px]">
                <thead>
                  <tr className="text-text-secondary text-left">
                    <th className="pb-2 pr-4">Type</th>
                    <th className="pb-2 pr-4">Focus</th>
                    <th className="pb-2 pr-4">Accuracy</th>
                    <th className="pb-2">Date</th>
                  </tr>
                </thead>
                <tbody className="text-text-primary">
                  {recentSessions.map((s) => {
                    const acc =
                      s.question_count && s.question_count > 0
                        ? Math.round(((s.correct_count ?? 0) / s.question_count) * 100)
                        : null
                    const focusNode = s.focus_node_id
                      ? nodeMap.get(s.focus_node_id)?.display_name ?? s.focus_node_id
                      : s.section ?? '—'
                    const date = new Date(s.created_at).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                    })

                    return (
                      <tr key={s.id} className="border-t border-bg-tertiary">
                        <td className="py-2 pr-4">
                          <span className="text-[13px] text-text-secondary">
                            {formatSessionType(s.session_type)}
                          </span>
                        </td>
                        <td className="py-2 pr-4 truncate max-w-[200px]">{focusNode}</td>
                        <td className="py-2 pr-4">
                          {acc !== null ? (
                            <span
                              className={`${
                                acc >= 75 ? 'text-correct' : acc >= 50 ? 'text-warning' : 'text-incorrect'
                              }`}
                            >
                              {acc}%
                            </span>
                          ) : (
                            <span className="text-text-muted">—</span>
                          )}
                        </td>
                        <td className="py-2 text-text-muted">{date}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[14px] text-text-muted">No sessions yet.</p>
          )}
        </div>

        {/* Weak Spots */}
        <div className="bg-bg-secondary rounded p-5 mb-6">
          <h2 className="text-[13px] font-semibold text-text-secondary uppercase tracking-wide mb-4">
            Weak Spots
          </h2>
          {weakSpots.length > 0 ? (
            <div className="space-y-2">
              {weakSpots.map((uk) => {
                const node = nodeMap.get(uk.node_id)
                return (
                  <div
                    key={uk.node_id}
                    className="flex items-center justify-between bg-bg-tertiary rounded px-4 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <StarRating rating={uk.star_rating} size="sm" />
                      <span className="text-[14px] text-text-primary">
                        {node?.display_name ?? uk.node_id}
                      </span>
                      <span className="text-[13px] text-text-muted">
                        {Math.round(uk.accuracy * 100)}% accuracy
                      </span>
                    </div>
                    <button
                      onClick={() =>
                        navigate(
                          `/drill/${encodeURIComponent(uk.node_id)}?difficulty=${Math.max(1, uk.highest_difficulty_passed || 1)}`
                        )
                      }
                      className="text-[13px] text-accent hover:text-accent-hover transition-colors"
                    >
                      Drill
                    </button>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="text-[14px] text-text-muted">
              No weak spots — all topics are at 3 stars or above.
            </p>
          )}
        </div>

        {/* Time Analysis */}
        {timeAnalysis.length > 0 && (
          <div className="bg-bg-secondary rounded p-5 mb-6">
            <h2 className="text-[13px] font-semibold text-text-secondary uppercase tracking-wide mb-4">
              Average Time per Question by Topic
            </h2>
            <div className="space-y-2">
              {timeAnalysis.slice(0, 15).map((t) => {
                const maxTime = Math.max(...timeAnalysis.map((x) => x.avgSeconds), 1)
                return (
                  <div key={t.nodeId} className="flex items-center gap-3">
                    <span className="text-[14px] text-text-primary w-48 truncate">{t.name}</span>
                    <div className="flex-1 bg-bg-tertiary rounded-full h-2 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{ width: `${(t.avgSeconds / maxTime) * 100}%` }}
                      />
                    </div>
                    <span className="text-[13px] text-text-muted w-12 text-right">
                      {t.avgSeconds}s
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <button
          onClick={() => navigate('/')}
          className="px-5 py-2.5 bg-bg-secondary text-text-primary rounded hover:bg-bg-tertiary transition-colors text-[15px]"
        >
          Back to Dashboard
        </button>
      </div>
    </div>
  )
}

// --- Inline SVG Line Chart ---

function LineChart({ points }: { points: ScorePoint[] }) {
  if (points.length < 2) return null

  const width = 600
  const height = 200
  const padding = { top: 20, right: 20, bottom: 30, left: 40 }
  const chartW = width - padding.left - padding.right
  const chartH = height - padding.top - padding.bottom

  const scores = points.map((p) => p.score)
  const minScore = Math.max(130, Math.min(...scores) - 5)
  const maxScore = Math.min(170, Math.max(...scores) + 5)
  const range = maxScore - minScore || 1

  const xStep = chartW / (points.length - 1)

  const pathPoints = points.map((p, i) => {
    const x = padding.left + i * xStep
    const y = padding.top + chartH - ((p.score - minScore) / range) * chartH
    return { x, y }
  })

  const pathD = pathPoints
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
    .join(' ')

  // Y-axis ticks
  const yTicks: number[] = []
  for (let s = Math.ceil(minScore / 5) * 5; s <= maxScore; s += 5) {
    yTicks.push(s)
  }

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full max-w-[600px]"
      preserveAspectRatio="xMidYMid meet"
    >
      {/* Y-axis gridlines and labels */}
      {yTicks.map((tick) => {
        const y = padding.top + chartH - ((tick - minScore) / range) * chartH
        return (
          <g key={tick}>
            <line
              x1={padding.left}
              y1={y}
              x2={width - padding.right}
              y2={y}
              stroke="#1E2328"
              strokeWidth="1"
            />
            <text
              x={padding.left - 8}
              y={y + 4}
              textAnchor="end"
              fill="#5C6370"
              fontSize="11"
            >
              {tick}
            </text>
          </g>
        )
      })}

      {/* Line */}
      <path d={pathD} fill="none" stroke="#4A9EF5" strokeWidth="2" strokeLinejoin="round" />

      {/* Dots */}
      {pathPoints.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r="3" fill="#4A9EF5" />
      ))}

      {/* X-axis labels (show every Nth for readability) */}
      {points.map((p, i) => {
        const showLabel = points.length <= 10 || i % Math.ceil(points.length / 8) === 0
        if (!showLabel) return null
        const x = padding.left + i * xStep
        return (
          <text
            key={i}
            x={x}
            y={height - 5}
            textAnchor="middle"
            fill="#5C6370"
            fontSize="10"
          >
            {p.date}
          </text>
        )
      })}
    </svg>
  )
}

// --- Helpers ---

function barColor(starRating: number): string {
  if (starRating >= 5) return 'bg-accent'
  if (starRating >= 4) return 'bg-correct'
  if (starRating >= 3) return 'bg-warning'
  if (starRating >= 2) return 'bg-[#FB923C]'
  return 'bg-incorrect'
}

function formatSessionType(type: string): string {
  const map: Record<string, string> = {
    diagnostic: 'Diagnostic',
    mini_drill: 'Mini Drill',
    checkpoint_test: 'Checkpoint',
    quiz: 'Quiz',
    section_sim: 'Simulation',
    vocab_review: 'Vocab Review',
    remediation: 'Remediation',
  }
  return map[type] ?? type
}
