import { readFileSync, writeFileSync, mkdirSync } from 'fs'
import { resolve, basename } from 'path'

// ═══════════════════════════════════════════════════════════════
// Parse Questions from Text Files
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
  source: 'community'
  source_detail: string
}

const FILES_DIR = resolve(import.meta.dirname, '../../files')
const OUTPUT_DIR = resolve(import.meta.dirname, '../output')

// ── Helpers ──

/**
 * Infer the node_id from file context and question content/section headers.
 */
function inferQuantNodeId(questionText: string, sectionHint: string): string {
  const text = (questionText + ' ' + sectionHint).toLowerCase()

  if (text.includes('quantity a') || text.includes('column a') || text.includes('quantitative comparison')) {
    // Quantitative comparison — try to infer the math topic
    if (text.includes('prime') || text.includes('factor') || text.includes('divisib') || text.includes('multiple'))
      return 'quant/arithmetic/number_properties'
    if (text.includes('percent'))
      return 'quant/arithmetic/percents'
    if (text.includes('ratio'))
      return 'quant/arithmetic/ratios'
    if (text.includes('exponent') || text.includes('square') || text.includes('^2') || text.includes('^3'))
      return 'quant/arithmetic/exponents_roots'
    if (text.includes('inequalit'))
      return 'quant/algebra/inequalities'
    if (text.includes('probability'))
      return 'quant/data_analysis/probability'
    return 'quant/arithmetic/integers'
  }

  if (text.includes('numeric entry')) return 'quant/arithmetic/integers'

  // Topic inference from content
  if (text.includes('triangle') || text.includes('pythagorean') || text.includes('diagonal'))
    return 'quant/geometry/triangles'
  if (text.includes('circle') || text.includes('radius') || text.includes('circumference'))
    return 'quant/geometry/circles'
  if (text.includes('rectangle') || text.includes('parallelogram'))
    return 'quant/geometry/quadrilaterals'
  if (text.includes('probability') || text.includes('randomly'))
    return 'quant/data_analysis/probability'
  if (text.includes('permutation') || text.includes('combination') || text.includes('how many different ways'))
    return 'quant/data_analysis/counting'
  if (text.includes('average') || text.includes('mean') || text.includes('median') || text.includes('standard deviation'))
    return 'quant/data_analysis/descriptive_stats'
  if (text.includes('percent') || text.includes('%') || text.includes('commission'))
    return 'quant/arithmetic/percents'
  if (text.includes('ratio') || text.includes('proportion'))
    return 'quant/arithmetic/ratios'
  if (text.includes('fraction') || text.includes('decimal'))
    return 'quant/arithmetic/fractions_decimals'
  if (text.includes('exponent') || text.includes('root') || text.includes('^'))
    return 'quant/arithmetic/exponents_roots'
  if (text.includes('prime') || text.includes('factor') || text.includes('divisib'))
    return 'quant/arithmetic/number_properties'
  if (text.includes('equation') || text.includes('solve') || text.includes('value of'))
    return 'quant/algebra/equations'
  if (text.includes('graph') || text.includes('table') || text.includes('chart'))
    return 'quant/data_analysis/data_interpretation'
  if (text.includes('rate') || text.includes('speed') || text.includes('work') || text.includes('sold'))
    return 'quant/algebra/word_problems'

  return 'quant/arithmetic/integers'
}

function inferVerbalNodeId(questionText: string, sectionHint: string): string {
  const text = (questionText + ' ' + sectionHint).toLowerCase()

  if (text.includes('sentence equivalence') || text.includes('select exactly two') || text.includes('select two'))
    return 'verbal/vocabulary/sentence_equivalence'
  if (text.includes('two blanks') || text.includes('2-blank') || text.includes('blank (i)'))
    return 'verbal/vocabulary/text_completion_2blank'
  if (text.includes('three blanks') || text.includes('3-blank'))
    return 'verbal/vocabulary/text_completion_3blank'
  if (text.includes('text completion') || text.includes('_____'))
    return 'verbal/vocabulary/text_completion_1blank'

  return 'verbal/vocabulary/text_completion_1blank'
}

