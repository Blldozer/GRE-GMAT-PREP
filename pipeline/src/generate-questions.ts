import Anthropic from '@anthropic-ai/sdk'
import { supabase } from './utils/supabase.js'
import { deriveImplicitExercises } from './utils/implicit-exercises.js'

// ═══════════════════════════════════════════════════════════════
// AI Question Generation with Claude
// ═══════════════════════════════════════════════════════════════

const anthropic = new Anthropic()
const MODEL = 'claude-sonnet-4-20250514'
const TARGET_PER_CELL = 15 // minimum questions per (node_id, difficulty)
const BATCH_CONCURRENCY = 3
const BATCH_DELAY_MS = 1000
const QUESTIONS_PER_REQUEST = 5

interface KnowledgeNode {
  id: string
  section: 'quant' | 'verbal'
  topic: string
  subtopic: string
  display_name: string
  description: string
}

interface Choice {
  label: string
  text: string
  is_correct: boolean
}

interface GeneratedQuestion {
  question_text: string
  passage_text?: string | null
  choices: Choice[]
  correct_answer: string
  explanation_correct: string
  explanation_wrong: Record<string, string>
  strategy_note?: string
}

interface Gap {
  nodeId: string
  difficulty: number
  currentCount: number
  node: KnowledgeNode
}

interface EncompassingEdge {
  parent_node: string
  child_node: string
  weight: number
}

// ── Question Type Selection ──

function getQuestionTypes(node: KnowledgeNode): string[] {
  if (node.section === 'quant') {
    const types = ['multiple_choice_single', 'quantitative_comparison', 'numeric_entry']
    if (node.topic === 'data_analysis') {
      types.push('data_interpretation')
    }
    return types
  }

  if (node.topic === 'vocabulary') {
    if (node.subtopic.includes('sentence_equivalence')) return ['sentence_equivalence']
    return ['text_completion']
  }

  if (node.topic === 'reading_comprehension') {
    return ['reading_comp_single']
  }

  return ['multiple_choice_single']
}

function pickQuestionType(node: KnowledgeNode): string {
  const types = getQuestionTypes(node)
  return types[Math.floor(Math.random() * types.length)]
}

// ── System Prompt ──

const SYSTEM_PROMPT = `You are an expert GRE test question writer. You create high-quality practice questions that closely match the style, difficulty, and format of real GRE questions.

DIFFICULTY LEVELS:
- 1 (Easy): Basic concept application, straightforward calculation or vocabulary
- 2 (Medium-Easy): Slightly more complex, may require 2 steps
- 3 (Medium): Standard GRE difficulty, requires solid understanding
- 4 (Medium-Hard): Challenging, requires combining concepts or careful reasoning
- 5 (Very Hard): Hardest GRE-level, requires deep understanding, multi-step reasoning, or tricky edge cases

QUESTION TYPES:
- multiple_choice_single: 5 choices (A-E), exactly one correct
- quantitative_comparison: Compare Quantity A vs Quantity B, 4 choices (A-D)
- numeric_entry: Free-response numerical answer (no choices)
- data_interpretation: Based on data/tables/graphs, 5 choices
- text_completion: Fill in blank(s) in a sentence, 5 choices for 1-blank
- sentence_equivalence: Select exactly 2 of 6 choices that produce equivalent sentences
- reading_comp_single: Based on a passage, 5 choices, one correct

OUTPUT FORMAT: Return a JSON array (no markdown fencing) of objects with these fields:
- question_text: The question stem
- passage_text: (only for reading_comp) The reading passage (100-300 words)
- choices: [{label: "A", text: "...", is_correct: true/false}, ...]
  - For quantitative_comparison, use: A="Quantity A is greater", B="Quantity B is greater", C="The two quantities are equal", D="The relationship cannot be determined"
  - For numeric_entry, use an empty array []
  - For sentence_equivalence, use 6 choices (A-F) with exactly 2 marked is_correct
- correct_answer: The letter(s) of the correct choice(s), e.g. "C" or "B, D"
- explanation_correct: Why the correct answer is right
- explanation_wrong: {A: "Why A is wrong", B: "Why B is wrong", ...} (skip the correct answer's letter)
- strategy_note: A brief tip for solving this type of question`

// ── Build Prompt for a Gap ──

function buildUserPrompt(
  gap: Gap,
  questionType: string,
  fewShotExamples: string
): string {
  let prompt = `Generate ${QUESTIONS_PER_REQUEST} GRE practice questions for the following topic:

TOPIC: ${gap.node.display_name}
DESCRIPTION: ${gap.node.description}
SECTION: ${gap.node.section === 'quant' ? 'Quantitative Reasoning' : 'Verbal Reasoning'}
QUESTION TYPE: ${questionType}
TARGET DIFFICULTY: ${gap.difficulty} (on a 1-5 scale)

`

  if (fewShotExamples) {
    prompt += `Here are existing example questions for this topic (use as style reference, but create NEW questions):
${fewShotExamples}

`
  }

  prompt += `Generate exactly ${QUESTIONS_PER_REQUEST} questions at difficulty level ${gap.difficulty}. Return ONLY a JSON array, no other text.`

  return prompt
}

