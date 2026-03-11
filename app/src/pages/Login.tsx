import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const { signIn, signUp } = useAuth()
  const navigate = useNavigate()

  const handleSubmit = async (action: 'signIn' | 'signUp') => {
    setError(null)
    setIsLoading(true)
    try {
      if (action === 'signIn') {
        await signIn(email, password)
      } else {
        await signUp(email, password)
      }
      navigate('/')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-bg-primary flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold tracking-tight text-text-primary text-center mb-8">
          AXIOM
        </h1>

        <div className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm text-text-secondary mb-1">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 bg-bg-secondary border border-bg-tertiary rounded text-text-primary text-sm placeholder:text-text-muted focus:outline-none focus:border-accent"
              placeholder="you@example.com"
              disabled={isLoading}
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm text-text-secondary mb-1">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSubmit('signIn')}
              className="w-full px-3 py-2 bg-bg-secondary border border-bg-tertiary rounded text-text-primary text-sm placeholder:text-text-muted focus:outline-none focus:border-accent"
              placeholder="Password"
              disabled={isLoading}
            />
          </div>

          {error && (
            <p className="text-sm text-incorrect">{error}</p>
          )}

          <div className="flex gap-3 pt-2">
            <button
              onClick={() => handleSubmit('signIn')}
              disabled={isLoading}
              className="flex-1 py-2 bg-accent hover:bg-accent-hover text-white text-sm font-medium rounded transition-colors disabled:opacity-50"
            >
              Sign In
            </button>
            <button
              onClick={() => handleSubmit('signUp')}
              disabled={isLoading}
              className="flex-1 py-2 bg-bg-tertiary hover:bg-bg-elevated text-text-secondary text-sm font-medium rounded transition-colors disabled:opacity-50"
            >
              Sign Up
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