function inferRCNodeId(questionText: string): string {
  const text = questionText.toLowerCase()

  if (text.includes('main idea') || text.includes('primary purpose') || text.includes('primarily'))
    return 'verbal/reading_comprehension/main_idea'
  if (text.includes('strengthen') || text.includes('weaken'))
    return 'verbal/reading_comprehension/strengthen_weaken'
  if (text.includes('function') || text.includes('purpose of the') || text.includes('serves to') || text.includes('role'))
    return 'verbal/reading_comprehension/function'
  if (text.includes('attitude') || text.includes('tone') || text.includes('perspective'))
    return 'verbal/reading_comprehension/author_perspective'
  if (text.includes('infer') || text.includes('suggest') || text.includes('imply') || text.includes('logically'))
    return 'verbal/reading_comprehension/inference'
  if (text.includes('according to') || text.includes('based on') || text.includes('the passage states'))
    return 'verbal/reading_comprehension/detail'

  return 'verbal/reading_comprehension/detail'
}

function inferQuestionType(
  questionText: string,
  choices: Choice[],
  correctAnswer: string,
  sectionHint: string
): string {
  const text = (questionText + ' ' + sectionHint).toLowerCase()

  if (text.includes('quantity a') || text.includes('column a') || text.includes('quantitative comparison'))
    return 'quantitative_comparison'
  if (text.includes('numeric entry') || choices.length === 0)
    return 'numeric_entry'
  if (text.includes('select all') || correctAnswer.includes(','))
    return 'multiple_choice_multiple'
  if (text.includes('sentence equivalence') || text.includes('select exactly two') || text.includes('select two'))
    return 'sentence_equivalence'
  if (text.includes('text completion') || text.includes('_____'))
    return 'text_completion'

  return 'multiple_choice_single'
}

function buildExplanationWrong(choices: Choice[], explanation: string): Record<string, string> {
  const result: Record<string, string> = {}
  for (const c of choices) {
    if (!c.is_correct) {
      result[c.label] = explanation || 'See explanation'
    }
  }
  return result
}

// ═══════════════════════════════════════════════════════════════
// File-Specific Parsers
// ═══════════════════════════════════════════════════════════════

/**
 * Parse the common question block format used by testprepreview and magoosh files.
 * Questions start with "QUESTION N:" and have lettered answer choices.
 */
