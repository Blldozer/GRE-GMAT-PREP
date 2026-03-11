import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useProfile } from '../hooks/useProfile'

export default function Setup() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { updateProfile } = useProfile()

  const emailPrefix = user?.email?.split('@')[0] ?? ''

  const [displayName, setDisplayName] = useState(emailPrefix)
  const [examDate, setExamDate] = useState('')
  const [targetScore, setTargetScore] = useState('')
  const [saving, setSaving] = useState(false)

  const handleContinue = async () => {
    setSaving(true)

    await updateProfile({
      display_name: displayName || emailPrefix,
      exam_date: examDate || null,
      target_score: targetScore ? parseInt(targetScore, 10) : null,
    })

    setSaving(false)
    navigate('/diagnostic')
  }

  return (
    <div className="min-h-screen bg-bg-primary flex items-center justify-center">
      <div className="w-full max-w-md px-4">
        <h1 className="text-[22px] font-semibold text-text-primary mb-2">
          Welcome to AXIOM
        </h1>
        <p className="text-[15px] text-text-secondary mb-8">
          Set up your profile to get started.
        </p>

        <div className="space-y-5">
          {/* Display Name */}
          <div>
            <label className="block text-[13px] text-text-secondary mb-1.5">
              Display Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2.5 bg-bg-secondary border border-bg-tertiary rounded text-[15px] text-text-primary placeholder-text-muted focus:outline-none focus:border-accent"
              placeholder={emailPrefix}
            />
          </div>

          {/* Exam Date */}
          <div>
            <label className="block text-[13px] text-text-secondary mb-1.5">
              Exam Date <span className="text-text-muted">(optional)</span>
            </label>
            <input
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="w-full px-3 py-2.5 bg-bg-secondary border border-bg-tertiary rounded text-[15px] text-text-primary focus:outline-none focus:border-accent"
            />
          </div>

          {/* Target Score */}
          <div>
            <label className="block text-[13px] text-text-secondary mb-1.5">
              Target Score <span className="text-text-muted">(optional)</span>
            </label>
            <select
              value={targetScore}
              onChange={(e) => setTargetScore(e.target.value)}
              className="w-full px-3 py-2.5 bg-bg-secondary border border-bg-tertiary rounded text-[15px] text-text-primary focus:outline-none focus:border-accent"
            >
              <option value="">No target</option>
              {Array.from({ length: 17 }, (_, i) => 260 + i * 5).map((score) => (
                <option key={score} value={score}>
                  {score}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          onClick={handleContinue}
          disabled={saving}
          className="mt-8 w-full px-6 py-3 bg-accent text-white rounded hover:bg-accent-hover transition-colors text-[16px] font-semibold disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Continue to Diagnostic'}
        </button>
      </div>
    </div>
  )
}
