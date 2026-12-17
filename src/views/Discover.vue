<script setup>
import { onActivated, onDeactivated, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'

defineOptions({ name: 'Discover' })
import { api, ensureDevice, QUALITIES, setAutoCache, setQuality, settings } from '../api'
import AiRecommend from '../components/AiRecommend.vue'
import SongItem from '../components/SongItem.vue'
import { playList } from '../play'
import { showToast } from '../toast'
import { fixImg } from '../utils'

const router = useRouter()
const discover = ref([])
const newSongs = ref([])
const ranks = ref([])
const playlists = ref([])
const loading = ref(true)
const batchLoading = ref(false)
const keyword = ref('')
const qualityOpen = ref(false)
const offline = ref(typeof navigator !== 'undefined' && navigator.onLine === false)
const qualityOptions = QUALITIES
let listScroll = 0

function chooseQuality(item) {
  setQuality(item.value)
  showToast(`已切换为${item.label}音质`)
}

function toggleAutoCache(event) {
  setAutoCache(event.target.checked)
  showToast(settings.autoCache ? '已开启播放时自动缓存' : '已关闭播放时自动缓存')
}

function handleOnline() {
  offline.value = false
}

function handleOffline() {
  offline.value = true
}

onMounted(() => {
  window.addEventListener('online', handleOnline)
  window.addEventListener('offline', handleOffline)
})

onUnmounted(() => {
  window.removeEventListener('online', handleOnline)
  window.removeEventListener('offline', handleOffline)
})

onDeactivated(() => {
  listScroll = document.querySelector('.shell')?.scrollTop || 0
})

onActivated(() => {
  const shell = document.querySelector('.shell')
  if (shell) shell.scrollTop = listScroll
})

function goSearch() {
  const value = keyword.value.trim()
  if (!value) return
  router.push({ path: '/search', query: { keywords: value } })
}

async function loadDiscover() {
  batchLoading.value = true
  try {
    discover.value = await api.homeDiscover(4)
  } catch (error) {
    if (!error.offline) showToast(error.message)
  } finally {
    batchLoading.value = false
  }
}

function openList(type, item) {
  router.push({ path: '/list', query: { type, id: item.id, title: item.title } })
}

onMounted(async () => {
  await ensureDevice()
  const [songsResult, ranksResult, playlistsResult] = await Promise.allSettled([
    api.newSongs(10),
    api.ranks(),
    api.topPlaylists(8),
  ])
  const results = [
    ['新歌速递', songsResult, (v) => (newSongs.value = v)],
    ['排行榜', ranksResult, (v) => (ranks.value = v.slice(0, 6))],
    ['歌单', playlistsResult, (v) => (playlists.value = v.slice(0, 6))],
  ]
  for (const [label, result, apply] of results) {
    if (result.status === 'fulfilled') apply(result.value)
    else if (!result.reason?.offline) {
      showToast(`${label}加载失败：${result.reason?.message || '请稍后重试'}`)
    }
  }
  loading.value = false
  loadDiscover()
})
</script>

<template>
  <div class="page">
    <header class="page-header">
      <div>
        <h1>发现</h1>
        <p>根据你的口味推荐</p>
      </div>
      <button class="quality-btn" aria-label="音质设置" @click="qualityOpen = true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <path d="M4 10v4M8 7v10M12 5v14M16 8v8M20 10v4" stroke-linecap="round" />
        </svg>
      </button>
    </header>

    <div v-if="offline" class="offline-banner">
      <span>当前离线，仅可播放已缓存的歌曲</span>
      <button @click="router.push('/mine')">离线音乐</button>
    </div>

    <form class="search-entry" @submit.prevent="goSearch">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <circle cx="11" cy="11" r="7" />
        <path d="m16.5 16.5 4 4" stroke-linecap="round" />
      </svg>
      <input v-model="keyword" type="search" enterkeyhint="search" placeholder="搜索歌曲、歌手" />
      <button type="submit">搜索</button>
    </form>

    <AiRecommend />

    <template v-if="discover.length">
      <section class="discover-grid">
        <div v-for="(song, i) in discover" :key="song.hash" class="grid-card" @click="playList(discover, i)">
          <img v-if="song.cover" class="grid-cover" :src="fixImg(song.cover)" alt="" />
          <div v-else class="grid-cover grid-cover-fallback">♪</div>
          <div class="grid-name">{{ song.name }}</div>
          <div class="grid-singer">{{ song.singer }}</div>
        </div>
      </section>

      <button class="refresh" :disabled="batchLoading" @click="loadDiscover">
        {{ batchLoading ? '正在换一批…' : '换一批' }}
      </button>
    </template>

    <section v-if="newSongs.length" class="section">
      <div class="section-head">
        <h2>新歌速递</h2>
        <button @click="playList(newSongs)">播放全部</button>
      </div>
      <SongItem
        v-for="(song, i) in newSongs"
        :key="song.hash"
        :song="song"
        :index="i"
        @play="playList(newSongs, i)"
      />
    </section>

    <section v-if="ranks.length" class="section">
      <div class="section-head">
        <h2>排行榜</h2>
      </div>
      <div class="hscroll">
        <div v-for="rank in ranks" :key="rank.id" class="cover-card" @click="openList('rank', rank)">
          <img v-if="rank.cover" class="cover" :src="rank.cover" alt="" loading="lazy" />
          <div v-else class="cover-fallback">榜</div>
          <div class="title">{{ rank.title }}</div>
        </div>
      </div>
    </section>

    <section v-if="playlists.length" class="section">
      <div class="section-head">
        <h2>推荐歌单</h2>
      </div>
      <div class="hscroll">
        <div v-for="item in playlists" :key="item.id" class="cover-card" @click="openList('playlist', item)">
          <img v-if="item.cover" class="cover" :src="item.cover" alt="" loading="lazy" />
          <div v-else class="cover-fallback">歌</div>
          <div class="title">{{ item.title }}</div>
        </div>
      </div>
    </section>

    <div v-if="loading" class="loading">正在加载…</div>

    <transition name="sheet" :duration="240">
      <div v-if="qualityOpen" class="quality-mask" @click.self="qualityOpen = false">
      <div class="quality-sheet">
        <div class="sheet-head">
          <span>音质设置</span>
          <button @click="qualityOpen = false">关闭</button>
        </div>
        <button
          v-for="item in qualityOptions"
          :key="item.value"
          class="quality-option"
          :class="{ active: settings.quality === item.value }"
          @click="chooseQuality(item)"
        >
          <span class="quality-name">{{ item.label }}</span>
          <span class="quality-desc">{{ item.desc }}</span>
          <span v-if="settings.quality === item.value" class="quality-check">✓</span>
        </button>
        <p class="quality-tip">切换后下一首生效；高品和无损需要账号权益，失败时会提示</p>
        <label class="auto-cache-row">
          <span>
            <span class="quality-name">播放时自动缓存</span>
            <span class="quality-desc">默认关闭，开启后会后台下载当前歌曲占用本地存储</span>
          </span>
          <input type="checkbox" :checked="settings.autoCache" @change="toggleAutoCache" />
        </label>
      </div>
    </div>
    </transition>
  </div>
</template>

<style scoped>
.sheet-enter-active .quality-sheet,
.sheet-leave-active .quality-sheet {
  transition: transform 0.22s cubic-bezier(0.32, 0.72, 0, 1);
}

.sheet-enter-from .quality-sheet,
.sheet-leave-to .quality-sheet {
  transform: translateY(100%);
}

.offline-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(255, 180, 60, 0.14);
  color: #ffc46b;
  font-size: 12px;
}

