<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '../api'
import SongItem from '../components/SongItem.vue'
import BatchCacheButton from '../components/BatchCacheButton.vue'
import { playList } from '../play'
import { showToast } from '../toast'

const route = useRoute()
const router = useRouter()
const songs = ref([])
const loading = ref(true)
const title = computed(() => String(route.query.title || '歌单'))
let loadSeq = 0
let loadAbort = null

async function loadSongs() {
  if (loadAbort) loadAbort.abort()
  const controller = new AbortController()
  loadAbort = controller
  const seq = ++loadSeq
  loading.value = true
  try {
    const options = { signal: controller.signal }
    const list =
      route.query.type === 'rank'
        ? await api.rankSongs(route.query.id, options)
        : await api.playlistSongs(route.query.id, undefined, options)
    if (seq !== loadSeq) return
    songs.value = list
  } catch (error) {
    if (seq === loadSeq && !error.offline && !error.aborted) showToast(error.message)
  } finally {
    if (loadAbort === controller) loadAbort = null
    if (seq === loadSeq) loading.value = false
  }
}

onBeforeUnmount(() => {
  if (loadAbort) loadAbort.abort()
  loadAbort = null
})

onMounted(loadSongs)

watch(
  () => [route.query.type, route.query.id],
  (next, prev) => {
    if (next[0] !== prev[0] || next[1] !== prev[1]) {
      songs.value = []
      loadSongs()
    }
  }
)
</script>

<template>
  <div class="page">
    <div class="back-bar">
      <button class="icon-btn" aria-label="返回" @click="router.back()">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="m15 5-7 7 7 7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <h2>{{ title }}</h2>
    </div>

    <div v-if="songs.length" class="list-actions">
      <button class="pill-btn" @click="playList(songs)">播放全部</button>
      <BatchCacheButton class="pill-btn ghost" :songs="songs" label="全部缓存" />
    </div>

    <div v-if="loading" class="loading">正在加载…</div>
    <div v-else-if="!songs.length" class="empty">暂无歌曲</div>

    <SongItem
      v-for="(song, i) in songs"
      :key="song.hash"
      :song="song"
      :index="i"
      @play="playList(songs, i)"
    />
  </div>
</template>

<style scoped>
.list-actions {
  display: flex;
  gap: 8px;
  margin: 2px 0 14px;
}

.list-actions .pill-btn {
  flex: 1;
  height: 38px;
  font-size: 13px;
}
</style>
