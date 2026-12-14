// iOS PWA 首次进入时 100dvh / fixed 定位可能计算滞后导致底部悬空，用 visualViewport 高度驱动 #app 尺寸
let timer = null

function applyHeight() {
  const vv = window.visualViewport
  const height = Math.round((vv ? vv.height : window.innerHeight) || 0)
  if (height > 0) {
    document.documentElement.style.setProperty('--app-height', `${height}px`)
  }
}

export function initViewport() {
  applyHeight()
  requestAnimationFrame(applyHeight)
  setTimeout(applyHeight, 60)
  setTimeout(applyHeight, 300)
  setTimeout(applyHeight, 800)

  window.addEventListener('resize', applyHeight)
  window.addEventListener('orientationchange', () => setTimeout(applyHeight, 200))
  window.addEventListener('pageshow', applyHeight)
  window.addEventListener('focus', applyHeight)
  window.addEventListener('touchend', applyHeight, { passive: true })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) applyHeight()
  })
  const vv = window.visualViewport
  if (vv) {
    vv.addEventListener('resize', applyHeight)
    vv.addEventListener('scroll', applyHeight)
  }

  // 首次进入后几秒内持续校正，避免 iOS 初始视口高度滞后
  let ticks = 0
  clearInterval(timer)
  timer = setInterval(() => {
    applyHeight()
    ticks += 1
    if (ticks >= 8) clearInterval(timer)
  }, 500)
}
