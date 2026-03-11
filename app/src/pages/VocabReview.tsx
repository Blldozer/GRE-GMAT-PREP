import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useProfile } from '../hooks/useProfile'
import { useKeyboard } from '../hooks/useKeyboard'
import type { VocabWord, UserVocabProgress } from '../types'

type Phase = 'loading' | 'card' | 'revealed' | 'summary'

interface CardItem {
  word: VocabWord
  progress: UserVocabProgress | null
  isNew: boolean
}

export default function VocabReview() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { incrementCounters } = useProfile()

  const [phase, setPhase] = useState<Phase>('loading')
  const [error, setError] = useState<string | null>(null)
  const [cards, setCards] = useState<CardItem[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [results, setResults] = useState<{ known: number; unknown: number; newLearned: number }>({
    known: 0,
    unknown: 0,
    newLearned: 0,
  })

  // Session-first
  const [sessionId, setSessionId] = useState<string | null>(null)

  // Load vocab cards
  useEffect(() => {
    if (!user) return

    async function loadCards() {
      try {
        // Create session first
        const { data: sessionData, error: sessionError } = await supabase
          .from('sessions')
          .insert({
            user_id: user!.id,
            session_type: 'vocab_review',
            completed: false,
          })
          .select('id')
          .single()

        if (sessionError) throw sessionError
        setSessionId(sessionData.id)

        const today = new Date().toISOString().split('T')[0]

        // Fetch due reviews
        const { data: progressData, error: progressError } = await supabase
          .from('user_vocab_progress')
          .select('*, vocabulary(*)')
          .eq('user_id', user!.id)
          .lte('next_review_date', today)

        if (progressError) throw progressError

        const dueCards: CardItem[] = (progressData ?? []).map(
          (p: UserVocabProgress & { vocabulary: VocabWord }) => ({
            word: p.vocabulary,
            progress: {
              id: p.id,
              user_id: p.user_id,
              vocabulary_id: p.vocabulary_id,
              ease_factor: p.ease_factor,
              interval_days: p.interval_days,
              next_review_date: p.next_review_date,
              times_seen: p.times_seen,
              times_correct: p.times_correct,
              last_reviewed: p.last_reviewed,
            },
            isNew: false,
          })
        )

        // Fetch IDs already in progress
        const { data: allProgressData } = await supabase
          .from('user_vocab_progress')
          .select('vocabulary_id')
          .eq('user_id', user!.id)

        const knownVocabIds = new Set(
          (allProgressData ?? []).map((p: { vocabulary_id: string }) => p.vocabulary_id)
        )

        // Fetch new words
        const { data: newWordsData, error: newWordsError } = await supabase
          .from('vocabulary')
          .select('*')
          .limit(100)

        if (newWordsError) throw newWordsError

        const newWords = ((newWordsData as VocabWord[]) ?? [])
          .filter((w) => !knownVocabIds.has(w.id))
          .slice(0, 30)

        const newCards: CardItem[] = newWords.map((w) => ({
          word: w,
          progress: null,
          isNew: true,
        }))

        const allCards = [...dueCards, ...newCards].sort(() => Math.random() - 0.5)

        if (allCards.length === 0) {
          setError('No vocabulary words due for review, and no new words available.')
          return
        }

        setCards(allCards)
        setPhase('card')
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load vocabulary')
      }
    }

    loadCards()
  }, [user])

  const currentCard = cards[currentIndex] ?? null

  const handleReveal = useCallback(() => {
    if (phase !== 'card') return
    setPhase('revealed')
  }, [phase])

  const handleResponse = useCallback(
    async (known: boolean) => {
      if (phase !== 'revealed' || !currentCard || !user) return

      const now = new Date()
      const todayStr = now.toISOString().split('T')[0]

      // SM-2 algorithm
      let easeFactor = currentCard.progress?.ease_factor ?? 2.5
      let intervalDays = currentCard.progress?.interval_days ?? 1
      const timesSeen = (currentCard.progress?.times_seen ?? 0) + 1
      let timesCorrect = currentCard.progress?.times_correct ?? 0

      if (known) {
        timesCorrect += 1
        easeFactor = Math.max(1.3, easeFactor + 0.1)
        intervalDays = currentCard.isNew ? 1 : Math.round(intervalDays * easeFactor)
      } else {
        easeFactor = Math.max(1.3, easeFactor - 0.2)
        intervalDays = 1
      }

      const nextReviewDate = new Date(now.getTime() + intervalDays * 24 * 60 * 60 * 1000)
        .toISOString()
        .split('T')[0]

      try {
        await supabase.from('user_vocab_progress').upsert(
          {
            user_id: user.id,
            vocabulary_id: currentCard.word.id,
            ease_factor: easeFactor,
            interval_days: intervalDays,
            next_review_date: nextReviewDate,
            times_seen: timesSeen,
            times_correct: timesCorrect,
            last_reviewed: todayStr,
          },
          { onConflict: 'user_id,vocabulary_id' }
        )
      } catch (err) {
        console.error('Failed to update vocab progress:', err)
      }

      setResults((prev) => ({
        known: prev.known + (known ? 1 : 0),
        unknown: prev.unknown + (known ? 0 : 1),
        newLearned: prev.newLearned + (currentCard.isNew && known ? 1 : 0),
      }))

      if (currentIndex + 1 < cards.length) {
        setCurrentIndex((prev) => prev + 1)
        setPhase('card')
      } else {
        // Complete session
        const totalReviewed = currentIndex + 1
        try {
          if (sessionId) {
            await supabase
              .from('sessions')
              .update({
                question_count: totalReviewed,
                correct_count: results.known + (known ? 1 : 0),
                completed: true,
              })
              .eq('id', sessionId)
          }

          await incrementCounters({
            questionsAnswered: totalReviewed,
          })
        } catch (err) {
          console.error('Failed to log vocab session:', err)
        }
        setPhase('summary')
      }
    },
    [phase, currentCard, currentIndex, cards.length, user, results.known, sessionId, incrementCounters]
  )

  // Keyboard shortcuts
  useKeyboard({
    ' ': handleReveal,
    ArrowRight: () => handleResponse(true),
    ArrowLeft: () => handleResponse(false),
  })

  // --- Render ---

  if (error) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center">
        <div className="text-center">
          <p className="text-incorrect text-[16px] mb-4">{error}</p>
          <button
            onClick={() => navigate('/')}
            className="px-6 py-3 bg-accent text-white rounded hover:bg-accent-hover transition-colors"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    )
  }

  if (phase === 'loading') {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center">
        <p className="text-text-muted text-[15px]">Loading...</p>
      </div>
    )
  }

  if (phase === 'summary') {
    const total = results.known + results.unknown
    const accuracy = total > 0 ? Math.round((results.known / total) * 100) : 0

    return (
      <div className="max-w-3xl mx-auto">
        <h1 className="text-[22px] font-semibold text-text-primary mb-2">
          Vocab Review Complete
        </h1>
        <p className="text-[15px] text-text-secondary mb-6">
          {total} cards reviewed
        </p>

        <div className="grid grid-cols-3 gap-4 mb-8">
          <div className="bg-bg-secondary rounded p-4 text-center">
            <div className="text-[13px] text-text-secondary mb-1">Known</div>
            <div className="text-[22px] font-semibold text-correct">{results.known}</div>
          </div>
          <div className="bg-bg-secondary rounded p-4 text-center">
            <div className="text-[13px] text-text-secondary mb-1">Don't Know</div>
            <div className="text-[22px] font-semibold text-incorrect">{results.unknown}</div>
          </div>
          <div className="bg-bg-secondary rounded p-4 text-center">
            <div className="text-[13px] text-text-secondary mb-1">New Learned</div>
            <div className="text-[22px] font-semibold text-accent">{results.newLearned}</div>
          </div>
        </div>

        <div className="bg-bg-secondary rounded p-4 text-center mb-8">
          <div className="text-[13px] text-text-secondary mb-1">Accuracy</div>
          <div className="text-[22px] font-semibold text-text-primary">{accuracy}%</div>
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => navigate('/')}
            className="px-5 py-2.5 bg-bg-secondary text-text-primary rounded hover:bg-bg-tertiary transition-colors text-[15px]"
          >
            Back to Dashboard
          </button>
          <button
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 bg-accent text-white rounded hover:bg-accent-hover transition-colors text-[15px]"
          >
            Review Again
          </button>
        </div>
      </div>
    )
  }

  // Card / Revealed phase
  return (
    <div className="max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <span className="text-[13px] text-text-muted">Vocab Review</span>
        <span className="text-[13px] text-text-muted">
          Card {currentIndex + 1} of {cards.length}
        </span>
      </div>

      {currentCard && (
        <div className="flex flex-col items-center justify-center min-h-[50vh]">
          <div
            className="text-[22px] font-semibold text-text-primary mb-2 cursor-pointer select-none"
            onClick={handleReveal}
          >
            {currentCard.word.word}
          </div>

          {currentCard.isNew && (
            <span className="text-[12px] text-accent mb-4">NEW</span>
          )}

          {phase === 'card' && (
            <p className="text-[13px] text-text-muted mt-8">
              Press Space or click to reveal definition
            </p>
          )}

          {phase === 'revealed' && (
            <div className="text-center mt-6 max-w-lg">
              <p className="text-[16px] text-text-primary leading-[1.7] mb-2">
                {currentCard.word.definition}
              </p>

              {currentCard.word.example_sentence && (
                <p className="text-[14px] text-text-secondary italic mt-3">
                  "{currentCard.word.example_sentence}"
                </p>
              )}

              {currentCard.word.synonyms && currentCard.word.synonyms.length > 0 && (
                <p className="text-[13px] text-text-muted mt-3">
                  Synonyms: {currentCard.word.synonyms.join(', ')}
                </p>
              )}

              <div className="flex items-center justify-center gap-4 mt-8">
                <button
                  onClick={() => handleResponse(false)}
                  className="px-6 py-3 bg-incorrect-bg text-incorrect rounded hover:bg-incorrect/20 transition-colors text-[15px] min-w-[140px]"
                >
                  Don't Know
                </button>
                <button
                  onClick={() => handleResponse(true)}
                  className="px-6 py-3 bg-correct-bg text-correct rounded hover:bg-correct/20 transition-colors text-[15px] min-w-[140px]"
                >
                  Know
                </button>
              </div>

              <p className="text-[12px] text-text-muted mt-3">
                Left arrow = Don't Know | Right arrow = Know
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
