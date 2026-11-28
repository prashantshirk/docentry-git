const THEME_KEY = 'theme'

export function getResolvedTheme(): 'light' | 'dark' {
  const saved = localStorage.getItem(THEME_KEY)
  if (saved === 'dark' || saved === 'light') return saved
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function applyTheme(theme: 'light' | 'dark') {
  document.documentElement.classList.toggle('dark', theme === 'dark')
}

export function initSystemTheme(): () => void {
  applyTheme(getResolvedTheme())

  const media = window.matchMedia?.('(prefers-color-scheme: dark)')
  if (!media) return () => {}

  const onChange = (e: MediaQueryListEvent) => {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved !== 'dark' && saved !== 'light') {
      applyTheme(e.matches ? 'dark' : 'light')
      window.dispatchEvent(new Event('theme-updated'))
    }
  }
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

export function toggleTheme(): 'light' | 'dark' {
  const next = getResolvedTheme() === 'dark' ? 'light' : 'dark'
  localStorage.setItem(THEME_KEY, next)
  applyTheme(next)
  window.dispatchEvent(new Event('theme-updated'))
  return next
}

