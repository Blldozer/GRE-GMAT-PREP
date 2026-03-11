import { useState, useEffect, useRef } from 'react'

interface TimerProps {
  totalSeconds: number
  onTimeUp: () => void
  running: boolean
}

export default function Timer({ totalSeconds, onTimeUp, running }: TimerProps) {
  const [remaining, setRemaining] = useState(totalSeconds)
  const onTimeUpRef = useRef(onTimeUp)
  onTimeUpRef.current = onTimeUp

  useEffect(() => {
    setRemaining(totalSeconds)
  }, [totalSeconds])

  useEffect(() => {
    if (!running || remaining <= 0) return

    const interval = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(interval)
          onTimeUpRef.current()
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(interval)
  }, [running, remaining <= 0])

  const minutes = Math.floor(remaining / 60)
  const seconds = remaining % 60
  const display = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`

  let colorClass = 'text-text-secondary'
  if (remaining < 60) {
    colorClass = 'text-incorrect'
  } else if (remaining < 300) {
    colorClass = 'text-warning'
  }

  return (
    <span className={`font-mono text-sm tabular-nums ${colorClass}`}>
      {display}
    </span>
  )
}
