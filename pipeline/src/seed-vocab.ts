import { readFileSync } from 'fs'
import { resolve } from 'path'
import { supabase } from './utils/supabase.js'

// ── Types ──────────────────────────────────────────────────────────────────────

interface VocabEntry {
  word: string
  definition: string
  difficulty_tier: 'basic' | 'common' | 'advanced'
  sources: string[]
}

// ── Config ─────────────────────────────────────────────────────────────────────

const BATCH_SIZE = 500
const inputPath = resolve(import.meta.dirname, '../output/vocab-parsed.json')

// ── Main ───────────────────────────────────────────────────────────────────────

async function main() {
  const raw = readFileSync(inputPath, 'utf-8')
  const entries: VocabEntry[] = JSON.parse(raw)

  console.log(`=== Seeding Vocabulary to Supabase ===\n`)
  console.log(`  Total entries to upsert: ${entries.length}`)

  let inserted = 0
  const tierCounts = { basic: 0, common: 0, advanced: 0 }

  for (let i = 0; i < entries.length; i += BATCH_SIZE) {
    const batch = entries.slice(i, i + BATCH_SIZE)
    const rows = batch.map(e => ({
      word: e.word,
      definition: e.definition,
      difficulty_tier: e.difficulty_tier,
      source: e.sources.join(', '),
    }))

    const { error, data } = await supabase
      .from('vocabulary')
      .upsert(rows, { onConflict: 'word' })
      .select('word')

    if (error) {
      console.error(`  Error upserting batch ${Math.floor(i / BATCH_SIZE) + 1}:`, error.message)
      process.exit(1)
    }

    const count = data?.length ?? batch.length
    inserted += count

    for (const entry of batch) {
      tierCounts[entry.difficulty_tier]++
    }

    console.log(`  Batch ${Math.floor(i / BATCH_SIZE) + 1}: upserted ${count} rows`)
  }

  console.log(`\n  Total upserted: ${inserted}`)
  console.log(`\n  By tier:`)
  console.log(`    basic:    ${tierCounts.basic}`)
  console.log(`    common:   ${tierCounts.common}`)
  console.log(`    advanced: ${tierCounts.advanced}`)
  console.log(`\n  Done.`)
}

main()
