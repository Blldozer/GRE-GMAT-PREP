import { useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useProfile } from '../hooks/useProfile'

const NAV_ITEMS = [
  { label: 'Dashboard', path: '/', key: 'H' },
  { label: 'Analytics', path: '/analytics', key: 'A' },
  { label: 'Vocab', path: '/vocab', key: 'V' },
] as const

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, signOut } = useAuth()
  const { profile } = useProfile()
  const navigate = useNavigate()
  const location = useLocation()

  const displayName = profile?.display_name || user?.email?.split('@')[0] || ''

  // Layout-level keyboard shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) return

      const key = e.key.toUpperCase()
      if (key === 'H') navigate('/')
      else if (key === 'A') navigate('/analytics')
      else if (key === 'V') navigate('/vocab')
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [navigate])

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary">
      <header className="border-b border-bg-tertiary">
        <div className="flex items-center justify-between px-6 py-4">
          <a href="/" className="text-lg font-semibold tracking-tight text-text-primary">
            AXIOM
          </a>

          {user && (
            <div className="flex items-center gap-4">
              <span className="text-sm text-text-secondary">
                {displayName}
              </span>
              <button
                onClick={() => signOut()}
                className="text-sm text-text-muted hover:text-text-secondary transition-colors"
              >
                Sign out
              </button>
            </div>
          )}
        </div>

        {/* Nav row */}
        <div className="flex gap-6 px-6 pb-2">
          {NAV_ITEMS.map((item) => {
            const isActive = location.pathname === item.path
            return (
              <button
                key={item.path}
                onClick={() => navigate(item.path)}
                className={`text-[13px] pb-1.5 transition-colors ${
                  isActive
                    ? 'text-text-primary border-b-2 border-accent'
                    : 'text-text-muted hover:text-text-secondary'
                }`}
              >
                {item.label}
                <kbd className="ml-1.5 text-[11px] text-text-muted bg-bg-tertiary px-1 py-0.5 rounded">
                  {item.key}
                </kbd>
              </button>
            )
          })}
        </div>
      </header>

      <main className="flex justify-center px-6 py-8">
        <div className="w-full max-w-4xl">
          {children}
        </div>
      </main>
    </div>
  )
}
