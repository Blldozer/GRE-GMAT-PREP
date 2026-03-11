interface ProgressDotsProps {
  total: number
  current: number
  results?: ('correct' | 'incorrect' | null)[]
}

export default function ProgressDots({ total, current, results }: ProgressDotsProps) {
  return (
    <div className="flex items-center gap-2">
      {Array.from({ length: total }, (_, i) => {
        const isCurrent = i === current
        const result = results?.[i] ?? null
        const isCompleted = i < current

        let dotClass = 'bg-bg-tertiary'
        if (isCurrent) {
          dotClass = 'bg-accent animate-pulse'
        } else if (isCompleted && result === 'correct') {
          dotClass = 'bg-correct'
        } else if (isCompleted && result === 'incorrect') {
          dotClass = 'bg-incorrect'
        }

        return (
          <span
            key={i}
            className={`w-2.5 h-2.5 rounded-full transition-colors duration-200 ${dotClass}`}
          />
        )
      })}
    </div>
  )
}
