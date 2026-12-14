import { reactive } from 'vue'
import { api, ensureDevice } from './api'
import { cacheSong, getOffline } from './offline'
import { showToast } from './toast'

const audio = new Audio()
audio.preload = 'auto'

export const player = reactive({
  queue: [],
  index: -1,
  playing: false,
  loading: false,
  currentTime: 0,
  duration: 0,
  lyric: [],
  lyricIndex: -1,
  mode: 'list',
  get current() {
    return this.queue[this.index] || null
  },
})

let seq = 0
let resumeTime = 0
let lastSave = 0

const STATE_KEY = 'kg_player'

function saveState() {
  const song = player.current
  if (!song?.hash) return
  try {
    localStorage.setItem(
      STATE_KEY,
      JSON.stringify({
        song,
        queue: player.queue,
        index: player.index,
        mode: player.mode,
        time: audio.currentTime || player.currentTime || 0,
      })
    )
  } catch {
    // 存储失败不影响播放
  }
}

function restoreState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STATE_KEY) || 'null')
    if (!saved?.song?.hash || !Array.isArray(saved.queue) || !saved.queue.length) return
    player.queue = saved.queue
    player.index = Number.isInteger(saved.index) ? saved.index : 0
    player.mode = MODES.includes(saved.mode) ? saved.mode : 'list'
    player.currentTime = Number(saved.time) || 0
    player.duration = (saved.song.duration || 0) / 1000
    resumeTime = player.currentTime
  } catch {
    // 恢复失败时从空状态开始
  }
}

function syncLyric() {
  const lines = player.lyric
  let index = -1
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].time <= audio.currentTime + 0.2) index = i
    else break
  }
  player.lyricIndex = index
}

audio.addEventListener('play', () => {
  player.playing = true
})
audio.addEventListener('pause', () => {
  player.playing = false
})
audio.addEventListener('timeupdate', () => {
  player.currentTime = audio.currentTime || 0
  syncLyric()
  if (Date.now() - lastSave > 2000) {
    lastSave = Date.now()
    saveState()
  }
})
audio.addEventListener('loadedmetadata', () => {
  player.duration = audio.duration || 0
})
audio.addEventListener('ended', () => {
  if (player.mode === 'single') {
    audio.currentTime = 0
    audio.play().catch(() => {})
  } else {
    next()
  }
})

function addHistory(song) {
  if (!song?.hash) return
  const list = getHistory().filter((s) => s.hash !== song.hash)
  list.unshift(song)
  localStorage.setItem('kg_history', JSON.stringify(list.slice(0, 50)))
}

async function loadLyric(song, token) {
  try {
    const lines = await api.lyric(song)
    if (token === seq) {
      player.lyric = lines
      syncLyric()
    }
  } catch {
    // 歌词失败不影响播放
  }
}

async function load(index, autoplay = true) {
  if (index < 0 || index >= player.queue.length) return
  player.index = index
  const song = player.current
  const token = ++seq
  player.loading = true
  player.lyric = []
  player.lyricIndex = -1
  player.currentTime = 0
  player.duration = (song.duration || 0) / 1000

  try {
    let url = ''
    const offline = await getOffline(song.hash)
    if (offline) {
      url = offline.url
      player.lyric = offline.lyric
      syncLyric()
    } else {
      await ensureDevice()
      url = await api.songUrl(song)
    }
    if (token !== seq) return
    if (!url) throw new Error('该歌曲暂无播放地址')
    // HTTPS 页面不能直接播放 http 音频，统一走同源 /media 代理
    const playUrl =
      !offline && url.startsWith('http://') ? `/media/?url=${encodeURIComponent(url)}` : url
    audio.src = playUrl
    if (!offline && url) cacheSong(song, { url, silent: true }).catch(() => {})
    if (resumeTime > 0) {
      const target = resumeTime
      resumeTime = 0
      audio.addEventListener(
        'loadedmetadata',
        () => {
          audio.currentTime = target
        },
        { once: true }
      )
    }
    if (autoplay) {
      audio.play().catch((error) => {
        if (error?.name === 'NotAllowedError') showToast('点击播放按钮开始播放')
      })
    }
    addHistory(song)
    if (!player.lyric.length) loadLyric(song, token)
    saveState()
  } catch (error) {
    if (token === seq) {
      player.playing = false
      const offline =
        error.offline || (typeof navigator !== 'undefined' && navigator.onLine === false)
      showToast(offline ? '离线模式无法播放该歌曲，请联网后缓存' : error.message || '播放失败')
    }
  } finally {
    if (token === seq) player.loading = false
  }
}

export function playList(songs, index = 0) {
  if (!songs?.length) return
  player.queue = songs.map((s) => ({ ...s }))
  load(Math.min(Math.max(index, 0), songs.length - 1))
}

export function playSong(song) {
  playList([song], 0)
}

export function toggle() {
  if (!player.current) return
  if (!audio.src) {
    load(player.index, true)
    return
  }
  if (audio.paused) audio.play().catch(() => {})
  else audio.pause()
}

function randomIndex() {
  if (player.queue.length <= 1) return player.index
  let index = player.index
  while (index === player.index) index = Math.floor(Math.random() * player.queue.length)
  return index
}

export function next() {
  if (!player.queue.length) return
  load(player.mode === 'shuffle' ? randomIndex() : (player.index + 1) % player.queue.length)
}

export function prev() {
  if (!player.queue.length) return
  load(
    player.mode === 'shuffle'
      ? randomIndex()
      : (player.index - 1 + player.queue.length) % player.queue.length
  )
}

export function seek(seconds) {
  if (!Number.isFinite(seconds)) return
  audio.currentTime = seconds
  player.currentTime = seconds
  saveState()
}

const MODES = ['list', 'single', 'shuffle']
const MODE_LABELS = { list: '列表循环', single: '单曲循环', shuffle: '随机播放' }

export function toggleMode() {
  player.mode = MODES[(MODES.indexOf(player.mode) + 1) % MODES.length]
  showToast(MODE_LABELS[player.mode])
  saveState()
}

export function getHistory() {
  try {
    return JSON.parse(localStorage.getItem('kg_history') || '[]')
  } catch {
    return []
  }
}

export function clearHistory() {
  localStorage.removeItem('kg_history')
}

restoreState()
