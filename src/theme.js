import { reactive } from 'vue'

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
  if (mode === 'light' || mode === 'dark') return mode
  return media?.matches ? 'dark' : 'light'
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
  themeState.mode = themeState.effective === 'dark' ? 'light' : 'dark'
  localStorage.setItem(STORAGE_KEY, themeState.mode)
  apply()
}

export function initTheme() {
  apply()
  media?.addEventListener?.('change', () => {
    if (themeState.mode === 'system') apply()
  })
}
