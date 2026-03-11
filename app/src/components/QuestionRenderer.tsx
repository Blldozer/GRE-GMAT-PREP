import { useState } from 'react'
import type { Question } from '../types'

interface QuestionRendererProps {
  question: Question
  onAnswer: (selectedAnswer: string) => void
  showFeedback: boolean
  userAnswer?: string
  disabled?: boolean
}

const QC_CHOICES = [
  { label: 'A', text: 'Quantity A is greater' },
  { label: 'B', text: 'Quantity B is greater' },
  { label: 'C', text: 'The two quantities are equal' },
  { label: 'D', text: 'The relationship cannot be determined' },
]

export default function QuestionRenderer({
  question,
  onAnswer,
  showFeedback,
  userAnswer,
  disabled,
}: QuestionRendererProps) {
  const [selected, setSelected] = useState<string>(userAnswer ?? '')
  const [multiSelected, setMultiSelected] = useState<Set<string>>(
    () => new Set(userAnswer ? userAnswer.split(',') : [])
  )
  const [numericValue, setNumericValue] = useState(userAnswer ?? '')

  const type = question.question_type
  const hasPassage =
    !!question.passage_text &&
    (type.startsWith('reading_comp') || type === 'data_interpretation')

  const isMultiSelect =
    type === 'multiple_choice_multi' ||
    type === 'sentence_equivalence' ||
    type === 'reading_comp_multi'

  const isNumeric = type === 'numeric_entry'
  const isTextCompletion = type.startsWith('text_completion_')
  const isQC = type === 'quantitative_comparison'

  // For text completions, parse blank count and group choices
  const blankCount = isTextCompletion
    ? parseInt(type.split('_').pop() || '1', 10)
    : 0

  // Text completion: selections per blank
  const [blankSelections, setBlankSelections] = useState<Record<number, string>>(
    () => {
      if (!isTextCompletion || !userAnswer) return {}
      const parts = userAnswer.split(',')
      const result: Record<number, string> = {}
      parts.forEach((p, i) => {
        result[i] = p
      })
      return result
    }
  )

  function getChoiceBorderClass(label: string): string {
    if (!showFeedback) {
      const isSelected = isMultiSelect
        ? multiSelected.has(label)
        : selected === label
      return isSelected ? 'border-accent bg-accent-subtle' : 'border-transparent'
    }
    // Feedback mode
    const correctLabels = question.choices
      .filter((c) => c.is_correct)
      .map((c) => c.label)
    const isCorrect = correctLabels.includes(label)
    const userPicked = isMultiSelect
      ? multiSelected.has(label)
      : userAnswer === label

    if (isCorrect) return 'border-correct bg-correct-bg'
    if (userPicked && !isCorrect) return 'border-incorrect bg-incorrect-bg'
    return 'border-transparent'
  }

  function handleSingleSelect(label: string) {
    if (disabled) return
    setSelected(label)
    onAnswer(label)
  }

  function handleMultiSelect(label: string) {
    if (disabled) return
    const next = new Set(multiSelected)
    if (next.has(label)) {
      next.delete(label)
    } else {
      // Sentence equivalence: exactly 2
      if (type === 'sentence_equivalence' && next.size >= 2) {
        return
      }
      next.add(label)
    }
    setMultiSelected(next)
    onAnswer(Array.from(next).sort().join(','))
  }

  function handleNumericSubmit() {
    if (disabled) return
    onAnswer(numericValue.trim())
  }

  function handleBlankSelect(blankIndex: number, label: string) {
    if (disabled) return
    const next = { ...blankSelections, [blankIndex]: label }
    setBlankSelections(next)
    // Combine all blank answers
    const answer = Array.from({ length: blankCount }, (_, i) => next[i] || '')
      .join(',')
    onAnswer(answer)
  }

  // Split choices into groups for text completion blanks
  function getBlankChoices() {
    const choicesPerBlank = blankCount === 1 ? 5 : blankCount === 2 ? 3 : 3
    const groups: typeof question.choices[] = []
    for (let i = 0; i < blankCount; i++) {
      groups.push(
        question.choices.slice(i * choicesPerBlank, (i + 1) * choicesPerBlank)
      )
    }
    return groups
  }

  // Render QC quantities from question text
  function renderQCQuantities() {
    // Expect question_text to contain "Quantity A:" and "Quantity B:" sections
    const text = question.question_text
    const qaParts = text.split(/Quantity\s*B\s*[:\-]/i)
    const contextAndA = qaParts[0]?.split(/Quantity\s*A\s*[:\-]/i) ?? ['', '']
    const context = contextAndA[0]?.trim()
    const quantityA = contextAndA[1]?.trim() ?? ''
    const quantityB = qaParts[1]?.trim() ?? ''

    return (
      <div className="mb-6">
        {context && (
          <p className="text-[16px] leading-[1.7] text-text-primary mb-4">
            {context}
          </p>
        )}
        <div className="grid grid-cols-2 gap-4 mb-6">
          <div className="bg-bg-secondary rounded p-4 text-center">
            <div className="text-[13px] text-text-secondary mb-2 font-semibold">
              Quantity A
            </div>
            <div className="text-[16px] text-text-primary">{quantityA}</div>
          </div>
          <div className="bg-bg-secondary rounded p-4 text-center">
            <div className="text-[13px] text-text-secondary mb-2 font-semibold">
              Quantity B
            </div>
            <div className="text-[16px] text-text-primary">{quantityB}</div>
          </div>
        </div>
      </div>
    )
  }

  function renderChoiceList(
    choices: typeof question.choices,
    selectFn: (label: string) => void,
    isRadio: boolean,
    selectedValue?: string | Set<string>,
    prefix?: string
  ) {
    return (
      <div className="space-y-2">
        {choices.map((choice) => {
          const key = prefix ? `${prefix}-${choice.label}` : choice.label
          const isChecked =
            selectedValue instanceof Set
              ? selectedValue.has(choice.label)
              : selectedValue === choice.label

          return (
            <button
              key={key}
              type="button"
              onClick={() => selectFn(choice.label)}
              disabled={disabled}
              className={`w-full min-h-12 flex items-center gap-3 px-4 py-3 rounded border-2 text-left transition-colors
                ${getChoiceBorderClass(choice.label)}
                ${disabled ? 'cursor-default' : 'cursor-pointer hover:bg-bg-tertiary'}
              `}
            >
              <span className="flex-shrink-0 w-5 h-5 rounded-${isRadio ? 'full' : 'sm'} border-2 border-text-muted flex items-center justify-center">
                {isChecked && (
                  <span
                    className={`${
                      isRadio ? 'w-2.5 h-2.5 rounded-full' : 'w-3 h-3 rounded-sm'
                    } bg-accent`}
                  />
                )}
              </span>
              <span className="text-[15px] text-text-primary">
                <span className="text-text-secondary mr-2">{choice.label})</span>
                {choice.text}
              </span>
            </button>
          )
        })}
      </div>
    )
  }

  // --- Main Render ---

  const questionContent = (
    <div className="flex-1">
      {/* Question text */}
      {!isQC && (
        <div className="text-[16px] font-normal leading-[1.7] text-text-primary mb-6 whitespace-pre-wrap">
          {question.question_text}
        </div>
      )}

      {/* QC-specific layout */}
      {isQC && renderQCQuantities()}

      {/* Sentence equivalence instruction */}
      {type === 'sentence_equivalence' && (
        <p className="text-[13px] text-text-secondary mb-3">
          Select exactly two answer choices.
        </p>
      )}

      {/* Multi-select instruction */}
      {type === 'multiple_choice_multi' && (
        <p className="text-[13px] text-text-secondary mb-3">
          Select all that apply.
        </p>
      )}

      {/* Answer area by type */}
      {isQC &&
        renderChoiceList(
          QC_CHOICES.map((c) => ({ ...c, is_correct: c.label === question.correct_answer })),
          handleSingleSelect,
          true,
          selected
        )}

      {(type === 'multiple_choice_single' || type === 'data_interpretation' || type === 'reading_comp_single') &&
        renderChoiceList(question.choices, handleSingleSelect, true, selected)}

      {(type === 'multiple_choice_multi' || type === 'sentence_equivalence' || type === 'reading_comp_multi') &&
        renderChoiceList(question.choices, handleMultiSelect, false, multiSelected)}

      {type === 'reading_comp_select_in_passage' &&
        renderChoiceList(question.choices, handleSingleSelect, true, selected)}

      {isNumeric && (
        <div className="flex items-center gap-3 mt-2">
          <input
            type="text"
            inputMode="decimal"
            value={numericValue}
            onChange={(e) => {
              if (!disabled) setNumericValue(e.target.value)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleNumericSubmit()
            }}
            disabled={disabled}
            placeholder="Enter a number"
            className="bg-bg-secondary border-2 border-bg-tertiary rounded px-4 py-3 text-[15px] font-mono text-text-primary w-48
              focus:border-accent focus:outline-none
              disabled:opacity-50 disabled:cursor-default"
          />
          {showFeedback && (
            <span
              className={`text-[14px] font-mono ${
                userAnswer === question.correct_answer
                  ? 'text-correct'
                  : 'text-incorrect'
              }`}
            >
              Correct answer: {question.correct_answer}
            </span>
          )}
        </div>
      )}

      {isTextCompletion && (
        <div className="space-y-6 mt-2">
          {getBlankChoices().map((group, blankIdx) => (
            <div key={blankIdx}>
              <div className="text-[13px] text-text-secondary mb-2 font-semibold">
                Blank {blankIdx + 1}
              </div>
              {renderChoiceList(
                group,
                (label) => handleBlankSelect(blankIdx, label),
                true,
                blankSelections[blankIdx] ?? ''
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )

  // Passage + question side-by-side layout
  if (hasPassage) {
    return (
      <div className="flex flex-col md:flex-row gap-6">
        {/* Passage panel */}
        <div className="md:w-1/2 bg-bg-secondary rounded p-5 overflow-y-auto max-h-[70vh]">
          <div className="text-[13px] text-text-secondary font-semibold mb-3 uppercase tracking-wide">
            Passage
          </div>
          <div className="text-[15px] leading-[1.7] text-text-primary whitespace-pre-wrap">
            {question.passage_text}
          </div>
        </div>
        {/* Question panel */}
        <div className="md:w-1/2">{questionContent}</div>
      </div>
    )
  }

  return questionContent
}
