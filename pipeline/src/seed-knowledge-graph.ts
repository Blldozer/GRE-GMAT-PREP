import { supabase } from './utils/supabase.js'

// ═══════════════════════════════════════════════════════════════
// Knowledge Nodes (22 quant + 10 verbal = 32 total)
// ═══════════════════════════════════════════════════════════════

interface KnowledgeNode {
  id: string
  section: 'quant' | 'verbal'
  topic: string
  subtopic: string
  display_name: string
  description: string
}

const knowledgeNodes: KnowledgeNode[] = [
  // ── Quant / Arithmetic (6 nodes) ──
  {
    id: 'quant/arithmetic/integers',
    section: 'quant',
    topic: 'arithmetic',
    subtopic: 'integers',
    display_name: 'Integers',
    description: 'Properties of integers, operations, order of operations, absolute value, divisibility',
  },
  {
    id: 'quant/arithmetic/fractions_decimals',
    section: 'quant',
    topic: 'arithmetic',
    subtopic: 'fractions_decimals',
    display_name: 'Fractions & Decimals',
    description: 'Operations with fractions and decimals, conversions, ordering, mixed numbers',
  },
  {
    id: 'quant/arithmetic/percents',
    section: 'quant',
    topic: 'arithmetic',
    subtopic: 'percents',
    display_name: 'Percents',
    description: 'Percent calculations, percent change, percent of a quantity, compound percentages',
  },
  {
    id: 'quant/arithmetic/ratios',
    section: 'quant',
    topic: 'arithmetic',
    subtopic: 'ratios',
    display_name: 'Ratios',
    description: 'Ratios, proportions, rates, direct and inverse variation',
  },
  {
    id: 'quant/arithmetic/exponents_roots',
    section: 'quant',
    topic: 'arithmetic',
    subtopic: 'exponents_roots',
    display_name: 'Exponents & Roots',
    description: 'Laws of exponents, square roots, cube roots, fractional exponents, simplifying radicals',
  },
  {
    id: 'quant/arithmetic/number_properties',
    section: 'quant',
    topic: 'arithmetic',
    subtopic: 'number_properties',
    display_name: 'Number Properties',
    description: 'Primes, factors, multiples, GCD, LCM, odd/even, positive/negative, remainders',
  },

  // ── Quant / Algebra (5 nodes) ──
  {
    id: 'quant/algebra/equations',
    section: 'quant',
    topic: 'algebra',
    subtopic: 'equations',
    display_name: 'Equations',
    description: 'Linear equations, systems of equations, quadratic equations, solving for unknowns',
  },
  {
    id: 'quant/algebra/inequalities',
    section: 'quant',
    topic: 'algebra',
    subtopic: 'inequalities',
    display_name: 'Inequalities',
    description: 'Linear inequalities, compound inequalities, absolute value inequalities, graphing on number line',
  },
  {
    id: 'quant/algebra/functions',
    section: 'quant',
    topic: 'algebra',
    subtopic: 'functions',
    display_name: 'Functions',
    description: 'Function notation, domain/range, composition, transformations, common function types',
  },
  {
    id: 'quant/algebra/coordinate_geometry',
    section: 'quant',
    topic: 'algebra',
    subtopic: 'coordinate_geometry',
    display_name: 'Coordinate Geometry',
    description: 'Slope, intercepts, distance, midpoint, graphing lines and parabolas, circles in the plane',
  },
  {
    id: 'quant/algebra/word_problems',
    section: 'quant',
    topic: 'algebra',
    subtopic: 'word_problems',
    display_name: 'Word Problems',
    description: 'Rate/time/distance, work problems, mixture problems, age problems, translating words to equations',
  },

  // ── Quant / Geometry (6 nodes) ──
  {
    id: 'quant/geometry/lines_angles',
    section: 'quant',
    topic: 'geometry',
    subtopic: 'lines_angles',
    display_name: 'Lines & Angles',
    description: 'Parallel lines, transversals, angle relationships, supplementary/complementary angles',
  },
  {
    id: 'quant/geometry/triangles',
    section: 'quant',
    topic: 'geometry',
    subtopic: 'triangles',
    display_name: 'Triangles',
    description: 'Triangle types, Pythagorean theorem, special right triangles, area, similarity, congruence',
  },
  {
    id: 'quant/geometry/circles',
    section: 'quant',
    topic: 'geometry',
    subtopic: 'circles',
    display_name: 'Circles',
    description: 'Circumference, area, arcs, sectors, central angles, inscribed angles, tangent lines',
  },
  {
    id: 'quant/geometry/quadrilaterals',
    section: 'quant',
    topic: 'geometry',
    subtopic: 'quadrilaterals',
    display_name: 'Quadrilaterals',
    description: 'Rectangles, squares, parallelograms, trapezoids, rhombuses, area and perimeter formulas',
  },
  {
    id: 'quant/geometry/polygons',
    section: 'quant',
    topic: 'geometry',
    subtopic: 'polygons',
    display_name: 'Polygons',
    description: 'Regular polygons, interior/exterior angles, diagonals, area of regular polygons',
  },
  {
    id: 'quant/geometry/3d_geometry',
    section: 'quant',
    topic: 'geometry',
    subtopic: '3d_geometry',
    display_name: '3D Geometry',
    description: 'Volume and surface area of prisms, cylinders, cones, spheres, composite solids',
  },

  // ── Quant / Data Analysis (5 nodes) ──
  {
    id: 'quant/data_analysis/descriptive_stats',
    section: 'quant',
    topic: 'data_analysis',
    subtopic: 'descriptive_stats',
    display_name: 'Descriptive Statistics',
    description: 'Mean, median, mode, range, standard deviation, quartiles, percentiles, box plots',
  },
  {
    id: 'quant/data_analysis/probability',
    section: 'quant',
    topic: 'data_analysis',
    subtopic: 'probability',
    display_name: 'Probability',
    description: 'Basic probability, independent/dependent events, conditional probability, expected value',
  },
  {
    id: 'quant/data_analysis/counting',
    section: 'quant',
    topic: 'data_analysis',
    subtopic: 'counting',
    display_name: 'Counting',
    description: 'Permutations, combinations, fundamental counting principle, arrangements with restrictions',
  },
  {
    id: 'quant/data_analysis/distributions',
    section: 'quant',
    topic: 'data_analysis',
    subtopic: 'distributions',
    display_name: 'Distributions',
    description: 'Normal distribution, frequency distributions, relative frequency, histograms, bell curve properties',
  },
  {
    id: 'quant/data_analysis/data_interpretation',
    section: 'quant',
    topic: 'data_analysis',
    subtopic: 'data_interpretation',
    display_name: 'Data Interpretation',
    description: 'Reading tables, bar/line/pie charts, scatter plots, multi-source data sets, estimating from graphs',
  },

  // ── Verbal / Vocabulary (4 nodes) ──
  {
    id: 'verbal/vocabulary/text_completion_1blank',
    section: 'verbal',
    topic: 'vocabulary',
    subtopic: 'text_completion_1blank',
    display_name: 'Text Completion (1-blank)',
    description: 'Single-blank text completion questions testing vocabulary and contextual reasoning',
  },
  {
    id: 'verbal/vocabulary/text_completion_2blank',
    section: 'verbal',
    topic: 'vocabulary',
    subtopic: 'text_completion_2blank',
    display_name: 'Text Completion (2-blank)',
    description: 'Two-blank text completion requiring coordinated vocabulary choices and passage logic',
  },
  {
    id: 'verbal/vocabulary/text_completion_3blank',
    section: 'verbal',
    topic: 'vocabulary',
    subtopic: 'text_completion_3blank',
    display_name: 'Text Completion (3-blank)',
    description: 'Three-blank text completion requiring holistic understanding of passage meaning and vocabulary',
  },
  {
    id: 'verbal/vocabulary/sentence_equivalence',
    section: 'verbal',
    topic: 'vocabulary',
    subtopic: 'sentence_equivalence',
    display_name: 'Sentence Equivalence',
    description: 'Selecting two answer choices that produce sentences with equivalent meaning',
  },

  // ── Verbal / Reading Comprehension (6 nodes) ──
  {
    id: 'verbal/reading_comprehension/main_idea',
    section: 'verbal',
    topic: 'reading_comprehension',
    subtopic: 'main_idea',
    display_name: 'Main Idea',
    description: 'Identifying the primary purpose, central argument, or main point of a passage',
  },
  {
    id: 'verbal/reading_comprehension/detail',
    section: 'verbal',
    topic: 'reading_comprehension',
    subtopic: 'detail',
    display_name: 'Detail',
    description: 'Locating and understanding specific facts, evidence, or claims stated in a passage',
  },
  {
    id: 'verbal/reading_comprehension/inference',
    section: 'verbal',
    topic: 'reading_comprehension',
    subtopic: 'inference',
    display_name: 'Inference',
    description: 'Drawing logical conclusions or implications from passage content that are not explicitly stated',
  },
  {
    id: 'verbal/reading_comprehension/function',
    section: 'verbal',
    topic: 'reading_comprehension',
    subtopic: 'function',
    display_name: 'Function',
    description: 'Determining the rhetorical purpose of a specific sentence, paragraph, or structural element',
  },
  {
    id: 'verbal/reading_comprehension/strengthen_weaken',
    section: 'verbal',
    topic: 'reading_comprehension',
    subtopic: 'strengthen_weaken',
    display_name: 'Strengthen / Weaken',
    description: 'Identifying information that would support or undermine an argument in the passage',
  },
  {
    id: 'verbal/reading_comprehension/author_perspective',
    section: 'verbal',
    topic: 'reading_comprehension',
    subtopic: 'author_perspective',
    display_name: 'Author Perspective',
    description: "Determining the author's attitude, tone, or opinion toward the subject matter",
  },
]

