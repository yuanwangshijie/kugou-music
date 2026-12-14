import { reactive } from 'vue'

export const installState = reactive({
  available: false,
  prompt: null,
})

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    installState.prompt = event
    installState.available = true
  })

  window.addEventListener('appinstalled', () => {
    installState.available = false
    installState.prompt = null
  })
}

export async function installApp() {
  if (!installState.prompt) return false
  installState.prompt.prompt()
  const { outcome } = await installState.prompt.userChoice
  installState.prompt = null
  installState.available = false
  return outcome === 'accepted'
}
