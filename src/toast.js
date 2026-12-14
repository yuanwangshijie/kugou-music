import { reactive } from 'vue'

export const toastState = reactive({ msg: '', visible: false })
let timer

export function showToast(msg) {
  toastState.msg = msg
  toastState.visible = true
  clearTimeout(timer)
  timer = setTimeout(() => {
    toastState.visible = false
  }, 2200)
}