// ── Fetch Few-Shot Examples ──

async function fetchFewShotExamples(nodeId: string): Promise<string> {
  const { data, error } = await supabase
    .from('questions')
    .select('question_text, choices, correct_answer, explanation_correct')
    .eq('node_id', nodeId)
    .limit(3)

  if (error || !data || data.length === 0) return ''

  return data.map((q, i) => {
    const choicesStr = Array.isArray(q.choices)
      ? (q.choices as Choice[]).map(c => `${c.label}) ${c.text}`).join('\n')
      : ''
    return `Example ${i + 1}:
Q: ${q.question_text}
${choicesStr}
Answer: ${q.correct_answer}
Explanation: ${q.explanation_correct}`
  }).join('\n\n')
}

// ── Validate Generated Questions ──

function validateQuestion(q: GeneratedQuestion, questionType: string): string | null {
  if (!q.question_text || q.question_text.length < 10) {
    return 'Question text too short'
  }

  if (!q.correct_answer) {
    return 'Missing correct_answer'
  }

  if (questionType === 'numeric_entry') {
    // Numeric entry has no choices
    return null
  }

  if (!Array.isArray(q.choices) || q.choices.length < 4) {
    return `Too few choices: ${q.choices?.length ?? 0}`
  }

  // Check that correct_answer matches a choice
  const correctLetters = q.correct_answer.split(/[,\s]+/).filter(Boolean).map(s => s.trim())
  for (const letter of correctLetters) {
    if (!q.choices.some(c => c.label === letter)) {
      return `correct_answer "${letter}" does not match any choice label`
    }
  }

  // For single-answer types, ensure exactly one is_correct
  if (questionType !== 'sentence_equivalence' && questionType !== 'reading_comp_multiple') {
    const correctCount = q.choices.filter(c => c.is_correct).length
    if (correctCount !== 1) {
      // Try to fix: use correct_answer to set is_correct
      for (const c of q.choices) {
        c.is_correct = correctLetters.includes(c.label)
      }
      const fixedCount = q.choices.filter(c => c.is_correct).length
      if (fixedCount !== 1) {
        return `Expected exactly 1 correct choice, got ${fixedCount}`
      }
    }
  }

  // For sentence_equivalence, ensure exactly 2 correct
  if (questionType === 'sentence_equivalence') {
    const correctCount = q.choices.filter(c => c.is_correct).length
    if (correctCount !== 2) {
      for (const c of q.choices) {
        c.is_correct = correctLetters.includes(c.label)
      }
      const fixedCount = q.choices.filter(c => c.is_correct).length
      if (fixedCount !== 2) {
        return `Sentence equivalence requires exactly 2 correct, got ${fixedCount}`
      }
    }
  }

  return null
}

// ── Generate Questions for a Single Gap ──

async function generateForGap(
  gap: Gap,
  encompassings: EncompassingEdge[]
): Promise<number> {
  const questionType = pickQuestionType(gap.node)
  const fewShot = await fetchFewShotExamples(gap.nodeId)
  const userPrompt = buildUserPrompt(gap, questionType, fewShot)

  let response: Anthropic.Message
  try {
    response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userPrompt }],
    })
  } catch (err) {
    console.error(`    API error for ${gap.nodeId} diff=${gap.difficulty}:`, (err as Error).message)
    return 0
  }

  // Extract text content
  const textBlock = response.content.find(b => b.type === 'text')
  if (!textBlock || textBlock.type !== 'text') {
    console.error(`    No text response for ${gap.nodeId} diff=${gap.difficulty}`)
    return 0
  }

  let rawText = textBlock.text.trim()

  // Strip markdown code fencing if present
  if (rawText.startsWith('```')) {
    rawText = rawText.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '')
  }

  let generated: GeneratedQuestion[]
  try {
    generated = JSON.parse(rawText)
    if (!Array.isArray(generated)) {
      console.error(`    Response is not an array for ${gap.nodeId} diff=${gap.difficulty}`)
      return 0
    }
  } catch {
    console.error(`    JSON parse error for ${gap.nodeId} diff=${gap.difficulty}`)
    return 0
  }

  // Validate and prepare insert rows
  const validRows: Record<string, unknown>[] = []
  for (const q of generated) {
    const validationError = validateQuestion(q, questionType)
    if (validationError) {
      console.warn(`    Skipping invalid question: ${validationError}`)
      continue
    }

    const implicitExercises = deriveImplicitExercises(gap.nodeId, encompassings)

    validRows.push({
      question_text: q.question_text,
      passage_text: q.passage_text ?? null,
      choices: q.choices,
      correct_answer: q.correct_answer,
      explanation_correct: q.explanation_correct,
      explanation_wrong: q.explanation_wrong ?? {},
      node_id: gap.nodeId,
      question_type: questionType,
      difficulty: gap.difficulty,
      source: 'ai_generated',
      source_detail: `claude/${MODEL}`,
      implicit_exercises: implicitExercises,
      strategy_note: q.strategy_note ?? null,
      is_holdout: false,
    })
  }

  if (validRows.length === 0) return 0

  // Insert into Supabase
  const { error: insertError } = await supabase
    .from('questions')
    .insert(validRows)

  if (insertError) {
    console.error(`    Insert error for ${gap.nodeId} diff=${gap.difficulty}:`, insertError.message)
    return 0
  }

  return validRows.length
}