function parseStandardFormat(
  content: string,
  sourceFile: string,
  isQuant: boolean
): ParsedQuestion[] {
  const questions: ParsedQuestion[] = []

  // Track current section context
  let currentSection = ''

  // Split into question blocks using QUESTION N: pattern
  const questionPattern = /QUESTION\s+(\d+)[^:]*:\s*/g
  const matches: { index: number; num: string }[] = []
  let m: RegExpExecArray | null
  while ((m = questionPattern.exec(content)) !== null) {
    matches.push({ index: m.index, num: m[1] })
  }

  if (matches.length === 0) return questions

  // Also track section headers
  const sectionHeaders: { index: number; title: string }[] = []
  const sectionPattern = /(?:SECTION\s+\d+|SAMPLE\s+\w+\s+REASONING)[:\s]+([^\n=]+)/gi
  let sm: RegExpExecArray | null
  while ((sm = sectionPattern.exec(content)) !== null) {
    sectionHeaders.push({ index: sm.index, title: sm[1].trim() })
  }

  // Also check for sub-headers like "QUESTION N: Quantitative Comparison"
  const subHeaderPattern = /QUESTION\s+\d+:\s*(Quantitative Comparison|Multiple Choice|Numeric Entry|Text Completion|Sentence Equivalence|Reading Comprehension|Data Interpretation)[^\n]*/gi
  const subHeaders: { index: number; type: string }[] = []
  let sh: RegExpExecArray | null
  while ((sh = subHeaderPattern.exec(content)) !== null) {
    subHeaders.push({ index: sh.index, type: sh[1] })
  }

  for (let i = 0; i < matches.length; i++) {
    const startIdx = matches[i].index
    const endIdx = i + 1 < matches.length ? matches[i + 1].index : content.length

    // Find the current section
    for (const h of sectionHeaders) {
      if (h.index < startIdx) currentSection = h.title
    }

    // Find sub-header type for this question
    let subHeaderType = ''
    for (const sh2 of subHeaders) {
      if (sh2.index === startIdx) subHeaderType = sh2.type
    }

    const block = content.slice(startIdx, endIdx).trim()

    // Extract the question text (everything between the QUESTION header and the first answer choice or "Correct Answer")
    const headerEndMatch = block.match(/QUESTION\s+\d+[^:\n]*:\s*(?:Quantitative Comparison|Multiple Choice|Numeric Entry|Text Completion|Sentence Equivalence|Reading Comprehension|Data Interpretation)?\s*-*\s*\n/i)
    const headerEnd = headerEndMatch
      ? (headerEndMatch.index ?? 0) + headerEndMatch[0].length
      : block.indexOf('\n') + 1

    // Find first answer choice line or "Correct Answer" or "Answer choices:"
    const choiceStartMatch = block.match(/^(?:Answer choices:\s*\n)?([A-F]\)\s)/m)
    const correctAnswerMatch = block.match(/Correct Answers?:\s*(.+)/i)

    let questionText = ''
    let choicesText = ''
    let explanation = ''
    const choices: Choice[] = []
    let correctAnswer = ''

    if (choiceStartMatch && choiceStartMatch.index !== undefined) {
      // Remove "Answer choices:" line if present
      let qTextEnd = choiceStartMatch.index
      const answerChoicesLine = block.indexOf('Answer choices:')
      if (answerChoicesLine !== -1 && answerChoicesLine < qTextEnd) {
        qTextEnd = answerChoicesLine
      }
      questionText = block.slice(headerEnd, qTextEnd).trim()
    } else if (correctAnswerMatch && correctAnswerMatch.index !== undefined) {
      // Numeric entry — no choices
      questionText = block.slice(headerEnd, correctAnswerMatch.index).trim()
    } else {
      // Could not parse this question
      continue
    }

    // Parse the correct answer
    if (correctAnswerMatch) {
      correctAnswer = correctAnswerMatch[1].trim()
      // Clean up: "B (equivocation) AND E (prevarication)" -> "B, E"
      // Or: "C (13)" -> "C"
      // Or: "A, B, D, F" stays
      // Or: "3/10 (or 0.3)" for numeric entry
      // Or: "5,000" for numeric entry
    }

    // Parse choices
    // Match lines like "A) some text", "B) some text" etc.
    const choicePattern = /^([A-F])\)\s+(.+?)(?=\n[A-F]\)\s|\nCorrect|\nAnswer|\n\n|$)/gms
    let cm: RegExpExecArray | null
    while ((cm = choicePattern.exec(block)) !== null) {
      choices.push({
        label: cm[1],
        text: cm[2].trim(),
        is_correct: false, // Set below
      })
    }

    // Mark correct choices
    if (correctAnswer) {
      // Extract just the letter(s) from the correct answer
      const correctLetters: string[] = correctAnswer.match(/[A-F]/g) ?? []
      for (const c of choices) {
        if (correctLetters.includes(c.label)) {
          c.is_correct = true
        }
      }
    }

    // Parse explanation
    const explanationMatch = block.match(/Explanation:\s*([\s\S]*?)(?=\n---|\n===|$)/)
    if (explanationMatch) {
      explanation = explanationMatch[1].trim()
    }

    // Skip if we couldn't extract meaningful question text
    if (!questionText || questionText.length < 10) continue

    // Handle two-blank text completion (special format)
    const isTwoBlank = questionText.includes('Blank (i)') || questionText.includes('(i) _')
    if (isTwoBlank) {
      // The choices are formatted differently: "Blank (i): A) B) C)  Blank (ii): D) E) F)"
      // We already parsed them as standard choices, just note the type
    }

    // Determine section and node_id
    let nodeId: string
    const sectionContext = currentSection + ' ' + subHeaderType

    if (isQuant) {
      nodeId = inferQuantNodeId(questionText, sectionContext)
    } else if (sectionContext.toLowerCase().includes('reading comprehension') ||
               sectionContext.toLowerCase().includes('reading comp')) {
      nodeId = inferRCNodeId(questionText)
    } else {
      nodeId = inferVerbalNodeId(questionText, sectionContext)
    }

    const questionType = inferQuestionType(questionText, choices, correctAnswer, sectionContext)

    // Build the parsed question
    const parsed: ParsedQuestion = {
      question_text: questionText,
      passage_text: null,
      choices,
      correct_answer: correctAnswer.replace(/\s*\(.*?\)/g, '').trim(),
      explanation_correct: explanation,
      explanation_wrong: buildExplanationWrong(choices, explanation),
      node_id: nodeId,
      question_type: questionType,
      difficulty: 3,
      source: 'community',
      source_detail: sourceFile,
    }

    questions.push(parsed)
  }

  return questions
}

/**
 * Parse the reading comprehension file which has PASSAGE blocks followed by questions.
 */
