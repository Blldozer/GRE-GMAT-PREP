import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import type { UserProfile } from '../types'

interface UseProfileResult {
  profile: UserProfile | null
  loading: boolean
  updateProfile: (updates: Partial<UserProfile>) => Promise<void>
  incrementCounters: (params: {
    questionsAnswered?: number
    studyTimeSeconds?: number
    incrementDrills?: boolean
    resetDrills?: boolean
    setDiagnosticComplete?: boolean
  }) => Promise<void>
}

export function useProfile(): UseProfileResult {
  const { user } = useAuth()
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)

  const fetchProfile = useCallback(async () => {
    if (!user) {
      setProfile(null)
      setLoading(false)
      return
    }

    const { data, error } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('id', user.id)
      .single()

    if (error || !data) {
      // Trigger race condition: profile may not exist yet after signup
      // Retry once after 500ms
      await new Promise((r) => setTimeout(r, 500))
      const { data: retryData } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('id', user.id)
        .single()

      setProfile((retryData as UserProfile) ?? null)
    } else {
      setProfile(data as UserProfile)
    }

    setLoading(false)
  }, [user?.id])

  useEffect(() => {
    fetchProfile()
  }, [fetchProfile])

  const updateProfile = useCallback(
    async (updates: Partial<UserProfile>) => {
      if (!user) return

      const { error } = await supabase
        .from('user_profiles')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', user.id)

      if (!error) {
        setProfile((prev) => (prev ? { ...prev, ...updates } : prev))
      }
    },
    [user?.id]
  )

  const incrementCounters = useCallback(
    async (params: {
      questionsAnswered?: number
      studyTimeSeconds?: number
      incrementDrills?: boolean
      resetDrills?: boolean
      setDiagnosticComplete?: boolean
    }) => {
      if (!user) return

      await supabase.rpc('increment_profile_counters', {
        p_questions_answered: params.questionsAnswered ?? 0,
        p_study_time_seconds: params.studyTimeSeconds ?? 0,
        p_increment_drills: params.incrementDrills ?? false,
        p_reset_drills: params.resetDrills ?? false,
        p_set_diagnostic_complete: params.setDiagnosticComplete ?? false,
      })

      // Refresh profile after counter update
      await fetchProfile()
    },
    [user?.id, fetchProfile]
  )

  return { profile, loading, updateProfile, incrementCounters }
}
