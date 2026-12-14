import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import App from './App.vue'
import Discover from './views/Discover.vue'
import Search from './views/Search.vue'
import Mine from './views/Mine.vue'
import ListPage from './views/ListPage.vue'
import Player from './views/Player.vue'
import { initKeyboard } from './keyboard'
import { initOffline } from './offline'
import { initTheme } from './theme'
import { initVersionCheck } from './version'
import { initViewport } from './viewport'
import './style.css'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: Discover },
    { path: '/search', component: Search },
    { path: '/mine', component: Mine },
    { path: '/list', component: ListPage },
    { path: '/player', component: Player, meta: { fullscreen: true } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior: (to, from, savedPosition) => savedPosition || { top: 0 },
})

createApp(App).use(router).mount('#app')

initOffline()
initKeyboard()
initTheme()
initViewport()
initVersionCheck()

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
