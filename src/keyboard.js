// iOS PWA 键盘弹出时 fixed 底栏会被顶起且收起后不回落，这里在键盘打开时隐藏底栏并在收起后复位视口
let wasOpen = false
let timer = null

function isKeyboardOpen() {
  const vv = window.visualViewport
  if (!vv) return false
  return vv.height < window.innerHeight - 120
}

function resetViewport() {
  const root = document.documentElement
  if (window.scrollY !== 0) window.scrollTo(0, 0)
  if (root.scrollTop !== 0) root.scrollTop = 0
  if (document.body.scrollTop !== 0) document.body.scrollTop = 0
}

function update() {
  const root = document.documentElement
  if (isKeyboardOpen()) {
    root.classList.add('keyboard-open')
    wasOpen = true
    return
  }
  if (wasOpen || root.classList.contains('keyboard-open')) {
    wasOpen = false
    root.classList.remove('keyboard-open')
    clearTimeout(timer)
    timer = setTimeout(() => {
      resetViewport()
      requestAnimationFrame(resetViewport)
    }, 80)
  }
}

export function initKeyboard() {
  const vv = window.visualViewport
  if (!vv) return
  vv.addEventListener('resize', update)
  vv.addEventListener('scroll', update)
  window.addEventListener('orientationchange', () => setTimeout(update, 200))
  document.addEventListener('focusin', (event) => {
    const el = event.target
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
      clearTimeout(timer)
      timer = setTimeout(update, 300)
    }
  })
  document.addEventListener('focusout', () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      update()
      resetViewport()
    }, 120)
  })
  window.addEventListener('pageshow', resetViewport)
}