// ═══════════════════════════════════════════════════════════════
// Prerequisite Edges
// ═══════════════════════════════════════════════════════════════

interface PrerequisiteEdge {
  from_node: string // prerequisite
  to_node: string   // depends on prerequisite
}

const arithmeticNodes = knowledgeNodes.filter(n => n.topic === 'arithmetic').map(n => n.id)
const algebraNodes = knowledgeNodes.filter(n => n.topic === 'algebra').map(n => n.id)
const geometryNodes = knowledgeNodes.filter(n => n.topic === 'geometry').map(n => n.id)
const dataAnalysisNodes = knowledgeNodes.filter(n => n.topic === 'data_analysis').map(n => n.id)

const prerequisites: PrerequisiteEdge[] = []

// All arithmetic nodes are prerequisites for all algebra nodes
for (const from of arithmeticNodes) {
  for (const to of algebraNodes) {
    prerequisites.push({ from_node: from, to_node: to })
  }
}

// All algebra nodes are prerequisites for all geometry nodes
for (const from of algebraNodes) {
  for (const to of geometryNodes) {
    prerequisites.push({ from_node: from, to_node: to })
  }
}

// All arithmetic + algebra nodes are prerequisites for all data_analysis nodes
for (const from of [...arithmeticNodes, ...algebraNodes]) {
  for (const to of dataAnalysisNodes) {
    prerequisites.push({ from_node: from, to_node: to })
  }
}

