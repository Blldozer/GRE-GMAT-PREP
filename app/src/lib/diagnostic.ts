import type { KnowledgeNode, Prerequisite, Encompassing, Question, UserKnowledge } from '../types'

export interface DiagnosticState {
  evidenceMap: Map<string, { positive: number; negative: number; confidence: number }>
  answeredQuestions: Set<string>
  questionHistory: { questionId: string; nodeId: string; correct: boolean; difficulty: number }[]
  currentNodeId: string
  currentDifficulty: number
  totalQuestions: number
}

const MAX_DIAGNOSTIC_QUESTIONS = 40
const CONFIDENCE_THRESHOLD = 0.7
const DECAY_FACTOR = 0.7
const SECTION_SWITCH_INTERVAL = 3 // alternate sections every 3–4 questions

/**
 * Initialize a diagnostic session — start at difficulty 3, pick a mid-graph quant node.
 */
export function initDiagnostic(
  nodes: KnowledgeNode[],
  _prerequisites: Prerequisite[]
): DiagnosticState {
  const evidenceMap = new Map<string, { positive: number; negative: number; confidence: number }>()
  for (const node of nodes) {
    evidenceMap.set(node.id, { positive: 0, negative: 0, confidence: 0 })
  }

  // Pick a mid-graph quant node as the starting point
  const startNode = nodes.find((n) => n.id === 'quant/algebra/equations')
    ?? nodes.find((n) => n.section === 'quant' && n.topic === 'algebra')
    ?? nodes.find((n) => n.section === 'quant')
    ?? nodes[0]

  return {
    evidenceMap,
    answeredQuestions: new Set(),
    questionHistory: [],
    currentNodeId: startNode.id,
    currentDifficulty: 3,
    totalQuestions: 0,
  }
}

/**
 * Select the next question for the diagnostic. Returns null if diagnostic is complete.
 */
export function selectNextQuestion(
  state: DiagnosticState,
  availableQuestions: Question[]
): Question | null {
  if (isDiagnosticComplete(state)) return null

  const unseenQuestions = availableQuestions.filter(
    (q) => !state.answeredQuestions.has(q.id) && !q.is_holdout && !q.flagged
  )

  if (unseenQuestions.length === 0) return null

  // Try to find an exact match for current (nodeId, difficulty)
  let candidates = unseenQuestions.filter(
    (q) => q.node_id === state.currentNodeId && q.difficulty === state.currentDifficulty
  )

  // If no exact match, try same node with any difficulty (prefer closest)
  if (candidates.length === 0) {
    candidates = unseenQuestions
      .filter((q) => q.node_id === state.currentNodeId)
      .sort((a, b) =>
        Math.abs(a.difficulty - state.currentDifficulty) -
        Math.abs(b.difficulty - state.currentDifficulty)
      )
  }

  // If still no match, try same section at current difficulty
  if (candidates.length === 0) {
    const section = state.currentNodeId.startsWith('quant') ? 'quant' : 'verbal'
    candidates = unseenQuestions
      .filter((q) => q.node_id.startsWith(section))
      .sort((a, b) =>
        Math.abs(a.difficulty - state.currentDifficulty) -
        Math.abs(b.difficulty - state.currentDifficulty)
      )
  }

  // Fallback: any unseen question
  if (candidates.length === 0) {
    candidates = unseenQuestions
  }

  return candidates[0] ?? null
}

/**
 * Process an answer during diagnostic and return updated state.
 */
