import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import type { KnowledgeNode } from '../types'

interface ChoiceRow {
  label: string
  text: string
  is_correct: boolean
}

interface WrongExplanation {
  label: string
  text: string
}

const QUANT_TYPES = [
  'multiple_choice_single',
  'multiple_choice_multi',
  'quantitative_comparison',
  'numeric_entry',
  'data_interpretation',
]

const VERBAL_TYPES = [
  'text_completion_1',
  'text_completion_2',
  'text_completion_3',
  'sentence_equivalence',
  'reading_comp_single',
  'reading_comp_multi',
  'reading_comp_select_in_passage',
]

const SOURCES = ['ets_official', 'prep_book', 'community', 'ai_generated']

const DEFAULT_CHOICES: ChoiceRow[] = [
  { label: 'A', text: '', is_correct: false },
  { label: 'B', text: '', is_correct: false },
  { label: 'C', text: '', is_correct: false },
  { label: 'D', text: '', is_correct: false },
  { label: 'E', text: '', is_correct: false },
]

export default function QuestionEntry() {
  const [nodes, setNodes] = useState<KnowledgeNode[]>([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Form state
  const [section, setSection] = useState<'quant' | 'verbal'>('quant')
  const [nodeId, setNodeId] = useState('')
  const [questionType, setQuestionType] = useState('')
  const [difficulty, setDifficulty] = useState(3)
  const [questionText, setQuestionText] = useState('')
  const [passageText, setPassageText] = useState('')
  const [choices, setChoices] = useState<ChoiceRow[]>(DEFAULT_CHOICES.map((c) => ({ ...c })))
  const [explanationCorrect, setExplanationCorrect] = useState('')
  const [wrongExplanations, setWrongExplanations] = useState<WrongExplanation[]>([])
  const [strategyNote, setStrategyNote] = useState('')
  const [source, setSource] = useState('ets_official')
  const [sourceDetail, setSourceDetail] = useState('')

  // Load nodes
  useEffect(() => {
    async function loadNodes() {
      try {
        const { data, error: fetchError } = await supabase
          .from('knowledge_nodes')
          .select('*')
          .order('section')
          .order('topic')
          .order('subtopic')

        if (fetchError) throw fetchError
        setNodes((data as KnowledgeNode[]) ?? [])
      } catch (err) {
        console.error('Failed to load nodes:', err)
      } finally {
        setLoading(false)
      }
    }

    loadNodes()
  }, [])

  // Filtered nodes by section
  const filteredNodes = nodes.filter((n) => n.section === section)

  // Available question types
  const availableTypes = section === 'quant' ? QUANT_TYPES : VERBAL_TYPES

  // Show passage field for RC types
  const showPassage =
    questionType.startsWith('reading_comp') || questionType === 'data_interpretation'

  // Update wrong explanations when choices change
  useEffect(() => {
    const wrongLabels = choices.filter((c) => !c.is_correct && c.text.trim()).map((c) => c.label)
    setWrongExplanations((prev) => {
      const existing = new Map(prev.map((e) => [e.label, e]))
      return wrongLabels.map((label) => ({
        label,
        text: existing.get(label)?.text ?? '',
      }))
    })
  }, [choices])

  // Reset node and type when section changes
  useEffect(() => {
    setNodeId('')
    setQuestionType('')
  }, [section])

  function handleChoiceChange(index: number, field: keyof ChoiceRow, value: string | boolean) {
    setChoices((prev) =>
      prev.map((c, i) => (i === index ? { ...c, [field]: value } : c))
    )
  }

  function addChoice() {
    const nextLabel = String.fromCharCode(65 + choices.length) // A=65, B=66, etc.
    if (choices.length >= 8) return
    setChoices((prev) => [...prev, { label: nextLabel, text: '', is_correct: false }])
  }

  function removeChoice(index: number) {
    if (choices.length <= 2) return
    setChoices((prev) => {
      const next = prev.filter((_, i) => i !== index)
      // Re-label
      return next.map((c, i) => ({ ...c, label: String.fromCharCode(65 + i) }))
    })
  }

  function handleWrongExplanationChange(label: string, text: string) {
    setWrongExplanations((prev) =>
      prev.map((e) => (e.label === label ? { ...e, text } : e))
    )
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)

    try {
      // Validation
      if (!nodeId) throw new Error('Please select a node.')
      if (!questionType) throw new Error('Please select a question type.')
      if (!questionText.trim()) throw new Error('Please enter question text.')
      if (!explanationCorrect.trim()) throw new Error('Please enter an explanation for the correct answer.')

      const correctChoices = choices.filter((c) => c.is_correct)
      if (correctChoices.length === 0) throw new Error('Please mark at least one correct answer.')

      const correctAnswer = correctChoices.map((c) => c.label).join(',')

      const explanationWrong: Record<string, string> = {}
      for (const we of wrongExplanations) {
        if (we.text.trim()) {
          explanationWrong[we.label] = we.text.trim()
        }
      }

      const questionData = {
        node_id: nodeId,
        question_type: questionType,
        difficulty,
        question_text: questionText.trim(),
        passage_text: showPassage && passageText.trim() ? passageText.trim() : null,
        choices: choices
          .filter((c) => c.text.trim())
          .map((c) => ({
            label: c.label,
            text: c.text.trim(),
            is_correct: c.is_correct,
          })),
        correct_answer: correctAnswer,
        explanation_correct: explanationCorrect.trim(),
        explanation_wrong: explanationWrong,
        strategy_note: strategyNote.trim() || null,
        source,
        source_detail: sourceDetail.trim() || null,
        is_holdout: false,
        flagged: false,
      }

      const { error: insertError } = await supabase.from('questions').insert(questionData)

      if (insertError) throw insertError

      setSuccess(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit question')
    } finally {
      setSubmitting(false)
    }
  }

  function handleAddAnother() {
    setSuccess(false)
    setQuestionText('')
    setPassageText('')
    setChoices(DEFAULT_CHOICES.map((c) => ({ ...c })))
    setExplanationCorrect('')
    setWrongExplanations([])
    setStrategyNote('')
    setSourceDetail('')
    setError(null)
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center">
        <p className="text-text-muted text-[15px]">Loading...</p>
      </div>
    )
  }

  if (success) {
    return (
      <div className="min-h-screen bg-bg-primary">
        <div className="max-w-3xl mx-auto px-4 py-8">
          <div className="bg-correct-bg rounded p-6 text-center mb-6">
            <p className="text-[18px] font-semibold text-correct mb-2">Question Added</p>
            <p className="text-[15px] text-text-primary">
              The question has been saved successfully.
            </p>
          </div>
          <div className="flex gap-3 justify-center">
            <button
              onClick={handleAddAnother}
              className="px-6 py-3 bg-accent text-white rounded hover:bg-accent-hover transition-colors text-[15px]"
            >
              Add Another
            </button>
            <button
              onClick={() => window.history.back()}
              className="px-5 py-2.5 bg-bg-secondary text-text-primary rounded hover:bg-bg-tertiary transition-colors text-[15px]"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-bg-primary">
      <div className="max-w-3xl mx-auto px-4 py-8">
        <h1 className="text-[22px] font-semibold text-text-primary mb-6">Add Question</h1>

        {error && (
          <div className="bg-incorrect-bg rounded p-4 mb-6">
            <p className="text-[14px] text-incorrect">{error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Section */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[13px] text-text-secondary mb-1">Section</label>
              <select
                value={section}
                onChange={(e) => setSection(e.target.value as 'quant' | 'verbal')}
                className="w-full bg-bg-secondary border border-bg-tertiary rounded px-3 py-2.5 text-[15px] text-text-primary focus:border-accent focus:outline-none"
              >
                <option value="quant">Quantitative</option>
                <option value="verbal">Verbal</option>
              </select>
            </div>

            <div>
              <label className="block text-[13px] text-text-secondary mb-1">Node</label>
              <select
                value={nodeId}
                onChange={(e) => setNodeId(e.target.value)}
                className="w-full bg-bg-secondary border border-bg-tertiary rounded px-3 py-2.5 text-[15px] text-text-primary focus:border-accent focus:outline-none"
              >
                <option value="">Select node...</option>
                {filteredNodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.display_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Question Type and Difficulty */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[13px] text-text-secondary mb-1">Question Type</label>
              <select
                value={questionType}
                onChange={(e) => setQuestionType(e.target.value)}
                className="w-full bg-bg-secondary border border-bg-tertiary rounded px-3 py-2.5 text-[15px] text-text-primary focus:border-accent focus:outline-none"
              >
                <option value="">Select type...</option>
                {availableTypes.map((t) => (
                  <option key={t} value={t}>
                    {formatTypeName(t)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[13px] text-text-secondary mb-1">
                Difficulty (1-5)
              </label>
              <input
                type="range"
                min={1}
                max={5}
                value={difficulty}
                onChange={(e) => setDifficulty(parseInt(e.target.value, 10))}
                className="w-full mt-2"
              />
              <div className="flex justify-between text-[12px] text-text-muted mt-1">
                <span>1</span>
                <span className="text-text-primary font-semibold">{difficulty}</span>
                <span>5</span>
              </div>
            </div>
          </div>

          {/* Question Text */}
          <div>
            <label className="block text-[13px] text-text-secondary mb-1">Question Text</label>
            <textarea
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              rows={4}
              className="w-full bg-bg-secondary border border-bg-tertiary rounded px-3 py-2.5 text-[15px] text-text-primary focus:border-accent focus:outline-none resize-y"
              placeholder="Enter the question text..."
            />
          </div>

          {/* Passage Text (conditional) */}
          {showPassage && (
            <div>
              <label className="block text-[13px] text-text-secondary mb-1">
                Passage Text (optional)
              </label>
              <textarea
                value={passageText}
                onChange={(e) => setPassageText(e.target.value)}
                rows={6}
                className="w-full bg-bg-secondary border border-bg-tertiary rounded px-3 py-2.5 text-[15px] text-text-primary focus:border-accent focus:outline-none resize-y"
                placeholder="Enter the passage text..."
              />
            </div>
          )}

          {/* Choices */}
          <div>
            <label className="block text-[13px] text-text-secondary mb-2">Answer Choices</label>
            <div className="space-y-2">
              {choices.map((choice, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-[14px] text-text-secondary w-6">{choice.label})</span>
                  <input
                    type="text"
                    value={choice.text}
                    onChange={(e) => handleChoiceChange(i, 'text', e.target.value)}
                    className="flex-1 bg-bg-secondary border border-bg-tertiary rounded px-3 py-2 text-[15px] text-text-primary focus:border-accent focus:outline-none"
                    placeholder={`Choice ${choice.label}`}
                  />
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={choice.is_correct}
                      onChange={(e) => handleChoiceChange(i, 'is_correct', e.target.checked)}
                      className="accent-correct"
                    />
                    <span className="text-[12px] text-text-muted">Correct</span>
                  </label>
                  {choices.length > 2 && (
                    <button
                      type="button"
                      onClick={() => removeChoice(i)}
                      className="text-text-muted hover:text-incorrect text-[14px] transition-colors"
                    >
                      x
                    </button>
                  )}
                </div>
              ))}
            </div>
            {choices.length < 8 && (
              <button
                type="button"
                onClick={addChoice}
                className="mt-2 text-[13px] text-accent hover:text-accent-hover transition-colors"
              >
                + Add Choice
              </button>
            )}
          </div>

          {/* Explanation (Correct) */}
          <div>
            <label className="block text-[13px] text-text-secondary mb-1">
              Explanation (Correct Answer)
            </label>
            <textarea
              value={explanationCorrect}
              onChange={(e) => setExplanationCorrect(e.target.value)}
              rows={3}
              className="w-full bg-bg-secondary border border-bg-tertiary rounded px-3 py-2.5 text-[15px] text-text-primary focus:border-accent focus:outline-none resize-y"
              placeholder="Why is this the correct answer?"
            />
          </div>

          {/* Wrong Explanations */}
          {wrongExplanations.length > 0 && (
            <div>
              <label className="block text-[13px] text-text-secondary mb-2">
                Explanations (Wrong Choices)
              </label>
              <div className="space-y-2">
                {wrongExplanations.map((we) => (
                  <div key={we.label}>
                    <label className="block text-[12px] text-text-muted mb-1">
                      Why {we.label} is wrong:
                    </label>
                    <textarea
                      value={we.text}
                      onChange={(e) => handleWrongExplanationChange(we.label, e.target.value)}
                      rows={2}
                      className="w-full bg-bg-secondary border border-bg-tertiary rounded px-3 py-2 text-[14px] text-text-primary focus:border-accent focus:outline-none resize-y"
                      placeholder={`Why choice ${we.label} is incorrect...`}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Strategy Note */}
          <div>
            <label className="block text-[13px] text-text-secondary mb-1">
              Strategy Note (optional)
            </label>
            <textarea
              value={strategyNote}
              onChange={(e) => setStrategyNote(e.target.value)}
              rows={2}
              className="w-full bg-bg-secondary border border-bg-tertiary rounded px-3 py-2.5 text-[15px] text-text-primary focus:border-accent focus:outline-none resize-y"
              placeholder="General strategy for this type of question..."
            />
          </div>

          {/* Source */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[13px] text-text-secondary mb-1">Source</label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="w-full bg-bg-secondary border border-bg-tertiary rounded px-3 py-2.5 text-[15px] text-text-primary focus:border-accent focus:outline-none"
              >
                {SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {formatSourceName(s)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[13px] text-text-secondary mb-1">
                Source Detail (optional)
              </label>
              <input
                type="text"
                value={sourceDetail}
                onChange={(e) => setSourceDetail(e.target.value)}
                className="w-full bg-bg-secondary border border-bg-tertiary rounded px-3 py-2.5 text-[15px] text-text-primary focus:border-accent focus:outline-none"
                placeholder="e.g., Princeton Review 1027 Q, p.45"
              />
            </div>
          </div>

          {/* Submit */}
          <div className="pt-4">
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-3 bg-accent text-white rounded hover:bg-accent-hover transition-colors text-[15px] font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? 'Submitting...' : 'Add Question'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// --- Helpers ---

function formatTypeName(type: string): string {
  const map: Record<string, string> = {
    multiple_choice_single: 'Multiple Choice (Single)',
    multiple_choice_multi: 'Multiple Choice (Multi)',
    quantitative_comparison: 'Quantitative Comparison',
    numeric_entry: 'Numeric Entry',
    data_interpretation: 'Data Interpretation',
    text_completion_1: 'Text Completion (1 blank)',
    text_completion_2: 'Text Completion (2 blanks)',
    text_completion_3: 'Text Completion (3 blanks)',
    sentence_equivalence: 'Sentence Equivalence',
    reading_comp_single: 'Reading Comp (Single)',
    reading_comp_multi: 'Reading Comp (Multi)',
    reading_comp_select_in_passage: 'Reading Comp (Select in Passage)',
  }
  return map[type] ?? type
}

function formatSourceName(source: string): string {
  const map: Record<string, string> = {
    ets_official: 'ETS Official',
    prep_book: 'Prep Book',
    community: 'Community',
    ai_generated: 'AI Generated',
  }
  return map[source] ?? source
}
