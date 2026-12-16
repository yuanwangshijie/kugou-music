const CURRENT_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : ''

let reloading = false
let checking = false

function forceReload(version) {
  if (reloading) return
  const key = String(version)
  // 同一版本只强制刷新一次，避免资源缓存异常时无限刷新
  if (sessionStorage.getItem('kg_reload_version') === key) return
  reloading = true
  sessionStorage.setItem('kg_reload_version', key)
  const url = new URL(window.location.href)
  url.searchParams.set('v', key)
  window.location.replace(url.toString())
}

async function checkVersion() {
  if (reloading || checking || !CURRENT_VERSION) return
  checking = true
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return
    const data = await res.json()
    if (data?.version && String(data.version) !== String(CURRENT_VERSION)) {
      forceReload(data.version)
    } else {
      sessionStorage.removeItem('kg_reload_version')
    }
  } catch {
    // 离线或请求失败时跳过
  } finally {
    checking = false
  }
}

export function initVersionCheck() {
  if (!import.meta.env.PROD || !CURRENT_VERSION) return
  setInterval(() => {
    if (!document.hidden) checkVersion()
  }, 60 * 1000)
  setTimeout(checkVersion, 5000)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkVersion()
  })
  window.addEventListener('focus', checkVersion)
  window.addEventListener('online', checkVersion)
}
