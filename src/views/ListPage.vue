<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '../api'
import SongItem from '../components/SongItem.vue'
import { cacheList, offlineState } from '../offline'
import { playList } from '../play'
import { showToast } from '../toast'

const route = useRoute()
const router = useRouter()
const songs = ref([])
const loading = ref(true)
const title = computed(() => String(route.query.title || '歌单'))

async function loadSongs() {
  loading.value = true
  try {
    songs.value =
      route.query.type === 'rank'
        ? await api.rankSongs(route.query.id)
        : await api.playlistSongs(route.query.id)
  } catch (error) {
    if (!error.offline) showToast(error.message)
  } finally {
    loading.value = false
  }
}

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
      <button class="pill-btn ghost" :disabled="!!offlineState.batch" @click="cacheList(songs)">
        {{
          offlineState.batch
            ? `缓存中 ${offlineState.batch.done}/${offlineState.batch.total}`
            : '全部缓存'
        }}
      </button>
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