// Verbal prerequisites
// TC 1-blank -> TC 2-blank -> TC 3-blank
prerequisites.push({
  from_node: 'verbal/vocabulary/text_completion_1blank',
  to_node: 'verbal/vocabulary/text_completion_2blank',
})
prerequisites.push({
  from_node: 'verbal/vocabulary/text_completion_2blank',
  to_node: 'verbal/vocabulary/text_completion_3blank',
})

// Detail is prerequisite for inference
prerequisites.push({
  from_node: 'verbal/reading_comprehension/detail',
  to_node: 'verbal/reading_comprehension/inference',
})

// Main idea is prerequisite for function
prerequisites.push({
  from_node: 'verbal/reading_comprehension/main_idea',
  to_node: 'verbal/reading_comprehension/function',
})

// Inference is prerequisite for strengthen/weaken
prerequisites.push({
  from_node: 'verbal/reading_comprehension/inference',
  to_node: 'verbal/reading_comprehension/strengthen_weaken',
})

// Main idea and inference are prerequisites for author perspective
prerequisites.push({
  from_node: 'verbal/reading_comprehension/main_idea',
  to_node: 'verbal/reading_comprehension/author_perspective',
})
prerequisites.push({
  from_node: 'verbal/reading_comprehension/inference',
  to_node: 'verbal/reading_comprehension/author_perspective',
})

