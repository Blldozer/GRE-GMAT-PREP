interface StarRatingProps {
  rating: number
  size?: 'sm' | 'md' | 'lg'
}

const sizeClasses = {
  sm: 'text-sm gap-0.5',
  md: 'text-lg gap-1',
  lg: 'text-2xl gap-1.5',
} as const

const starColors: Record<number, string> = {
  1: 'text-star-1',
  2: 'text-star-2',
  3: 'text-star-3',
  4: 'text-star-4',
  5: 'text-star-5',
}

export default function StarRating({ rating, size = 'md' }: StarRatingProps) {
  const clampedRating = Math.max(0, Math.min(5, Math.round(rating)))
  const filledColor = clampedRating > 0 ? starColors[clampedRating] : ''

  return (
    <div className={`inline-flex items-center ${sizeClasses[size]}`}>
      {Array.from({ length: 5 }, (_, i) => {
        const filled = i < clampedRating
        return (
          <span
            key={i}
            className={`transition-colors duration-400 ${
              filled ? filledColor : 'text-star-empty'
            }`}
          >
            ★
          </span>
        )
      })}
    </div>
  )
}