export function processAnswer(
  state: DiagnosticState,
  question: Question,
  correct: boolean,
  prerequisites: Prerequisite[],
  _encompassings: Encompassing[]
): DiagnosticState {
  const newEvidence = new Map(state.evidenceMap)
  const newHistory = [
    ...state.questionHistory,
    { questionId: question.id, nodeId: question.node_id, correct, difficulty: question.difficulty },
  ]
  const newAnswered = new Set(state.answeredQuestions)
  newAnswered.add(question.id)

  const testedNode = question.node_id

  if (correct) {
    // Positive evidence to tested node
    updateEvidence(newEvidence, testedNode, 1.0, 0)

    // Decaying positive evidence to prerequisites (hop downward)
    propagateEvidenceToPrerequisites(newEvidence, testedNode, 1.0, prerequisites, DECAY_FACTOR)
  } else {
    // Negative evidence to tested node
    updateEvidence(newEvidence, testedNode, 0, 1.0)

    // Decaying negative evidence to post-requisites (hop upward)
    propagateEvidenceToPostrequisites(newEvidence, testedNode, 1.0, prerequisites, DECAY_FACTOR)
  }

  // Recalculate confidence for all affected nodes
  for (const [nodeId, ev] of newEvidence) {
    const totalEvidence = ev.positive + ev.negative
    if (totalEvidence > 0) {
      ev.confidence = Math.min(1.0, totalEvidence / 3.0) // 3 data points → confident
    }
    newEvidence.set(nodeId, ev)
  }

  // Decide next node and difficulty
  let nextDifficulty = state.currentDifficulty
  let nextNodeId = state.currentNodeId

  if (correct) {
    // Move harder: increase difficulty, or move to a higher node
    nextDifficulty = Math.min(5, state.currentDifficulty + 1)
    if (nextDifficulty > 5) {
      nextDifficulty = 3
      // Move to a post-requisite node (something that depends on current)
      const postReq = prerequisites.find((p) => p.from_node === testedNode)
      if (postReq) nextNodeId = postReq.to_node
    }
  } else {
    // Move easier: decrease difficulty, or move to a prerequisite node
    nextDifficulty = Math.max(1, state.currentDifficulty - 1)
    if (nextDifficulty < 1) {
      nextDifficulty = 3
    }
    // Move to a prerequisite node
    const preReq = prerequisites.find((p) => p.to_node === testedNode)
    if (preReq) nextNodeId = preReq.from_node
  }

  // Alternate between quant and verbal every SECTION_SWITCH_INTERVAL questions
  const newTotal = state.totalQuestions + 1
  if (newTotal % SECTION_SWITCH_INTERVAL === 0) {
    const currentSection = nextNodeId.startsWith('quant') ? 'quant' : 'verbal'
    const targetSection = currentSection === 'quant' ? 'verbal' : 'quant'

    // Find a node in the target section with lowest confidence
    let lowestConfidence = Infinity
    let lowestNode = nextNodeId

    for (const [nodeId, ev] of newEvidence) {
      if (nodeId.startsWith(targetSection) && ev.confidence < lowestConfidence) {
        lowestConfidence = ev.confidence
        lowestNode = nodeId
      }
    }
    nextNodeId = lowestNode
    nextDifficulty = 3 // Reset difficulty when switching sections
  }

  // If current node has high confidence, pick the node with lowest confidence instead
  const currentEv = newEvidence.get(nextNodeId)
  if (currentEv && currentEv.confidence >= CONFIDENCE_THRESHOLD) {
    let lowestConfidence = Infinity
    let lowestNode = nextNodeId
    for (const [nodeId, ev] of newEvidence) {
      if (ev.confidence < lowestConfidence) {
        lowestConfidence = ev.confidence
        lowestNode = nodeId
      }
    }
    if (lowestConfidence < CONFIDENCE_THRESHOLD) {
      nextNodeId = lowestNode
      nextDifficulty = 3
    }
  }

  return {
    evidenceMap: newEvidence,
    answeredQuestions: newAnswered,
    questionHistory: newHistory,
    currentNodeId: nextNodeId,
    currentDifficulty: nextDifficulty,
    totalQuestions: newTotal,
  }
}

/**
 * Check if the diagnostic is complete.
 */
export function isDiagnosticComplete(state: DiagnosticState): boolean {
  if (state.totalQuestions >= MAX_DIAGNOSTIC_QUESTIONS) return true

  // Check if all nodes have confidence > threshold
  let allConfident = true
  for (const [, ev] of state.evidenceMap) {
    if (ev.confidence < CONFIDENCE_THRESHOLD) {
      allConfident = false
      break
    }
  }
  return allConfident
}

/**
 * Convert the diagnostic evidence map into initial UserKnowledge rows.
 */