// ── Rate-Limited Batch Processing ──

async function processBatch(
  gaps: Gap[],
  encompassings: EncompassingEdge[]
): Promise<number> {
  let totalGenerated = 0

  for (let i = 0; i < gaps.length; i += BATCH_CONCURRENCY) {
    const batch = gaps.slice(i, i + BATCH_CONCURRENCY)
    const results = await Promise.all(
      batch.map(gap => generateForGap(gap, encompassings))
    )

    const batchTotal = results.reduce((sum, n) => sum + n, 0)
    totalGenerated += batchTotal

    console.log(`  Generated ${totalGenerated} questions (batch ${Math.floor(i / BATCH_CONCURRENCY) + 1}/${Math.ceil(gaps.length / BATCH_CONCURRENCY)})`)

    // Delay between batches
    if (i + BATCH_CONCURRENCY < gaps.length) {
      await new Promise(resolve => setTimeout(resolve, BATCH_DELAY_MS))
    }
  }

  return totalGenerated
}

// ═══════════════════════════════════════════════════════════════
// Main
// ═══════════════════════════════════════════════════════════════

async function main() {
  console.log('=== AI Question Generation ===\n')

  // 1. Fetch all knowledge nodes
  console.log('Fetching knowledge nodes...')
  const { data: nodes, error: nodesError } = await supabase
    .from('knowledge_nodes')
    .select('*')

  if (nodesError || !nodes) {
    console.error('Error fetching knowledge nodes:', nodesError)
    process.exit(1)
  }
  console.log(`  Found ${nodes.length} knowledge nodes.\n`)

  // 2. Fetch current question counts
  console.log('Fetching current question counts...')
  const { data: countData, error: countError } = await supabase
    .rpc('get_question_counts')
    .select('*')

  // Fallback: query manually if RPC doesn't exist
  let countMap = new Map<string, number>()
  if (countError) {
    console.log('  RPC not available, fetching counts directly...')
    const { data: allQuestions, error: qError } = await supabase
      .from('questions')
      .select('node_id, difficulty')
      .eq('is_holdout', false)

    if (qError) {
      console.error('Error fetching question counts:', qError)
      process.exit(1)
    }

    for (const q of allQuestions ?? []) {
      const key = `${q.node_id}::${q.difficulty}`
      countMap.set(key, (countMap.get(key) ?? 0) + 1)
    }
  } else if (countData) {
    for (const row of countData as { node_id: string; difficulty: number; count: number }[]) {
      const key = `${row.node_id}::${row.difficulty}`
      countMap.set(key, row.count)
    }
  }

  // 3. Identify gaps
  console.log('Identifying gaps...')
  const gaps: Gap[] = []

  for (const node of nodes as KnowledgeNode[]) {
    for (let difficulty = 1; difficulty <= 5; difficulty++) {
      const key = `${node.id}::${difficulty}`
      const currentCount = countMap.get(key) ?? 0
      if (currentCount < TARGET_PER_CELL) {
        gaps.push({
          nodeId: node.id,
          difficulty,
          currentCount,
          node,
        })
      }
    }
  }

  console.log(`  Found ${gaps.length} gaps (node_id x difficulty cells needing more questions).\n`)

  if (gaps.length === 0) {
    console.log('All cells have sufficient questions. Nothing to generate.')
    return
  }

  // Sort gaps: prioritize cells with fewest questions, then by difficulty
  gaps.sort((a, b) => a.currentCount - b.currentCount || a.difficulty - b.difficulty)

  // 4. Fetch encompassing graph for implicit exercises
  console.log('Fetching encompassing graph...')
  const { data: encompassings, error: encError } = await supabase
    .from('encompassings')
    .select('parent_node, child_node, weight')

  if (encError) {
    console.error('Error fetching encompassings:', encError)
    process.exit(1)
  }
  console.log(`  Fetched ${encompassings?.length ?? 0} encompassing edges.\n`)

  // 5. Generate questions
  console.log(`Generating questions for ${gaps.length} gaps (${BATCH_CONCURRENCY} concurrent, ${BATCH_DELAY_MS}ms delay)...\n`)
  const totalGenerated = await processBatch(gaps, encompassings as EncompassingEdge[])

  // 6. Summary
  console.log('\n=== Generation Complete ===')
  console.log(`  Total gaps processed: ${gaps.length}`)
  console.log(`  Total questions generated: ${totalGenerated}`)

  // Coverage breakdown
  const gapsBySection = {
    quant: gaps.filter(g => g.node.section === 'quant').length,
    verbal: gaps.filter(g => g.node.section === 'verbal').length,
  }
  console.log(`\n  Gaps by section:`)
  console.log(`    Quant:  ${gapsBySection.quant}`)
  console.log(`    Verbal: ${gapsBySection.verbal}`)
}

main().catch((err) => {
  console.error('Unexpected error:', err)
  process.exit(1)
})
