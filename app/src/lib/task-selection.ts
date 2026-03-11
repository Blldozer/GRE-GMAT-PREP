import type { KnowledgeNode, Prerequisite, Encompassing, UserKnowledge, DrillLog } from '../types'

export interface TaskRecommendation {
  type: 'review_drill' | 'new_learning' | 'remediation'
  nodeId: string
  difficulty: number
  reason: string
  reviewsCoveredImplicitly?: string[]
}

const MEMORY_DECAY_THRESHOLD = 0.5

/**
 * Select the next learning task that maximizes learning efficiency.
 *
 * Priority order:
 * 1. REVIEWS — nodes where memory has decayed below threshold
 * 2. NEW LEARNING — advance the knowledge frontier
 * 3. REMEDIATION — fix prerequisite gaps causing repeated failures
 *
 * Biases toward the section (quant/verbal) with the larger gap to 170.
 */
export function selectNextTask(
  userKnowledge: UserKnowledge[],
  nodes: KnowledgeNode[],
  prerequisites: Prerequisite[],
  encompassings: Encompassing[],
  recentDrills: DrillLog[]
): TaskRecommendation {
  const knowledgeMap = new Map(userKnowledge.map((uk) => [uk.node_id, uk]))
  const nodeMap = new Map(nodes.map((n) => [n.id, n]))

  // Determine section bias: which section has a larger gap to 170?
  const sectionBias = computeSectionBias(userKnowledge, nodes)

  // --- 3. REMEDIATION (check first so we can override other recommendations) ---
  const remediation = findRemediation(recentDrills, knowledgeMap, prerequisites, nodeMap)
  if (remediation) return remediation

  // --- 1. REVIEWS ---
  const review = findDueReviews(userKnowledge, nodes, encompassings, knowledgeMap, sectionBias)
  if (review) return review

  // --- 2. NEW LEARNING ---
  const newLearning = findNewLearning(
    userKnowledge, nodes, prerequisites, encompassings,
    knowledgeMap, nodeMap, recentDrills, sectionBias
  )
  if (newLearning) return newLearning

  // Fallback: drill the weakest node
  const weakest = [...userKnowledge].sort((a, b) => a.star_rating - b.star_rating)[0]
  if (weakest) {
    const node = nodeMap.get(weakest.node_id)
    return {
      type: 'review_drill',
      nodeId: weakest.node_id,
      difficulty: Math.max(1, weakest.highest_difficulty_passed || 1),
      reason: `Review ${node?.display_name ?? weakest.node_id} — your weakest topic.`,
    }
  }

  // Absolute fallback
  return {
    type: 'new_learning',
    nodeId: nodes[0]?.id ?? '',
    difficulty: 1,
    reason: 'Start learning! Pick any topic to begin.',
  }
}

// --- REVIEW LOGIC ---

function findDueReviews(
  userKnowledge: UserKnowledge[],
  nodes: KnowledgeNode[],
  encompassings: Encompassing[],
  knowledgeMap: Map<string, UserKnowledge>,
  sectionBias: string | null
): TaskRecommendation | null {
  const now = Date.now()

  // Find all nodes where memory has decayed below threshold AND review is overdue
  const dueNodes: { nodeId: string; urgency: number }[] = []

  for (const uk of userKnowledge) {
    if (uk.memory >= MEMORY_DECAY_THRESHOLD) continue

    const lastRep = uk.last_rep_date ? new Date(uk.last_rep_date).getTime() : 0
    const intervalMs = uk.interval_days * 24 * 60 * 60 * 1000
    const dueAt = lastRep + intervalMs

    if (now >= dueAt) {
      const overdueDays = (now - dueAt) / (24 * 60 * 60 * 1000)
      dueNodes.push({ nodeId: uk.node_id, urgency: overdueDays })
    }
  }

  if (dueNodes.length === 0) return null

  // Sort by urgency (most overdue first)
  dueNodes.sort((a, b) => b.urgency - a.urgency)

  // Apply repetition compression: find the minimum set of higher-level nodes
  // whose encompassings cover all due reviews
  const dueSet = new Set(dueNodes.map((d) => d.nodeId))
  const compressed = compressReviews(dueSet, encompassings, knowledgeMap, sectionBias)

  if (compressed) return compressed

  // If no compression possible, just drill the most overdue node
  const mostUrgent = dueNodes[0]
  const node = nodes.find((n) => n.id === mostUrgent.nodeId)
  const uk = knowledgeMap.get(mostUrgent.nodeId)

  return {
    type: 'review_drill',
    nodeId: mostUrgent.nodeId,
    difficulty: Math.max(1, uk?.highest_difficulty_passed ?? 1),
    reason: `Review ${node?.display_name ?? mostUrgent.nodeId} — memory has decayed and review is overdue.`,
  }
}