// ═══════════════════════════════════════════════════════════════
// Encompassing Edges with Weights
// ═══════════════════════════════════════════════════════════════

interface EncompassingEdge {
  parent_node: string // advanced topic (B)
  child_node: string  // component skill (A) — implicitly exercised
  weight: number      // fraction of A exercised by B
}

const encompassings: EncompassingEdge[] = [
  // ── Quant / Arithmetic ──
  { parent_node: 'quant/arithmetic/percents', child_node: 'quant/arithmetic/fractions_decimals', weight: 0.6 },
  { parent_node: 'quant/arithmetic/ratios', child_node: 'quant/arithmetic/fractions_decimals', weight: 0.7 },

  // ── Quant / Algebra ──
  { parent_node: 'quant/algebra/equations', child_node: 'quant/arithmetic/integers', weight: 0.8 },
  { parent_node: 'quant/algebra/equations', child_node: 'quant/arithmetic/fractions_decimals', weight: 0.5 },
  { parent_node: 'quant/algebra/inequalities', child_node: 'quant/algebra/equations', weight: 0.7 },
  { parent_node: 'quant/algebra/inequalities', child_node: 'quant/arithmetic/number_properties', weight: 0.4 },
  { parent_node: 'quant/algebra/functions', child_node: 'quant/algebra/equations', weight: 0.6 },
  { parent_node: 'quant/algebra/functions', child_node: 'quant/algebra/coordinate_geometry', weight: 0.3 },
  { parent_node: 'quant/algebra/coordinate_geometry', child_node: 'quant/algebra/equations', weight: 0.8 },
  { parent_node: 'quant/algebra/coordinate_geometry', child_node: 'quant/geometry/lines_angles', weight: 0.3 },
  { parent_node: 'quant/algebra/word_problems', child_node: 'quant/algebra/equations', weight: 0.9 },
  { parent_node: 'quant/algebra/word_problems', child_node: 'quant/arithmetic/percents', weight: 0.5 },
  { parent_node: 'quant/algebra/word_problems', child_node: 'quant/arithmetic/ratios', weight: 0.6 },

  // ── Quant / Geometry ──
  { parent_node: 'quant/geometry/triangles', child_node: 'quant/geometry/lines_angles', weight: 0.5 },
  { parent_node: 'quant/geometry/triangles', child_node: 'quant/algebra/equations', weight: 0.3 },
  { parent_node: 'quant/geometry/circles', child_node: 'quant/algebra/equations', weight: 0.3 },
  { parent_node: 'quant/geometry/quadrilaterals', child_node: 'quant/geometry/triangles', weight: 0.3 },
  { parent_node: 'quant/geometry/quadrilaterals', child_node: 'quant/geometry/lines_angles', weight: 0.4 },
  { parent_node: 'quant/geometry/polygons', child_node: 'quant/geometry/triangles', weight: 0.4 },
  { parent_node: 'quant/geometry/3d_geometry', child_node: 'quant/geometry/circles', weight: 0.3 },
  { parent_node: 'quant/geometry/3d_geometry', child_node: 'quant/geometry/quadrilaterals', weight: 0.3 },

  // ── Quant / Data Analysis ──
  { parent_node: 'quant/data_analysis/descriptive_stats', child_node: 'quant/arithmetic/fractions_decimals', weight: 0.4 },
  { parent_node: 'quant/data_analysis/descriptive_stats', child_node: 'quant/arithmetic/percents', weight: 0.5 },
  { parent_node: 'quant/data_analysis/probability', child_node: 'quant/arithmetic/fractions_decimals', weight: 0.7 },
  { parent_node: 'quant/data_analysis/probability', child_node: 'quant/data_analysis/counting', weight: 0.5 },
  { parent_node: 'quant/data_analysis/counting', child_node: 'quant/arithmetic/number_properties', weight: 0.3 },
  { parent_node: 'quant/data_analysis/distributions', child_node: 'quant/data_analysis/descriptive_stats', weight: 0.6 },
  { parent_node: 'quant/data_analysis/distributions', child_node: 'quant/arithmetic/percents', weight: 0.4 },
  { parent_node: 'quant/data_analysis/data_interpretation', child_node: 'quant/arithmetic/percents', weight: 0.7 },
  { parent_node: 'quant/data_analysis/data_interpretation', child_node: 'quant/arithmetic/ratios', weight: 0.5 },
  { parent_node: 'quant/data_analysis/data_interpretation', child_node: 'quant/data_analysis/descriptive_stats', weight: 0.4 },

  // ── Verbal / Vocabulary ──
  { parent_node: 'verbal/vocabulary/text_completion_2blank', child_node: 'verbal/vocabulary/text_completion_1blank', weight: 0.7 },
  { parent_node: 'verbal/vocabulary/text_completion_3blank', child_node: 'verbal/vocabulary/text_completion_2blank', weight: 0.6 },
  // sentence_equivalence encompasses core vocab knowledge — using TC 1-blank as proxy
  { parent_node: 'verbal/vocabulary/sentence_equivalence', child_node: 'verbal/vocabulary/text_completion_1blank', weight: 0.8 },

  // ── Verbal / Reading Comprehension ──
  { parent_node: 'verbal/reading_comprehension/main_idea', child_node: 'verbal/reading_comprehension/detail', weight: 0.3 },
  { parent_node: 'verbal/reading_comprehension/inference', child_node: 'verbal/reading_comprehension/detail', weight: 0.5 },
  { parent_node: 'verbal/reading_comprehension/function', child_node: 'verbal/reading_comprehension/main_idea', weight: 0.4 },
  { parent_node: 'verbal/reading_comprehension/strengthen_weaken', child_node: 'verbal/reading_comprehension/inference', weight: 0.6 },
  { parent_node: 'verbal/reading_comprehension/author_perspective', child_node: 'verbal/reading_comprehension/main_idea', weight: 0.3 },
  { parent_node: 'verbal/reading_comprehension/author_perspective', child_node: 'verbal/reading_comprehension/inference', weight: 0.4 },
]

