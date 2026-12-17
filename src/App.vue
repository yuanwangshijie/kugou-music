<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import TabBar from './components/TabBar.vue'
import { auth } from './api'
import { autoDaily } from './services/daily'
import { loadLikes } from './likes'
import { player } from './play'
import { showToast, toastState } from './toast'

const route = useRoute()
const shellRef = ref(null)
const scrollHint = ref('')
const scrollHintType = ref('top')
let hintTimer = null
let scrollRaf = 0
let edge = null
let shellEl = null

async function runDaily() {
  try {
    const result = await autoDaily()
    if (result.status === 'ok') showToast('今日签到和 1 天 VIP 已完成')
    else if (result.status === 'fail') showToast(`自动执行失败：${result.errors.join('；')}`)
  } catch (error) {
    console.error('[daily] autoDaily failed', error)
  }
}

function showScrollHint(type) {
  scrollHintType.value = type
  scrollHint.value = type === 'top' ? '已到顶部' : '到底了'
  clearTimeout(hintTimer)
  hintTimer = setTimeout(() => {
    scrollHint.value = ''
  }, 1500)
}

function handleScroll() {
  if (!shellEl || scrollRaf) return
  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0
    if (!shellEl) return
    const top = shellEl.scrollTop <= 0
    const bottom = shellEl.scrollTop + shellEl.clientHeight >= shellEl.scrollHeight - 2
    const next = top ? 'top' : bottom ? 'bottom' : null
    if (next && next !== edge) showScrollHint(next)
    edge = next
  })
}

onMounted(() => {
  runDaily()
  loadLikes()
  shellEl = shellRef.value
  shellEl?.addEventListener('scroll', handleScroll, { passive: true })
})

onUnmounted(() => {
  shellEl?.removeEventListener('scroll', handleScroll)
  clearTimeout(hintTimer)
  cancelAnimationFrame(scrollRaf)
  scrollRaf = 0
  shellEl = null
})
watch(
  () => auth.token,
  (token) => {
    if (token) {
      runDaily()
      loadLikes()
    } else {
      loadLikes()
    }
  }
)
</script>

<template>
  <div ref="shellRef" class="shell">
    <router-view v-slot="{ Component }">
      <keep-alive :include="['Discover', 'Mine']">
        <component :is="Component" />
      </keep-alive>
    </router-view>
  </div>
  <div v-if="!route.meta.fullscreen" class="bottom-dock">
    <TabBar />
  </div>
  <transition name="hint">
    <div v-if="scrollHint" class="scroll-hint" :class="scrollHintType">{{ scrollHint }}</div>
  </transition>
  <transition name="toast">
    <div v-if="toastState.visible" class="toast">{{ toastState.msg }}</div>
  </transition>
</template>
