import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import type { Question } from '../types'

interface UseQuestionsOptions {
  nodeId?: string
  difficulty?: number
  limit?: number
  excludeIds?: string[]
}

interface UseQuestionsResult {
  questions: Question[]
  loading: boolean
  error: string | null
}

/**
 * Custom hook to fetch questions from Supabase.
 * Filters by node_id, difficulty, and excludes holdout/flagged questions.
 */
export function useQuestions(options: UseQuestionsOptions = {}): UseQuestionsResult {
  const { nodeId, difficulty, limit, excludeIds } = options
  const [questions, setQuestions] = useState<Question[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function fetchQuestions() {
      setLoading(true)
      setError(null)

      try {
        let query = supabase
          .from('questions')
          .select('*')
          .eq('is_holdout', false)
          .eq('flagged', false)

        if (nodeId) {
          query = query.eq('node_id', nodeId)
        }

        if (difficulty !== undefined) {
          query = query.eq('difficulty', difficulty)
        }

        if (excludeIds && excludeIds.length > 0) {
          // Supabase's .not('id', 'in', ...) syntax
          query = query.not('id', 'in', `(${excludeIds.join(',')})`)
        }

        if (limit) {
          query = query.limit(limit)
        }

        // Randomize order for variety
        query = query.order('created_at', { ascending: false })

        const { data, error: fetchError } = await query

        if (cancelled) return

        if (fetchError) {
          setError(fetchError.message)
          setQuestions([])
        } else {
          setQuestions((data as Question[]) ?? [])
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to fetch questions')
          setQuestions([])
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    fetchQuestions()

    return () => {
      cancelled = true
    }
  }, [nodeId, difficulty, limit, excludeIds?.join(',')])

  return { questions, loading, error }
}
