<script setup>
import { useRoute, useRouter } from 'vue-router'
import { player } from '../play'
import { fixImg } from '../utils'

const route = useRoute()
const router = useRouter()
const tabs = [
  { path: '/', label: '发现' },
  { path: '/mine', label: '我的' },
]

function openPlayer() {
  if (player.current) router.push('/player')
}
</script>

<template>
  <nav class="tabbar">
    <router-link
      v-for="tab in tabs"
      :key="tab.path"
      :to="tab.path"
      :class="{ active: route.path === tab.path }"
    >
      <svg v-if="tab.path === '/'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <circle cx="12" cy="12" r="9" />
        <path d="M15.5 8.5 13 13l-4.5 2.5L11 11z" />
      </svg>
      <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <circle cx="12" cy="8" r="3.6" />
        <path d="M4.5 20c.6-3.7 3.7-6 7.5-6s6.9 2.3 7.5 6" stroke-linecap="round" />
      </svg>
      <span>{{ tab.label }}</span>
    </router-link>

    <button class="tab-center" aria-label="正在播放" @click="openPlayer">
      <img
        v-if="player.current?.cover"
        :src="fixImg(player.current.cover)"
        :class="{ spin: player.playing }"
        alt=""
      />
      <span v-else class="tab-center-fallback">♪</span>
    </button>
  </nav>
</template>
