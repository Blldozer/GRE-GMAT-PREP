import type { UserKnowledge } from '../types'

const ALPHA = 0.3 // Exponential moving average smoothing factor

/**
 * Update learning speed for a single UserKnowledge entry using exponential moving average.
 *
 * learning_speed = student_ability_factor / topic_difficulty_factor
 * student_ability_factor ≈ rolling accuracy (EMA)
 *
 * Effects:
 * - speed > 1.0: topic is easy, spaced repetition advances faster, longer intervals
 * - speed = 1.0: normal pace
 * - speed < 1.0: topic is hard, more frequent reviews, implicit credit is discarded
 */
export function updateLearningSpeed(uk: UserKnowledge, newAccuracy: number): number {
  const currentSpeed = uk.learning_speed

  // EMA: new_speed = alpha * newAccuracy + (1 - alpha) * currentSpeed
  const rawSpeed = ALPHA * newAccuracy + (1 - ALPHA) * currentSpeed

  // Clamp to reasonable range [0.2, 3.0]
  return Math.max(0.2, Math.min(3.0, rawSpeed))
}

/**
 * Recalibrate all learning speeds across all UserKnowledge entries.
 *
 * This normalizes speeds relative to the user's overall performance,
 * ensuring that "fast" and "slow" topics are relative to the user's
 * baseline ability, not absolute values.
 */
export function calibrateSpeeds(allUserKnowledge: UserKnowledge[]): UserKnowledge[] {
  if (allUserKnowledge.length === 0) return allUserKnowledge

  // Compute the user's overall average accuracy (as a baseline)
  let totalWeightedAccuracy = 0
  let totalWeight = 0

  for (const uk of allUserKnowledge) {
    if (uk.total_attempted > 0) {
      totalWeightedAccuracy += uk.accuracy * uk.total_attempted
      totalWeight += uk.total_attempted
    }
  }

  const baselineAccuracy = totalWeight > 0 ? totalWeightedAccuracy / totalWeight : 0.5

  // Recalculate each speed relative to the baseline
  return allUserKnowledge.map((uk) => {
    if (uk.total_attempted === 0) {
      return { ...uk, learning_speed: 1.0 }
    }

    // student_ability_factor = rolling accuracy on this subtopic
    const studentAbility = uk.accuracy

    // topic_difficulty_factor = baseline accuracy (proxy for intrinsic difficulty)
    // If the user does better on this topic than average, speed > 1
    // If the user does worse on this topic than average, speed < 1
    const topicDifficulty = Math.max(0.1, baselineAccuracy)
    const rawSpeed = studentAbility / topicDifficulty

    // Blend with existing speed using EMA to avoid wild swings
    const calibratedSpeed = ALPHA * rawSpeed + (1 - ALPHA) * uk.learning_speed

    return {
      ...uk,
      learning_speed: Math.max(0.2, Math.min(3.0, calibratedSpeed)),
    }
  })
}