export function computeInitialKnowledge(
  state: DiagnosticState,
  nodes: KnowledgeNode[]
): Partial<UserKnowledge>[] {
  const results: Partial<UserKnowledge>[] = []

  for (const node of nodes) {
    const ev = state.evidenceMap.get(node.id)
    if (!ev) continue

    const netEvidence = ev.positive - ev.negative
    const totalEvidence = ev.positive + ev.negative

    // Estimate accuracy from evidence ratio
    const estimatedAccuracy = totalEvidence > 0
      ? Math.max(0, Math.min(1, ev.positive / totalEvidence))
      : 0.5

    // Estimate rep_count from net positive evidence
    const repCount = Math.max(0, netEvidence * 1.5)

    // Estimate memory from how positive the evidence is
    const memory = Math.max(0, Math.min(1, 0.5 + netEvidence * 0.2))

    // Determine highest difficulty passed from question history
    let highestDiffPassed = 0
    for (const entry of state.questionHistory) {
      if (entry.nodeId === node.id && entry.correct && entry.difficulty > highestDiffPassed) {
        highestDiffPassed = entry.difficulty
      }
    }

    // Compute star rating
    const starRating = computeStarRatingFromValues(repCount, estimatedAccuracy, highestDiffPassed)

    // Count direct attempts/correct from question history
    const directAttempts = state.questionHistory.filter((e) => e.nodeId === node.id)
    const totalAttempted = directAttempts.length
    const totalCorrect = directAttempts.filter((e) => e.correct).length

    results.push({
      node_id: node.id,
      rep_count: Math.round(repCount * 100) / 100,
      memory: Math.round(memory * 100) / 100,
      interval_days: Math.max(1, Math.pow(2, repCount)),
      last_rep_date: new Date().toISOString(),
      learning_speed: 1.0,
      total_attempted: totalAttempted,
      total_correct: totalCorrect,
      accuracy: Math.round(estimatedAccuracy * 100) / 100,
      highest_difficulty_passed: highestDiffPassed,
      star_rating: starRating,
    })
  }

  return results
}

// --- Internal helpers ---

function updateEvidence(
  map: Map<string, { positive: number; negative: number; confidence: number }>,
  nodeId: string,
  positive: number,
  negative: number
) {
  const existing = map.get(nodeId)
  if (existing) {
    existing.positive += positive
    existing.negative += negative
    map.set(nodeId, existing)
  }
}

function propagateEvidenceToPrerequisites(
  map: Map<string, { positive: number; negative: number; confidence: number }>,
  nodeId: string,
  strength: number,
  prerequisites: Prerequisite[],
  decay: number,
  visited: Set<string> = new Set()
) {
  if (visited.has(nodeId)) return
  visited.add(nodeId)

  // Find all prerequisites of this node (from_node → nodeId means from_node is a prerequisite)
  const prereqs = prerequisites.filter((p) => p.to_node === nodeId)
  for (const prereq of prereqs) {
    const decayedStrength = strength * decay
    if (decayedStrength < 0.1) continue
    updateEvidence(map, prereq.from_node, decayedStrength, 0)
    propagateEvidenceToPrerequisites(map, prereq.from_node, decayedStrength, prerequisites, decay, visited)
  }
}

function propagateEvidenceToPostrequisites(
  map: Map<string, { positive: number; negative: number; confidence: number }>,
  nodeId: string,
  strength: number,
  prerequisites: Prerequisite[],
  decay: number,
  visited: Set<string> = new Set()
) {
  if (visited.has(nodeId)) return
  visited.add(nodeId)

  // Find all nodes that depend on this node (nodeId → to_node)
  const postReqs = prerequisites.filter((p) => p.from_node === nodeId)
  for (const postReq of postReqs) {
    const decayedStrength = strength * decay
    if (decayedStrength < 0.1) continue
    updateEvidence(map, postReq.to_node, 0, decayedStrength)
    propagateEvidenceToPostrequisites(map, postReq.to_node, decayedStrength, prerequisites, decay, visited)
  }
}

function computeStarRatingFromValues(
  repCount: number,
  accuracy: number,
  highestDiffPassed: number
): number {
  if (repCount >= 5 && accuracy > 0.9 && highestDiffPassed >= 5) return 5
  if (repCount >= 3 && accuracy >= 0.75 && highestDiffPassed >= 4) return 4
  if (repCount >= 2 && accuracy >= 0.6 && highestDiffPassed >= 3) return 3
  if (repCount >= 1 && accuracy >= 0.4) return 2
  if (repCount < 1 || accuracy < 0.4) return 1
  return 0
}
