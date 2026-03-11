import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import type { UserKnowledge } from '../types'

interface UseUserKnowledgeResult {
  knowledge: UserKnowledge[]
  loading: boolean
  error: string | null
  refresh: () => Promise<void>
  updateKnowledge: (updates: Partial<UserKnowledge>[]) => Promise<void>
}

/**
 * Custom hook for user knowledge state.
 * Fetches from user_knowledge table for the current user.
 * Provides updateKnowledge to upsert rows.
 */
export function useUserKnowledge(): UseUserKnowledgeResult {
  const { user } = useAuth()
  const [knowledge, setKnowledge] = useState<UserKnowledge[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchKnowledge = useCallback(async () => {
    if (!user) {
      setKnowledge([])
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    try {
      const { data, error: fetchError } = await supabase
        .from('user_knowledge')
        .select('*')
        .eq('user_id', user.id)

      if (fetchError) {
        setError(fetchError.message)
        setKnowledge([])
      } else {
        setKnowledge((data as UserKnowledge[]) ?? [])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch knowledge')
      setKnowledge([])
    } finally {
      setLoading(false)
    }
  }, [user?.id])

  useEffect(() => {
    fetchKnowledge()
  }, [fetchKnowledge])

  const refresh = useCallback(async () => {
    await fetchKnowledge()
  }, [fetchKnowledge])

  const updateKnowledge = useCallback(
    async (updates: Partial<UserKnowledge>[]) => {
      if (!user) return

      try {
        // Upsert each update row
        const rows = updates.map((u) => ({
          ...u,
          user_id: user.id,
        }))

        const { error: upsertError } = await supabase
          .from('user_knowledge')
          .upsert(rows, { onConflict: 'user_id,node_id' })

        if (upsertError) {
          setError(upsertError.message)
          return
        }

        // Refresh after update
        await fetchKnowledge()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update knowledge')
      }
    },
    [user?.id, fetchKnowledge]
  )

  return { knowledge, loading, error, refresh, updateKnowledge }
}
