import { useEffect, useState } from 'react'
import { Icon } from './icon'

type Theme = 'light' | 'dark'

/** Light/dark switch. index.html sets the first value; this keeps it and saves the choice. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(
    () => (document.documentElement.getAttribute('data-theme') as Theme) ?? 'light',
  )

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    try {
      localStorage.setItem('theme', theme)
    } catch {
      // Private windows can refuse storage; the toggle still works for this visit.
    }
  }, [theme])

  const next = theme === 'dark' ? 'light' : 'dark'
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={`Switch to ${next} theme`}
      className="print-hide inline-flex size-9 items-center justify-center rounded-md text-ink-2 transition-colors hover:bg-accent hover:text-foreground"
    >
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} className="size-4.5" />
    </button>
  )
}
