// ═══════════════════════════════════════════════════════════════
// Implicit Exercise Derivation
// ═══════════════════════════════════════════════════════════════
// Walks the encompassing graph DOWNWARD from a given node_id,
// computing cumulative weight products along each path.
// Returns all reachable child nodes with weight >= 0.05.

interface EncompassingEdge {
  parent_node: string
  child_node: string
  weight: number
}

interface ImplicitExercise {
  node_id: string
  weight: number
}

/**
 * Derives implicit exercises by walking the encompassing graph downward
 * from the given nodeId using BFS. Each encompassing edge goes from
 * parent_node (the advanced topic) to child_node (the component skill).
 *
 * Starting from nodeId as a parent, we follow edges where parent_node === current node,
 * accumulating the product of weights along the path. We prune when the
 * cumulative weight drops below 0.05.
 */
export function deriveImplicitExercises(
  nodeId: string,
  encompassings: EncompassingEdge[]
): ImplicitExercise[] {
  // Build adjacency list: parent_node -> [{child_node, weight}]
  const adj = new Map<string, { child_node: string; weight: number }[]>()
  for (const edge of encompassings) {
    if (!adj.has(edge.parent_node)) adj.set(edge.parent_node, [])
    adj.get(edge.parent_node)!.push({
      child_node: edge.child_node,
      weight: edge.weight,
    })
  }

  // BFS from nodeId, tracking best weight to each reachable child
  const bestWeight = new Map<string, number>()
  const queue: { node: string; cumulativeWeight: number }[] = []

  // Seed the queue with direct children of nodeId
  for (const child of adj.get(nodeId) ?? []) {
    const w = child.weight
    if (w < 0.05) continue
    queue.push({ node: child.child_node, cumulativeWeight: w })
  }

  while (queue.length > 0) {
    const { node, cumulativeWeight } = queue.shift()!

    // Keep only the best (highest) weight path to each node
    if (bestWeight.has(node) && bestWeight.get(node)! >= cumulativeWeight) {
      continue
    }
    bestWeight.set(node, cumulativeWeight)

    // Continue walking downward from this node
    for (const child of adj.get(node) ?? []) {
      const nextWeight = cumulativeWeight * child.weight
      if (nextWeight < 0.05) continue
      if (bestWeight.has(child.child_node) && bestWeight.get(child.child_node)! >= nextWeight) {
        continue
      }
      queue.push({ node: child.child_node, cumulativeWeight: nextWeight })
    }
  }

  // Convert to sorted array
  const result: ImplicitExercise[] = []
  for (const [node_id, weight] of bestWeight) {
    result.push({ node_id, weight: Math.round(weight * 1000) / 1000 })
  }

  return result.sort((a, b) => b.weight - a.weight)
}