function parseReadingComprehension(content: string, sourceFile: string): ParsedQuestion[] {
  const questions: ParsedQuestion[] = []

  // Split by PASSAGE headers
  const passagePattern = /={3,}\s*\nPASSAGE\s+\d+:\s*([^\n]+)\n={3,}\s*\n/g
  const passageStarts: { index: number; endOfHeader: number; title: string }[] = []
  let pm: RegExpExecArray | null
  while ((pm = passagePattern.exec(content)) !== null) {
    passageStarts.push({
      index: pm.index,
      endOfHeader: pm.index + pm[0].length,
      title: pm[1].trim(),
    })
  }

  for (let pi = 0; pi < passageStarts.length; pi++) {
    const passageStart = passageStarts[pi]
    const passageEnd = pi + 1 < passageStarts.length
      ? passageStarts[pi + 1].index
      : content.indexOf('READING COMPREHENSION STRATEGIES', passageStart.index)
    const block = content.slice(passageStart.endOfHeader, passageEnd === -1 ? content.length : passageEnd)

    // Find the first QUESTION marker in this block
    const firstQuestionMatch = block.match(/QUESTION\s+\d+/)
    if (!firstQuestionMatch || firstQuestionMatch.index === undefined) continue

    // The passage text is everything before the first question
    let passageText = block.slice(0, firstQuestionMatch.index).trim()

    // Check if passage is a summary bracket "[This passage argues...]"
    const bracketMatch = passageText.match(/^\[(.+)\]$/s)
    if (bracketMatch) {
      passageText = bracketMatch[1].trim()
    }

    // Now parse questions within this passage block
    const questionBlock = block.slice(firstQuestionMatch.index)
    const questionMatches: { index: number; num: string }[] = []
    const qPattern = /QUESTION\s+(\d+):\s*/g
    let qm: RegExpExecArray | null
    while ((qm = qPattern.exec(questionBlock)) !== null) {
      questionMatches.push({ index: qm.index, num: qm[1] })
    }

    for (let qi = 0; qi < questionMatches.length; qi++) {
      const qStart = questionMatches[qi].index
      const qEnd = qi + 1 < questionMatches.length
        ? questionMatches[qi + 1].index
        : questionBlock.length
      const qBlock = questionBlock.slice(qStart, qEnd).trim()

      // Extract question text (between header and first choice)
      const qHeaderMatch = qBlock.match(/QUESTION\s+\d+:\s*/)
      if (!qHeaderMatch) continue
      const qHeaderEnd = qHeaderMatch[0].length

      const choices: Choice[] = []
      let questionText = ''
      let correctAnswer = ''
      let explanation = ''

      // Look for choices
      const firstChoiceMatch = qBlock.match(/^([A-F])\)\s/m)
      const correctMatch = qBlock.match(/Correct Answers?:\s*(.+)/i)

      if (firstChoiceMatch && firstChoiceMatch.index !== undefined) {
        questionText = qBlock.slice(qHeaderEnd, firstChoiceMatch.index).trim()

        // Parse choices
        const choiceRegex = /^([A-F])\)\s+(.+?)(?=\n[A-F]\)\s|\nCorrect|\n\n|$)/gms
        let cm2: RegExpExecArray | null
        while ((cm2 = choiceRegex.exec(qBlock)) !== null) {
          choices.push({
            label: cm2[1],
            text: cm2[2].trim(),
            is_correct: false,
          })
        }
      } else if (correctMatch && correctMatch.index !== undefined) {
        // Select-in-passage question (no choices)
        questionText = qBlock.slice(qHeaderEnd, correctMatch.index).trim()
      } else {
        continue
      }

      // Parse correct answer
      if (correctMatch) {
        correctAnswer = correctMatch[1].trim()
        const correctLetters: string[] = correctAnswer.match(/[A-F]/g) ?? []
        for (const c of choices) {
          if (correctLetters.includes(c.label)) {
            c.is_correct = true
          }
        }
      }

      // Parse explanation
      const explMatch = qBlock.match(/Explanation:\s*([\s\S]*?)(?=\n---|\n===|\nQUESTION|$)/)
      if (explMatch) {
        explanation = explMatch[1].trim()
      }

      if (!questionText || questionText.length < 5) continue

      // Skip select-in-passage questions (no choices, answer is a sentence)
      if (choices.length === 0 && correctAnswer.length > 20) continue

      const nodeId = inferRCNodeId(questionText)
      const isMultiSelect = correctAnswer.includes(',') || correctAnswer.includes('and')

      const parsed: ParsedQuestion = {
        question_text: questionText,
        passage_text: passageText,
        choices,
        correct_answer: correctAnswer.replace(/\s*\(.*?\)/g, '').replace(/\s+AND\s+/gi, ', ').trim(),
        explanation_correct: explanation,
        explanation_wrong: buildExplanationWrong(choices, explanation),
        node_id: nodeId,
        question_type: isMultiSelect ? 'reading_comp_multiple' : 'reading_comp_single',
        difficulty: 3,
        source: 'community',
        source_detail: sourceFile,
      }

      questions.push(parsed)
    }
  }

  return questions
}

