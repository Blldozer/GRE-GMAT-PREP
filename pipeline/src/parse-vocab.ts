import { readFileSync, writeFileSync, mkdirSync } from 'fs'
import { resolve, join } from 'path'

// ── Types ──────────────────────────────────────────────────────────────────────

interface VocabEntry {
  word: string
  definition: string
  difficulty_tier: 'basic' | 'common' | 'advanced'
  sources: string[]
}

// ── Paths ──────────────────────────────────────────────────────────────────────

const filesDir = resolve(import.meta.dirname, '../../files')
const outputDir = resolve(import.meta.dirname, '../output')
const outputPath = join(outputDir, 'vocab-parsed.json')

// ── Helpers ────────────────────────────────────────────────────────────────────

function isSkipLine(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed) return true
  if (trimmed.startsWith('#')) return true
  if (trimmed.startsWith('=')) return true
  if (trimmed.startsWith('---')) return true
  // All-caps header lines (at least 3 chars, all uppercase letters/spaces/punctuation)
  if (trimmed.length >= 3 && trimmed === trimmed.toUpperCase() && /^[A-Z\s\-:;,.()\[\]~0-9/'"!?]+$/.test(trimmed)) return true
  return false
}

function parsePipeDelimited(
  filePath: string,
  source: string,
  tierFn: (line: string, currentTier: string) => string
): VocabEntry[] {
  const content = readFileSync(filePath, 'utf-8')
  const lines = content.split(/\r?\n/)
  const entries: VocabEntry[] = []
  let currentTier = 'common'

  for (const line of lines) {
    const trimmed = line.trim()

    // Check for tier header updates before skipping
    const newTier = tierFn(trimmed, currentTier)
    if (newTier !== currentTier) {
      currentTier = newTier
    }

    if (isSkipLine(trimmed)) continue
    if (!trimmed.includes(' | ')) continue

    const pipeIdx = trimmed.indexOf(' | ')
    const word = trimmed.substring(0, pipeIdx).trim().toLowerCase()
    const definition = trimmed.substring(pipeIdx + 3).trim()

    if (!word || !definition) continue

    entries.push({
      word,
      definition,
      difficulty_tier: currentTier as VocabEntry['difficulty_tier'],
      sources: [source],
    })
  }

  return entries
}

// ── Parse each source ──────────────────────────────────────────────────────────

function parseBarrons333(): VocabEntry[] {
  return parsePipeDelimited(
    join(filesDir, 'barrons_333_words.txt'),
    'barrons_333',
    (_line, current) => current  // always 'common'
  )
}

function parseManhattan500Essential(): VocabEntry[] {
  return parsePipeDelimited(
    join(filesDir, 'manhattan_500_essential_words.txt'),
    'manhattan_500_essential',
    (_line, current) => current  // always 'common'
  )
}

function parseManhattan500Advanced(): VocabEntry[] {
  return parsePipeDelimited(
    join(filesDir, 'manhattan_500_advanced_words.txt'),
    'manhattan_500_advanced',
    (_line, current) => current  // always 'advanced'
  ).map(e => ({ ...e, difficulty_tier: 'advanced' }))
}

function parseMagoosh(): VocabEntry[] {
  return parsePipeDelimited(
    join(filesDir, 'magoosh_gre_vocabulary.txt'),
    'magoosh',
    (line, current) => {
      // Section headers like "BASIC WORDS (~340 words)" or "COMMON (HIGH-FREQUENCY) WORDS"
      if (/^BASIC\b/i.test(line)) return 'basic'
      if (/^COMMON\b/i.test(line)) return 'common'
      if (/^ADVANCED\b/i.test(line)) return 'advanced'
      return current
    }
  )
}

function parseGregmat(): VocabEntry[] {
  const filePath = join(filesDir, 'gregmat_vocabulary.txt')
  const content = readFileSync(filePath, 'utf-8')
  const lines = content.split(/\r?\n/)
  const entries: VocabEntry[] = []
  let currentGroup = 0

  for (const line of lines) {
    const trimmed = line.trim()

    // Detect group headers like "## GROUP 1"
    const groupMatch = trimmed.match(/^## GROUP (\d+)/)
    if (groupMatch) {
      currentGroup = parseInt(groupMatch[1], 10)
      continue
    }

    if (isSkipLine(trimmed)) continue
    if (!trimmed.includes(' | ')) continue

    const pipeIdx = trimmed.indexOf(' | ')
    const word = trimmed.substring(0, pipeIdx).trim().toLowerCase()
    const definition = trimmed.substring(pipeIdx + 3).trim()

    if (!word || !definition) continue

    entries.push({
      word,
      definition,
      difficulty_tier: currentGroup <= 15 ? 'common' : 'advanced',
      sources: ['gregmat'],
    })
  }

  return entries
}

function parseManhattanReview(): VocabEntry[] {
  const filePath = join(filesDir, 'manhattan_review_flashcards.txt')
  const content = readFileSync(filePath, 'utf-8')
  const lines = content.split(/\r?\n/)
  const entries: VocabEntry[] = []

  for (const line of lines) {
    const trimmed = line.trim()
    if (isSkipLine(trimmed)) continue

    let word: string | null = null
    let definition: string | null = null

    // Format 1: numbered list  "1. Word - definition"
    const numberedMatch = trimmed.match(/^\d+\.\s+(.+?)\s+-\s+(.+)$/)
    if (numberedMatch) {
      word = numberedMatch[1].trim().toLowerCase()
      definition = numberedMatch[2].trim()
    }

    // Format 2: "Word - definition" (no number, uses dash separator)
    if (!word) {
      const dashMatch = trimmed.match(/^([A-Za-z][A-Za-z'-]*(?:\s+[A-Za-z'-]+)*)\s+-\s+(.+)$/)
      if (dashMatch) {
        word = dashMatch[1].trim().toLowerCase()
        definition = dashMatch[2].trim()
      }
    }

    if (!word || !definition) continue

    entries.push({
      word,
      definition,
      difficulty_tier: 'common',
      sources: ['manhattan_review'],
    })
  }

  return entries
}

// ── Deduplicate ────────────────────────────────────────────────────────────────

function deduplicate(allEntries: VocabEntry[]): VocabEntry[] {
  const wordMap = new Map<string, VocabEntry>()

  for (const entry of allEntries) {
    const existing = wordMap.get(entry.word)
    if (!existing) {
      wordMap.set(entry.word, { ...entry, sources: [...entry.sources] })
    } else {
      // Merge sources
      for (const src of entry.sources) {
        if (!existing.sources.includes(src)) {
          existing.sources.push(src)
        }
      }
      // Keep the longer definition
      if (entry.definition.length > existing.definition.length) {
        existing.definition = entry.definition
        existing.difficulty_tier = entry.difficulty_tier
      }
    }
  }

  return Array.from(wordMap.values()).sort((a, b) => a.word.localeCompare(b.word))
}

// ── Main ───────────────────────────────────────────────────────────────────────

function main() {
  const sources: { name: string; entries: VocabEntry[] }[] = [
    { name: 'barrons_333', entries: parseBarrons333() },
    { name: 'manhattan_500_essential', entries: parseManhattan500Essential() },
    { name: 'manhattan_500_advanced', entries: parseManhattan500Advanced() },
    { name: 'magoosh', entries: parseMagoosh() },
    { name: 'gregmat', entries: parseGregmat() },
    { name: 'manhattan_review', entries: parseManhattanReview() },
  ]

  console.log('=== Vocabulary Parsing Results ===\n')

  let allEntries: VocabEntry[] = []
  for (const { name, entries } of sources) {
    console.log(`  ${name}: ${entries.length} words`)
    allEntries = allEntries.concat(entries)
  }

  const deduped = deduplicate(allEntries)

  const tierCounts = { basic: 0, common: 0, advanced: 0 }
  for (const entry of deduped) {
    tierCounts[entry.difficulty_tier]++
  }

  console.log(`\n  Total before dedup: ${allEntries.length}`)
  console.log(`  Total after dedup:  ${deduped.length}`)
  console.log(`\n  By tier:`)
  console.log(`    basic:    ${tierCounts.basic}`)
  console.log(`    common:   ${tierCounts.common}`)
  console.log(`    advanced: ${tierCounts.advanced}`)

  // Write output
  mkdirSync(outputDir, { recursive: true })
  writeFileSync(outputPath, JSON.stringify(deduped, null, 2), 'utf-8')
  console.log(`\n  Output written to: ${outputPath}`)
}

main()
