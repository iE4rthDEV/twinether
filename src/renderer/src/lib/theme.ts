export type Theme = 'light' | 'dark'
const STORAGE_KEY = 'twinether.theme'

export function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // The current session can still use a theme when storage is unavailable.
  }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement
  // Change every surface together; hover transitions can otherwise blend light
  // backgrounds with dark text colors (and vice versa) during a theme change.
  root.classList.add('theme-changing')
  root.dataset.theme = theme
  void root.offsetHeight
  root.classList.remove('theme-changing')
}

export function saveTheme(theme: Theme): boolean {
  applyTheme(theme)
  try {
    localStorage.setItem(STORAGE_KEY, theme)
    return true
  } catch {
    return false
  }
}