function compressReviews(
  dueSet: Set<string>,
  encompassings: Encompassing[],
  knowledgeMap: Map<string, UserKnowledge>,
  sectionBias: string | null
): TaskRecommendation | null {
  // Build a map: parentNode → set of child nodes it encompasses
  const parentCovers = new Map<string, { children: Set<string>; totalWeight: number }>()

  for (const enc of encompassings) {
    if (!parentCovers.has(enc.parent_node)) {
      parentCovers.set(enc.parent_node, { children: new Set(), totalWeight: 0 })
    }
    const entry = parentCovers.get(enc.parent_node)!
    if (dueSet.has(enc.child_node)) {
      entry.children.add(enc.child_node)
      entry.totalWeight += enc.weight
    }
  }

  // Find the parent node that covers the most due reviews
  let bestParent: string | null = null
  let bestCoverage = 0
  let bestWeight = 0

  for (const [parentId, { children, totalWeight }] of parentCovers) {
    // Bias toward the section with the larger gap
    let biasMultiplier = 1.0
    if (sectionBias && parentId.startsWith(sectionBias)) {
      biasMultiplier = 1.3
    }

    const score = children.size * biasMultiplier
    if (score > bestCoverage || (score === bestCoverage && totalWeight > bestWeight)) {
      bestCoverage = score
      bestWeight = totalWeight
      bestParent = parentId
    }
  }

  if (bestParent && bestCoverage >= 2) {
    const covered = parentCovers.get(bestParent)!.children
    const uk = knowledgeMap.get(bestParent)

    return {
      type: 'review_drill',
      nodeId: bestParent,
      difficulty: Math.max(1, uk?.highest_difficulty_passed ?? 2),
      reason: `Drill this to implicitly review ${covered.size} due topics at once.`,
      reviewsCoveredImplicitly: Array.from(covered),
    }
  }

  return null
}

// --- NEW LEARNING LOGIC ---

function findNewLearning(
  _userKnowledge: UserKnowledge[],
  nodes: KnowledgeNode[],
  prerequisites: Prerequisite[],
  encompassings: Encompassing[],
  knowledgeMap: Map<string, UserKnowledge>,
  nodeMap: Map<string, KnowledgeNode>,
  recentDrills: DrillLog[],
  sectionBias: string | null
): TaskRecommendation | null {
  // Find all nodes where:
  // a) All prerequisites are at star_rating >= 3
  // b) The node itself is < 5 stars
  const candidates: { nodeId: string; score: number }[] = []

  for (const node of nodes) {
    const uk = knowledgeMap.get(node.id)
    const currentStars = uk?.star_rating ?? 0

    // Skip nodes already at expert level
    if (currentStars >= 5) continue

    // Check prerequisites
    const prereqs = prerequisites.filter((p) => p.to_node === node.id)
    const allPrereqsMet = prereqs.every((p) => {
      const prereqUk = knowledgeMap.get(p.from_node)
      return (prereqUk?.star_rating ?? 0) >= 3
    })

    if (!allPrereqsMet) continue

    // Check associative interference: avoid same topic as last drill
    const lastDrill = recentDrills[recentDrills.length - 1]
    if (lastDrill) {
      const lastNode = nodeMap.get(lastDrill.node_id)
      if (lastNode && lastNode.topic === node.topic && lastNode.section === node.section) {
        continue // Skip to avoid interference
      }
    }

    // Score: lower mastery = higher score (bigger room for improvement)
    let score = (5 - currentStars)

    // Bonus for nodes that encompass many due/soon-due topics
    const encompassed = encompassings.filter((e) => e.parent_node === node.id)
    for (const enc of encompassed) {
      const childUk = knowledgeMap.get(enc.child_node)
      if (childUk && childUk.memory < 0.7) {
        score += enc.weight * 0.5 // Bonus for implicit coverage
      }
    }

    // Section bias
    if (sectionBias && node.id.startsWith(sectionBias)) {
      score *= 1.3
    }

    candidates.push({ nodeId: node.id, score })
  }

  if (candidates.length === 0) return null

  // Sort by score descending
  candidates.sort((a, b) => b.score - a.score)

  const best = candidates[0]
  const node = nodeMap.get(best.nodeId)
  const uk = knowledgeMap.get(best.nodeId)
  const nextDifficulty = Math.max(1, (uk?.highest_difficulty_passed ?? 0) + 1)

  // Find implicitly covered reviews
  const implicitCovers = encompassings
    .filter((e) => e.parent_node === best.nodeId)
    .map((e) => e.child_node)
    .filter((childId) => {
      const childUk = knowledgeMap.get(childId)
      return childUk && childUk.memory < MEMORY_DECAY_THRESHOLD
    })

  return {
    type: 'new_learning',
    nodeId: best.nodeId,
    difficulty: Math.min(5, nextDifficulty),
    reason: `Learn ${node?.display_name ?? best.nodeId} — prerequisites are solid, and this advances your knowledge frontier.`,
    reviewsCoveredImplicitly: implicitCovers.length > 0 ? implicitCovers : undefined,
  }
}

