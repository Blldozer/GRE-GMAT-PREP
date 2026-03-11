import type { UserKnowledge, Encompassing } from '../types'

/**
 * Process a repetition (drill or checkpoint result) and return updated UserKnowledge array.
 *
 * Implements Fractional Implicit Repetition (FIRe):
 * - Direct node: update rep_count, memory, interval
 * - Trickle-down: walk encompassing graph downward, apply implicit credit
 * - On failure: walk upward, apply penalties
 */
export function processRepetition(params: {
  userKnowledge: UserKnowledge[]
  nodeId: string
  accuracy: number
  encompassings: Encompassing[]
}): UserKnowledge[] {
  const { userKnowledge, nodeId, accuracy, encompassings } = params

  // Build a mutable map for updates
  const ukMap = new Map(userKnowledge.map((uk) => [uk.node_id, { ...uk }]))

  const passed = accuracy >= 0.5
  const qualityFactor = accuracy >= 1.0 ? 1.0 : 0.5
  const rawDelta = passed ? 1.0 * qualityFactor : -1.0

  // --- Direct node update ---
  const directUk = ukMap.get(nodeId)
  if (directUk) {
    const learningSpeed = directUk.learning_speed

    // Update rep_count
    directUk.rep_count = Math.max(0, directUk.rep_count + learningSpeed * rawDelta)

    // Update memory
    directUk.memory = Math.max(0, Math.min(1, directUk.memory + rawDelta * 0.3))

    // Compute next interval: base_interval * growth_rate^rep_count
    directUk.interval_days = 1 * Math.pow(2, directUk.rep_count)

    // Update last_rep_date
    directUk.last_rep_date = new Date().toISOString()

    // Update accuracy stats
    directUk.total_attempted += 1
    if (passed) directUk.total_correct += 1
    directUk.accuracy = directUk.total_attempted > 0
      ? directUk.total_correct / directUk.total_attempted
      : 0

    // Update highest_difficulty_passed if applicable
    // (Caller should set the difficulty context; we use existing value as proxy)

    // Recalculate star rating
    directUk.star_rating = computeStarRating(directUk)

    ukMap.set(nodeId, directUk)
  }

  // --- Trickle-down: implicit credit to encompassed (child) nodes ---
  if (passed) {
    walkEncompassingsDown(nodeId, rawDelta, encompassings, ukMap, new Set())
  }

  // --- On failure: penalties flow upward ---
  if (!passed) {
    walkEncompassingsUp(nodeId, Math.abs(rawDelta), encompassings, ukMap, new Set())
  }

  // Recalculate star ratings for all affected nodes
  const result: UserKnowledge[] = []
  for (const uk of userKnowledge) {
    const updated = ukMap.get(uk.node_id)
    if (updated) {
      updated.star_rating = computeStarRating(updated)
      result.push(updated)
    } else {
      result.push(uk)
    }
  }

  return result
}

/**
 * Compute star rating (0-5) from UserKnowledge fields.
 *
 * Rules from PROJECT_OVERVIEW.md:
 * 1 star: rep_count < 1 OR accuracy < 40%
 * 2 stars: rep_count 1-2 AND accuracy 40-60%
 * 3 stars: rep_count 2-3 AND accuracy 60-75% AND highest_difficulty_passed >= 3
 * 4 stars: rep_count 3-5 AND accuracy 75-90% AND highest_difficulty_passed >= 4
 * 5 stars: rep_count 5+ AND accuracy > 90% AND highest_difficulty_passed = 5
 */
export function computeStarRating(uk: UserKnowledge): number {
  const { rep_count, accuracy, highest_difficulty_passed } = uk

  if (rep_count >= 5 && accuracy > 0.9 && highest_difficulty_passed >= 5) return 5
  if (rep_count >= 3 && accuracy >= 0.75 && highest_difficulty_passed >= 4) return 4
  if (rep_count >= 2 && accuracy >= 0.6 && highest_difficulty_passed >= 3) return 3
  if (rep_count >= 1 && accuracy >= 0.4) return 2
  if (rep_count < 1 || accuracy < 0.4) return 1
  return 0
}

// --- Internal helpers ---

/**
 * Walk encompassing graph downward from nodeId, applying implicit credit to child nodes.
 */
function walkEncompassingsDown(
  nodeId: string,
  rawDelta: number,
  encompassings: Encompassing[],
  ukMap: Map<string, UserKnowledge>,
  visited: Set<string>
) {
  if (visited.has(nodeId)) return
  visited.add(nodeId)

  // Find children of this node
  const children = encompassings.filter((e) => e.parent_node === nodeId)

  for (const enc of children) {
    const implicitCredit = rawDelta * enc.weight
    if (Math.abs(implicitCredit) < 0.05) continue

    const childUk = ukMap.get(enc.child_node)
    if (!childUk) continue

    // Only apply implicit credit if learning_speed >= 1.0
    if (childUk.learning_speed >= 1.0) {
      childUk.rep_count = Math.max(0, childUk.rep_count + implicitCredit * 0.5) // early_discount_factor
      childUk.memory = Math.max(0, Math.min(1, childUk.memory + implicitCredit * 0.1))
      childUk.last_rep_date = new Date().toISOString()
      childUk.interval_days = 1 * Math.pow(2, childUk.rep_count)
      ukMap.set(enc.child_node, childUk)
    }
    // If learning_speed < 1.0: DISCARD implicit credit (force explicit review)

    // Continue walking down
    walkEncompassingsDown(enc.child_node, implicitCredit, encompassings, ukMap, visited)
  }
}

/**
 * Walk encompassing graph upward from nodeId, applying penalties on failure.
 */
function walkEncompassingsUp(
  nodeId: string,
  penaltyMagnitude: number,
  encompassings: Encompassing[],
  ukMap: Map<string, UserKnowledge>,
  visited: Set<string>
) {
  if (visited.has(nodeId)) return
  visited.add(nodeId)

  // Find parents of this node (nodes that encompass this one)
  const parents = encompassings.filter((e) => e.child_node === nodeId)

  for (const enc of parents) {
    const penalty = penaltyMagnitude * enc.weight
    if (penalty < 0.05) continue

    const parentUk = ukMap.get(enc.parent_node)
    if (!parentUk) continue

    parentUk.rep_count = Math.max(0, parentUk.rep_count - penalty)
    parentUk.memory = Math.max(0, parentUk.memory - penalty * 0.1)
    parentUk.interval_days = 1 * Math.pow(2, parentUk.rep_count)
    ukMap.set(enc.parent_node, parentUk)

    // Continue walking up
    walkEncompassingsUp(enc.parent_node, penalty, encompassings, ukMap, visited)
  }
}
