import { useEffect, useRef } from 'react'

type KeyMap = Record<string, () => void>

/**
 * Global keyboard shortcut handler.
 * Ignores shortcuts when focused on input/textarea/select elements.
 */
export function useKeyboard(keyMap: KeyMap) {
  const keyMapRef = useRef(keyMap)
  keyMapRef.current = keyMap

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      // Ignore when focused on form elements
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return

      const key = e.key
      const handler = keyMapRef.current[key] ?? keyMapRef.current[key.toUpperCase()]
      if (handler) {
        e.preventDefault()
        handler()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