// ═══════════════════════════════════════════════════════════════
// Main
// ═══════════════════════════════════════════════════════════════

function main() {
  console.log('=== Parse Questions from Text Files ===\n')

  const allQuestions: ParsedQuestion[] = []
  const counts: Record<string, number> = {}

  // 1. testprepreview_quant_practice.txt
  const quantFile = 'testprepreview_quant_practice.txt'
  try {
    const quantContent = readFileSync(resolve(FILES_DIR, quantFile), 'utf-8')
    const quantQuestions = parseStandardFormat(quantContent, quantFile, true)
    console.log(`  ${quantFile}: ${quantQuestions.length} questions`)
    counts[quantFile] = quantQuestions.length
    allQuestions.push(...quantQuestions)
  } catch (err) {
    console.warn(`  WARNING: Could not parse ${quantFile}:`, (err as Error).message)
    counts[quantFile] = 0
  }

  // 2. testprepreview_verbal_practice.txt
  const verbalFile = 'testprepreview_verbal_practice.txt'
  try {
    const verbalContent = readFileSync(resolve(FILES_DIR, verbalFile), 'utf-8')
    const verbalQuestions = parseStandardFormat(verbalContent, verbalFile, false)
    console.log(`  ${verbalFile}: ${verbalQuestions.length} questions`)
    counts[verbalFile] = verbalQuestions.length
    allQuestions.push(...verbalQuestions)
  } catch (err) {
    console.warn(`  WARNING: Could not parse ${verbalFile}:`, (err as Error).message)
    counts[verbalFile] = 0
  }

  // 3. thoughtco_reading_comprehension.txt
  const rcFile = 'thoughtco_reading_comprehension.txt'
  try {
    const rcContent = readFileSync(resolve(FILES_DIR, rcFile), 'utf-8')
    const rcQuestions = parseReadingComprehension(rcContent, rcFile)
    console.log(`  ${rcFile}: ${rcQuestions.length} questions`)
    counts[rcFile] = rcQuestions.length
    allQuestions.push(...rcQuestions)
  } catch (err) {
    console.warn(`  WARNING: Could not parse ${rcFile}:`, (err as Error).message)
    counts[rcFile] = 0
  }

  // 4. magoosh_40q_practice_test.txt
  const magooshFile = 'magoosh_40q_practice_test.txt'
  try {
    const magooshContent = readFileSync(resolve(FILES_DIR, magooshFile), 'utf-8')
    // Magoosh has both quant and verbal sections in one file.
    // Parse as two passes: quant first (up to VERBAL header), then verbal.
    const verbalSplit = magooshContent.indexOf('SAMPLE VERBAL REASONING QUESTIONS')
    if (verbalSplit !== -1) {
      const quantPart = magooshContent.slice(0, verbalSplit)
      const verbalPart = magooshContent.slice(verbalSplit)
      const mQuantQ = parseStandardFormat(quantPart, magooshFile, true)
      const mVerbalQ = parseStandardFormat(verbalPart, magooshFile, false)
      const total = mQuantQ.length + mVerbalQ.length
      console.log(`  ${magooshFile}: ${total} questions (${mQuantQ.length} quant, ${mVerbalQ.length} verbal)`)
      counts[magooshFile] = total
      allQuestions.push(...mQuantQ, ...mVerbalQ)
    } else {
      // Parse entire file as quant (best guess)
      const magooshQuestions = parseStandardFormat(magooshContent, magooshFile, true)
      console.log(`  ${magooshFile}: ${magooshQuestions.length} questions`)
      counts[magooshFile] = magooshQuestions.length
      allQuestions.push(...magooshQuestions)
    }
  } catch (err) {
    console.warn(`  WARNING: Could not parse ${magooshFile}:`, (err as Error).message)
    counts[magooshFile] = 0
  }

  // Write output
  mkdirSync(OUTPUT_DIR, { recursive: true })
  const outputPath = resolve(OUTPUT_DIR, 'questions-parsed.json')
  writeFileSync(outputPath, JSON.stringify(allQuestions, null, 2))

  console.log(`\n=== Summary ===`)
  console.log(`  Total questions parsed: ${allQuestions.length}`)
  for (const [file, count] of Object.entries(counts)) {
    console.log(`    ${file}: ${count}`)
  }
  console.log(`\n  Output: ${outputPath}`)
}

main()