// ═══════════════════════════════════════════════════════════════
// Cycle Detection (DFS on prerequisite graph)
// ═══════════════════════════════════════════════════════════════

function detectPrerequisiteCycles(edges: PrerequisiteEdge[]): string[] | null {
  // Build adjacency list: from_node -> [to_node, ...]
  const adj = new Map<string, string[]>()
  for (const edge of edges) {
    if (!adj.has(edge.from_node)) adj.set(edge.from_node, [])
    adj.get(edge.from_node)!.push(edge.to_node)
  }

  const allNodes = new Set<string>()
  for (const edge of edges) {
    allNodes.add(edge.from_node)
    allNodes.add(edge.to_node)
  }

  // DFS states: 0 = unvisited, 1 = in current path, 2 = fully explored
  const state = new Map<string, number>()
  const parent = new Map<string, string>()

  for (const node of allNodes) {
    state.set(node, 0)
  }

  function dfs(node: string): string[] | null {
    state.set(node, 1) // mark as in-progress

    for (const neighbor of adj.get(node) ?? []) {
      if (state.get(neighbor) === 1) {
        // Found a cycle — reconstruct it
        const cycle = [neighbor, node]
        let cur = node
        while (parent.has(cur) && parent.get(cur) !== neighbor) {
          cur = parent.get(cur)!
          cycle.push(cur)
        }
        return cycle.reverse()
      }
      if (state.get(neighbor) === 0) {
        parent.set(neighbor, node)
        const result = dfs(neighbor)
        if (result) return result
      }
    }

    state.set(node, 2) // fully explored
    return null
  }

  for (const node of allNodes) {
    if (state.get(node) === 0) {
      const cycle = dfs(node)
      if (cycle) return cycle
    }
  }

  return null
}