// --- REMEDIATION LOGIC ---

function findRemediation(
  recentDrills: DrillLog[],
  knowledgeMap: Map<string, UserKnowledge>,
  prerequisites: Prerequisite[],
  nodeMap: Map<string, KnowledgeNode>
): TaskRecommendation | null {
  // Check for 2+ consecutive failures on the same node
  const failStreaks = new Map<string, number>()

  // Process drills in chronological order
  const sorted = [...recentDrills].sort(
    (a, b) => new Date(a.completed_at).getTime() - new Date(b.completed_at).getTime()
  )

  for (const drill of sorted) {
    if (drill.accuracy < 0.5) {
      failStreaks.set(drill.node_id, (failStreaks.get(drill.node_id) ?? 0) + 1)
    } else {
      failStreaks.set(drill.node_id, 0)
    }
  }

  // Find nodes with 2+ consecutive failures
  for (const [nodeId, streak] of failStreaks) {
    if (streak < 2) continue

    // Trace prerequisites to find the gap
    const prereqs = prerequisites.filter((p) => p.to_node === nodeId)
    let weakestPrereq: string | null = null
    let weakestRating = Infinity

    for (const prereq of prereqs) {
      const uk = knowledgeMap.get(prereq.from_node)
      const rating = uk?.star_rating ?? 0
      if (rating < weakestRating) {
        weakestRating = rating
        weakestPrereq = prereq.from_node
      }
    }

    if (weakestPrereq && weakestRating < 3) {
      const node = nodeMap.get(weakestPrereq)
      const failedNode = nodeMap.get(nodeId)
      const uk = knowledgeMap.get(weakestPrereq)

      return {
        type: 'remediation',
        nodeId: weakestPrereq,
        difficulty: Math.max(1, uk?.highest_difficulty_passed ?? 1),
        reason: `You've struggled with ${failedNode?.display_name ?? nodeId} twice. Let's strengthen ${node?.display_name ?? weakestPrereq} first — it's a prerequisite gap.`,
      }
    }
  }

  return null
}

// --- SECTION BIAS ---

function computeSectionBias(
  userKnowledge: UserKnowledge[],
  nodes: KnowledgeNode[]
): string | null {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]))

  let quantTotal = 0
  let quantCount = 0
  let verbalTotal = 0
  let verbalCount = 0

  for (const uk of userKnowledge) {
    const node = nodeMap.get(uk.node_id)
    if (!node) continue

    if (node.section === 'quant') {
      quantTotal += uk.star_rating
      quantCount++
    } else if (node.section === 'verbal') {
      verbalTotal += uk.star_rating
      verbalCount++
    }
  }

  const quantAvg = quantCount > 0 ? quantTotal / quantCount : 0
  const verbalAvg = verbalCount > 0 ? verbalTotal / verbalCount : 0

  // The section with lower average mastery has a larger gap to 170
  if (Math.abs(quantAvg - verbalAvg) < 0.3) return null // No significant bias
  return quantAvg < verbalAvg ? 'quant' : 'verbal'
}