.offline-banner button {
  flex: none;
  padding: 5px 10px;
  border-radius: 999px;
  background: rgba(255, 196, 107, 0.18);
  color: #ffc46b;
  font-size: 11px;
}

.quality-btn {
  display: flex;  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: var(--card);
  color: var(--text-2);
  flex: none;
}

.quality-btn svg {
  width: 18px;
  height: 18px;
}

.quality-mask {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(0, 0, 0, 0.55);
}

.quality-sheet {
  position: relative;
  width: 100%;
  max-width: 520px;
  padding: 0 16px calc(16px + env(safe-area-inset-bottom));
  border: 1px solid var(--glass-border);
  border-bottom: 0;
  border-radius: 28px 28px 0 0;
  background: var(--glass-bg);
  -webkit-backdrop-filter: var(--glass-blur);
  backdrop-filter: var(--glass-blur);
  box-shadow: var(--glass-shadow);
}

.quality-sheet::before {
  content: '';
  position: absolute;
  top: 6px;
  left: 50%;
  translate: -50% 0;
  width: 36px;
  height: 4px;
  border-radius: 999px;
  background: var(--glass-border);
}

.sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 22px 0 16px;
  font-size: 15px;
  font-weight: 600;
  border-bottom: 1px solid var(--line);
}

.sheet-head button {
  color: var(--text-3);
  font-size: 13px;
  font-weight: 400;
}

.quality-option {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 14px 0;
  text-align: left;
  border-bottom: 1px solid var(--line);
  color: var(--text-2);
}

.quality-option.active {
  color: #7fb0ff;
}

.quality-name {
  font-size: 14px;
}

.quality-desc {
  flex: 1;
  color: var(--text-3);
  font-size: 11px;
}

.quality-check {
  font-size: 14px;
}

.quality-tip {
  margin: 14px 0 0;
  color: var(--text-3);
  font-size: 11px;
  line-height: 1.5;
}

.auto-cache-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--card);
}

.auto-cache-row > span {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.auto-cache-row input {
  width: 20px;
  height: 20px;
  flex: none;
  accent-color: var(--primary);
}

.search-entry {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 44px;
  margin-bottom: 14px;
  padding: 0 6px 0 14px;
  border-radius: 999px;
  background: var(--glass-bg);
  -webkit-backdrop-filter: var(--glass-blur);
  backdrop-filter: var(--glass-blur);
  border: 1px solid var(--glass-border);
}

.search-entry svg {
  width: 18px;
  height: 18px;
  color: var(--text-3);
  flex: none;
}

.search-entry input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font-size: 14px;
}

.search-entry input::placeholder {
  color: var(--text-3);
}

.search-entry button {
  height: 32px;
  padding: 0 14px;
  border-radius: 999px;
  background: var(--card-2);
  color: var(--text);
  font-size: 12px;
  flex: none;
}

.discover-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.grid-card {
  padding: 8px;
  border-radius: var(--radius);
  background: var(--card);
}

.grid-card:active {
  background: var(--card-2);
}

.grid-cover {
  width: 100%;
  aspect-ratio: 1;
  border-radius: 12px;
  object-fit: cover;
  background: var(--card-2);
}

.grid-cover-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
  font-size: 28px;
}

.grid-name {
  margin-top: 8px;
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.grid-singer {
  margin-top: 3px;
  color: var(--text-3);
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.refresh {
  display: block;
  width: 100%;
  height: 40px;
  margin-top: 12px;
  border-radius: 999px;
  background: var(--card);
  color: var(--text-2);
  font-size: 13px;
}

.refresh:active {
  background: var(--card-2);
}
</style>