// ═══════════════════════════════════════════════════════════════
// Main Seeder
// ═══════════════════════════════════════════════════════════════

async function main() {
  console.log('=== Knowledge Graph Seeder ===\n')

  // 1. Cycle detection on prerequisites
  console.log('Checking for cycles in prerequisite graph...')
  const cycle = detectPrerequisiteCycles(prerequisites)
  if (cycle) {
    console.error('FATAL: Cycle detected in prerequisites:', cycle.join(' -> '))
    process.exit(1)
  }
  console.log('No cycles detected.\n')

  // 2. Upsert all knowledge nodes
  console.log(`Upserting ${knowledgeNodes.length} knowledge nodes...`)
  const { error: nodesError } = await supabase
    .from('knowledge_nodes')
    .upsert(knowledgeNodes, { onConflict: 'id' })

  if (nodesError) {
    console.error('Error upserting knowledge nodes:', nodesError)
    process.exit(1)
  }
  console.log(`  Upserted ${knowledgeNodes.length} nodes.`)

  // 3. Insert prerequisites (delete existing first to avoid duplicates)
  console.log(`\nInserting ${prerequisites.length} prerequisite edges...`)
  const { error: delPrereqError } = await supabase
    .from('prerequisites')
    .delete()
    .neq('id', '00000000-0000-0000-0000-000000000000') // delete all rows

  if (delPrereqError) {
    console.error('Error clearing prerequisites:', delPrereqError)
    process.exit(1)
  }

  const { error: prereqError } = await supabase
    .from('prerequisites')
    .insert(prerequisites)

  if (prereqError) {
    console.error('Error inserting prerequisites:', prereqError)
    process.exit(1)
  }
  console.log(`  Inserted ${prerequisites.length} prerequisite edges.`)

  // 4. Insert encompassings (delete existing first to avoid duplicates)
  console.log(`\nInserting ${encompassings.length} encompassing edges...`)
  const { error: delEncompError } = await supabase
    .from('encompassings')
    .delete()
    .neq('id', '00000000-0000-0000-0000-000000000000') // delete all rows

  if (delEncompError) {
    console.error('Error clearing encompassings:', delEncompError)
    process.exit(1)
  }

  const { error: encompError } = await supabase
    .from('encompassings')
    .insert(encompassings)

  if (encompError) {
    console.error('Error inserting encompassings:', encompError)
    process.exit(1)
  }
  console.log(`  Inserted ${encompassings.length} encompassing edges.`)

  // 5. Summary
  console.log('\n=== Seeding Complete ===')
  console.log(`  Knowledge nodes: ${knowledgeNodes.length}`)
  console.log(`    Quant:  ${knowledgeNodes.filter(n => n.section === 'quant').length}`)
  console.log(`    Verbal: ${knowledgeNodes.filter(n => n.section === 'verbal').length}`)
  console.log(`  Prerequisite edges: ${prerequisites.length}`)
  console.log(`  Encompassing edges: ${encompassings.length}`)
}

main().catch((err) => {
  console.error('Unexpected error:', err)
  process.exit(1)
})
