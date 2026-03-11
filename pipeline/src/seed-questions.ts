import { readFileSync } from 'fs'
import { resolve } from 'path'
import { supabase } from './utils/supabase.js'
import { deriveImplicitExercises } from './utils/implicit-exercises.js'

// ═══════════════════════════════════════════════════════════════
// Seed Questions into Supabase
// ═══════════════════════════════════════════════════════════════

interface Choice {
  label: string
  text: string
  is_correct: boolean
}

interface ParsedQuestion {
  question_text: string
  passage_text: string | null
  choices: Choice[]
  correct_answer: string
  explanation_correct: string
  explanation_wrong: Record<string, string>
  node_id: string
  question_type: string
  difficulty: number
  source: string
  source_detail: string
}

interface EncompassingEdge {
  parent_node: string
  child_node: string
  weight: number
}

const BATCH_SIZE = 100
const INPUT_PATH = resolve(import.meta.dirname, '../output/questions-parsed.json')

async function main() {
  console.log('=== Seed Questions ===\n')

  // 1. Read parsed questions
  console.log('Reading parsed questions...')
  const raw = readFileSync(INPUT_PATH, 'utf-8')
  const questions: ParsedQuestion[] = JSON.parse(raw)
  console.log(`  Loaded ${questions.length} questions.\n`)

  if (questions.length === 0) {
    console.log('No questions to seed. Run parse-questions-txt first.')
    return
  }

  // 2. Fetch encompassing graph from Supabase
  console.log('Fetching encompassing graph...')
  const { data: encompassings, error: encError } = await supabase
    .from('encompassings')
    .select('parent_node, child_node, weight')

  if (encError) {
    console.error('Error fetching encompassings:', encError)
    process.exit(1)
  }
  console.log(`  Fetched ${encompassings?.length ?? 0} encompassing edges.\n`)

  // 3. Derive implicit exercises for each question
  console.log('Deriving implicit exercises...')
  const insertRows = questions.map((q) => {
    const implicitExercises = deriveImplicitExercises(
      q.node_id,
      encompassings as EncompassingEdge[]
    )

    return {
      question_text: q.question_text,
      passage_text: q.passage_text,
      choices: q.choices,
      correct_answer: q.correct_answer,
      explanation_correct: q.explanation_correct,
      explanation_wrong: q.explanation_wrong,
      node_id: q.node_id,
      question_type: q.question_type,
      difficulty: q.difficulty,
      source: q.source,
      source_detail: q.source_detail,
      implicit_exercises: implicitExercises,
      is_holdout: false,
    }
  })

  // 4. Batch insert into Supabase
  console.log(`Inserting ${insertRows.length} questions in batches of ${BATCH_SIZE}...`)
  let insertedCount = 0
  const errors: string[] = []

  for (let i = 0; i < insertRows.length; i += BATCH_SIZE) {
    const batch = insertRows.slice(i, i + BATCH_SIZE)
    const { error: insertError } = await supabase
      .from('questions')
      .insert(batch)

    if (insertError) {
      errors.push(`Batch ${Math.floor(i / BATCH_SIZE) + 1}: ${insertError.message}`)
      console.error(`  ERROR in batch ${Math.floor(i / BATCH_SIZE) + 1}:`, insertError.message)
    } else {
      insertedCount += batch.length
      console.log(`  Inserted batch ${Math.floor(i / BATCH_SIZE) + 1}: ${batch.length} questions (${insertedCount} total)`)
    }
  }

  // 5. Summary
  console.log('\n=== Seeding Complete ===')
  console.log(`  Total inserted: ${insertedCount}`)
  if (errors.length > 0) {
    console.log(`  Errors: ${errors.length}`)
  }

  // Count per source
  const sourceCounts = new Map<string, number>()
  for (const q of questions) {
    sourceCounts.set(q.source_detail, (sourceCounts.get(q.source_detail) ?? 0) + 1)
  }
  console.log('\n  Count per source:')
  for (const [source, count] of sourceCounts) {
    console.log(`    ${source}: ${count}`)
  }

  // Coverage summary: node_id x difficulty
  const coverage = new Map<string, number>()
  for (const q of questions) {
    const key = `${q.node_id} (diff=${q.difficulty})`
    coverage.set(key, (coverage.get(key) ?? 0) + 1)
  }
  console.log('\n  Coverage (node_id, difficulty -> count):')
  const sortedCoverage = [...coverage.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  for (const [key, count] of sortedCoverage) {
    console.log(`    ${key}: ${count}`)
  }
}

main().catch((err) => {
  console.error('Unexpected error:', err)
  process.exit(1)
})
