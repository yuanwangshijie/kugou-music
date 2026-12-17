const MODE_LABELS = { dark: '夜间模式', light: '日间模式', system: '跟随系统' }

export function themeModeLabel(mode = 'system') {
  return MODE_LABELS[mode] || MODE_LABELS.system
}

export function nextThemeMode(mode) {
  if (mode === 'dark') return 'light'
  if (mode === 'light') return 'system'
  return 'dark'
}

export function resolveTheme(mode, prefersDark) {
  if (mode === 'light' || mode === 'dark') return mode
  return prefersDark ? 'dark' : 'light'
}
