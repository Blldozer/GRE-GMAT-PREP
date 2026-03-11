import type { UserKnowledge } from '../types'

/**
 * GRE score ranges: 130-170 per section, 260-340 total.
 *
 * Estimation approach: weighted average of star ratings and accuracy per node,
 * mapped to the 130-170 scale. Higher-weighted topics (those with more questions
 * on the real GRE) count more.
 */

// Approximate weighting by how many questions each topic area contributes on the real GRE.
// These don't need to be exact — they just need to properly weight the estimate.
const QUANT_TOPIC_WEIGHTS: Record<string, number> = {
  arithmetic: 6,       // ~6 questions out of 27
  algebra: 9,          // ~9 questions out of 27
  geometry: 6,         // ~6 questions out of 27
  data_analysis: 6,    // ~6 questions out of 27
}

const VERBAL_TOPIC_WEIGHTS: Record<string, number> = {
  vocabulary: 10,      // ~10 questions out of 27 (TC + SE)
  reading_comprehension: 10,  // ~10 questions out of 27
}

/**
 * Estimate GRE score from user knowledge state.
 */
export function estimateScore(
  userKnowledge: UserKnowledge[]
): { total: number; quant: number; verbal: number } {
  const quantNodes = userKnowledge.filter((uk) => uk.node_id.startsWith('quant/'))
  const verbalNodes = userKnowledge.filter((uk) => uk.node_id.startsWith('verbal/'))

  const quant = estimateSectionScore(quantNodes, QUANT_TOPIC_WEIGHTS)
  const verbal = estimateSectionScore(verbalNodes, VERBAL_TOPIC_WEIGHTS)

  return {
    quant,
    verbal,
    total: quant + verbal,
  }
}

function estimateSectionScore(
  nodes: UserKnowledge[],
  topicWeights: Record<string, number>
): number {
  if (nodes.length === 0) return 130

  let weightedMastery = 0
  let totalWeight = 0

  for (const uk of nodes) {
    // Extract topic from node_id (e.g., "quant/algebra/equations" → "algebra")
    const parts = uk.node_id.split('/')
    const topic = parts[1] ?? ''

    const weight = topicWeights[topic] ?? 1

    // Mastery score: combine star_rating (0-5) and accuracy (0-1)
    // star_rating is the primary measure, accuracy is a secondary signal
    const masteryScore = (uk.star_rating / 5) * 0.7 + uk.accuracy * 0.3

    weightedMastery += masteryScore * weight
    totalWeight += weight
  }

  const averageMastery = totalWeight > 0 ? weightedMastery / totalWeight : 0

  // Map average mastery (0-1) to GRE scale (130-170)
  // This mapping is roughly:
  //   0.0 mastery → 130 (floor)
  //   0.2 mastery → 138
  //   0.4 mastery → 146
  //   0.6 mastery → 154
  //   0.8 mastery → 162
  //   1.0 mastery → 170 (ceiling)
  const score = 130 + Math.round(averageMastery * 40)

  return Math.max(130, Math.min(170, score))
}
