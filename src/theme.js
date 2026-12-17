import { reactive } from 'vue'
import { showToast } from './toast'
import { nextThemeMode, resolveTheme, themeModeLabel } from './services/themeMode.js'

const STORAGE_KEY = 'kg_theme'
const media =
  typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null

function storedMode() {
  const saved = localStorage.getItem(STORAGE_KEY)
  return saved === 'light' || saved === 'dark' ? saved : 'system'
}

function resolve(mode) {
  return resolveTheme(mode, Boolean(media?.matches))
}

export const themeState = reactive({
  mode: storedMode(),
  effective: resolve(storedMode()),
})

function apply() {
  themeState.effective = resolve(themeState.mode)
  const root = document.documentElement
  root.dataset.theme = themeState.effective
  root.style.colorScheme = themeState.effective
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', themeState.effective === 'dark' ? '#0c0d12' : '#f5f7fb')
}


export function toggleTheme() {
  const next = nextThemeMode(themeState.mode)
  themeState.mode = next
  localStorage.setItem(STORAGE_KEY, next)
  apply()
  showToast(`已切换为${themeModeLabel(next)}`)
}

export function initTheme() {
  apply()
  media?.addEventListener?.('change', () => {
    if (themeState.mode === 'system') apply()
  })
}

export { themeModeLabel }
