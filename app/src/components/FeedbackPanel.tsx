import { useState } from 'react'
import type { Question } from '../types'

interface FeedbackPanelProps {
  question: Question
  userAnswer: string
  isCorrect: boolean
}

export default function FeedbackPanel({
  question,
  userAnswer,
  isCorrect,
}: FeedbackPanelProps) {
  const correctLabel = question.correct_answer

  // Find the text for a label
  function labelText(label: string): string {
    const choice = question.choices.find((c) => c.label === label)
    return choice ? `${label} (${choice.text})` : label
  }

  // Other wrong answers (not the one user picked, and not the correct one)
  const otherWrongLabels = question.choices
    .map((c) => c.label)
    .filter((l) => l !== correctLabel && l !== userAnswer)

  return (
    <div className="mt-6">
      {/* Header */}
      <div
        className={`rounded-t px-5 py-3 text-[18px] font-semibold ${
          isCorrect
            ? 'bg-correct-bg text-correct'
            : 'bg-incorrect-bg text-incorrect'
        }`}
      >
        {isCorrect ? '✓ Correct' : '✗ Incorrect'}
      </div>

      <div className="bg-bg-secondary rounded-b p-5 space-y-5">
        {isCorrect ? (
          <>
            {question.strategy_note && (
              <StrategyNote note={question.strategy_note} />
            )}
          </>
        ) : (
          <>
            {/* Why the correct answer is correct */}
            <div>
              <div className="text-[14px] font-semibold text-text-secondary mb-2">
                Why {labelText(correctLabel)} is correct:
              </div>
              <p className="text-[15px] leading-[1.7] text-text-primary">
                {question.explanation_correct}
              </p>
            </div>

            {/* Why user picked the wrong answer */}
            {question.explanation_wrong[userAnswer] && (
              <div>
                <div className="text-[14px] font-semibold text-text-secondary mb-2">
                  Why you picked {labelText(userAnswer)}:
                </div>
                <p className="text-[15px] leading-[1.7] text-text-primary">
                  {question.explanation_wrong[userAnswer]}
                </p>
              </div>
            )}

            {/* Other wrong answers - expandable */}
            {otherWrongLabels.length > 0 && (
              <div className="space-y-1">
                {otherWrongLabels.map((label) => (
                  <ExpandableWrongAnswer
                    key={label}
                    label={label}
                    labelText={labelText(label)}
                    explanation={question.explanation_wrong[label]}
                  />
                ))}
              </div>
            )}

            {/* Strategy note */}
            {question.strategy_note && (
              <StrategyNote note={question.strategy_note} />
            )}
          </>
        )}
      </div>
    </div>
  )
}

function StrategyNote({ note }: { note: string }) {
  return (
    <div className="bg-bg-tertiary rounded p-4">
      <div className="text-[13px] font-semibold text-text-secondary mb-2 uppercase tracking-wide">
        Strategy Note
      </div>
      <p className="text-[15px] leading-[1.7] text-text-primary">{note}</p>
    </div>
  )
}

function ExpandableWrongAnswer({
  labelText,
  explanation,
}: {
  label: string
  labelText: string
  explanation?: string
}) {
  const [open, setOpen] = useState(false)

  if (!explanation) return null

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 text-[14px] text-text-secondary hover:text-text-primary py-1 cursor-pointer"
      >
        <span className="text-[12px]">{open ? '▾' : '▸'}</span>
        Why {labelText} is wrong
      </button>
      {open && (
        <p className="text-[15px] leading-[1.7] text-text-primary pl-5 pb-2">
          {explanation}
        </p>
      )}
    </div>
  )
}
