<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { api, auth, QUALITIES, setQuality, settings } from '../api'
import { isLiked, toggleLike } from '../likes'
import { cacheSong, isCached, isCaching } from '../offline'
import {
  clearQueue,
  cycleRate,
  moveInQueue,
  next,
  player,
  playAt,
  prev,
  removeFromQueue,
  seek,
  setSleep,
  sleep,
  toggle,
  toggleMode,
} from '../play'
import { showToast } from '../toast'
import { fixImg, fmtDuration } from '../utils'

const router = useRouter()
const lyricBox = ref(null)
const playerEl = ref(null)
let dragStart = null
let dragging = false
let dragDelta = 0
let dragTimer = null

function onTouchStart(event) {
  if (event.touches.length !== 1) return
  const target = event.target
  if (
    target &&
    target.closest &&
    target.closest('.lyrics, .progress-wrap, .controls, .bottom-actions, .comment-mask, button, input')
  ) {
    dragStart = null
    return
  }
  const touch = event.touches[0]
  dragStart = { x: touch.clientX, y: touch.clientY, time: Date.now() }
  dragging = false
  dragDelta = 0
}

function onTouchMove(event) {
  if (!dragStart) return
  const touch = event.touches[0]
  const dy = touch.clientY - dragStart.y
  const dx = touch.clientX - dragStart.x
  if (!dragging) {
    if (dy > 8 && Math.abs(dy) > Math.abs(dx)) dragging = true
    else if (Math.abs(dx) > 10) {
      dragStart = null
      return
    } else return
  }
  if (event.cancelable) event.preventDefault()
  dragDelta = Math.max(0, dy)
  const el = playerEl.value
  if (el) {
    el.style.transition = 'none'
    el.style.transform = `translateY(${dragDelta * 0.92}px)`
    el.style.borderRadius = `${Math.min(22, dragDelta * 0.08)}px ${Math.min(22, dragDelta * 0.08)}px 0 0`
  }
}

function settleDrag(close) {
  const el = playerEl.value
  if (!el) return
  el.style.transition = 'transform 0.2s cubic-bezier(0.32, 0.72, 0, 1), border-radius 0.2s ease'
  clearTimeout(dragTimer)
  if (close) {
    el.style.transform = 'translateY(100%)'
    el.style.borderRadius = '22px 22px 0 0'
    dragTimer = setTimeout(() => {
      if (window.history.length > 1) router.back()
      else router.push('/')
    }, 200)
  } else {
    el.style.transform = 'translateY(0)'
    el.style.borderRadius = '0'
    dragTimer = setTimeout(() => {
      if (el && !dragging) el.style.transition = ''
    }, 220)
  }
}

function onTouchEnd() {
  if (!dragging) {
    dragStart = null
    return
  }
  const elapsed = Math.max(1, Date.now() - (dragStart?.time || Date.now()))
  const velocity = dragDelta / elapsed
  const close = dragDelta > 140 || (dragDelta > 90 && velocity > 0.55)
  dragging = false
  dragStart = null
  dragDelta = 0
  settleDrag(close)
}

function onTouchCancel() {
  if (!dragging) {
    dragStart = null
    return
  }
  dragging = false
  dragStart = null
  dragDelta = 0
  settleDrag(false)
}

onMounted(() => {
  document.body.style.overflow = 'hidden'
})

onUnmounted(() => {
  document.body.style.overflow = ''
  clearTimeout(dragTimer)
})

const progress = computed(() =>
  player.duration ? Math.min((player.currentTime / player.duration) * 100, 100) : 0
)
const currentText = computed(() => fmtDuration((player.currentTime || 0) * 1000))
const durationText = computed(() => fmtDuration((player.duration || 0) * 1000))
const modeLabel = computed(
  () => ({ list: '列表循环', single: '单曲循环', shuffle: '随机播放' }[player.mode] || '播放模式')
)
const cached = computed(() => (player.current ? isCached(player.current.hash) : false))
const caching = computed(() => (player.current ? isCaching(player.current.hash) : false))
const liked = computed(() => (player.current ? isLiked(player.current.hash) : false))
const qualityShort = computed(() =>
  settings.quality === 'flac' ? 'SQ' : String(settings.quality || 128)
)
const commentText = ref('')
const commentSending = ref(false)
const queueOpen = ref(false)
const sleepOpen = ref(false)
const dragIndex = ref(-1)
let queueDrag = null

function startQueueDrag(index, event) {
  const row = event.currentTarget.closest('.queue-item')
  queueDrag = { index, startY: event.touches[0].clientY, height: row?.offsetHeight || 44 }
  dragIndex.value = index
}

function endQueueDrag(event) {
  if (!queueDrag) return
  const delta = event.changedTouches[0].clientY - queueDrag.startY
  const offset = Math.round(delta / queueDrag.height)
  const from = queueDrag.index
  const to = Math.max(0, Math.min(player.queue.length - 1, from + offset))
  queueDrag = null
  dragIndex.value = -1
  if (to !== from) moveInQueue(from, to)
}

function cancelQueueDrag() {
  queueDrag = null
  dragIndex.value = -1
}
const sleepLeft = computed(() => {
  if (!sleep.until) return 0
  return Math.max(1, Math.round((sleep.until - sleep.now) / 60000))
})

function cycleQuality() {
  const index = QUALITIES.findIndex((item) => item.value === settings.quality)
  const item = QUALITIES[(index + 1) % QUALITIES.length]
  setQuality(item.value)
  showToast(`已切换为${item.label}音质（下一首生效）`)
}

async function submitComment() {
  const content = commentText.value.trim()
  if (!content || commentSending.value || !player.current) return
  if (!auth.token || !auth.userid) {
    showToast('请先登录')
    return
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    showToast('离线状态无法评论')
    return
  }
  commentSending.value = true
  try {
    await api.sendComment(player.current, content)
    commentText.value = ''
    showToast('评论已发送')
    comments.value = []
    commentPage.value = 1
    await loadComments()
  } catch (error) {
    showToast(error.message)
  } finally {
    commentSending.value = false
  }
}

function toggleCache() {
  if (!player.current) return
  if (cached.value) {
    showToast('已缓存到本地')
    return
  }
  if (caching.value) {
    showToast('正在缓存中…')
    return
  }
  cacheSong(player.current)
}

async function scrollActiveLyric() {
  if (player.lyricIndex < 0 || !lyricBox.value) return
  await nextTick()
  const box = lyricBox.value
  const el = box.querySelector('.active')
  if (!el) return
  const boxRect = box.getBoundingClientRect()
  const elRect = el.getBoundingClientRect()
  box.scrollTo({
    top: box.scrollTop + elRect.top - boxRect.top - box.clientHeight / 2 + elRect.height / 2,
    behavior: 'smooth',
  })
}

watch(() => player.lyricIndex, scrollActiveLyric)

const fullLyric = ref(false)
let lyricTouch = null
let lyricSuppressUntil = 0

function setFullLyric(value) {
  fullLyric.value = value
  nextTick(scrollActiveLyric)
}

function onLyricTouchStart(event) {
  if (event.touches.length !== 1) return
  const touch = event.touches[0]
  lyricTouch = { x: touch.clientX, y: touch.clientY }
}

function onLyricTouchEnd(event) {
  if (!lyricTouch) return
  const touch = event.changedTouches[0]
  const dx = touch.clientX - lyricTouch.x
  const dy = touch.clientY - lyricTouch.y
  lyricTouch = null
  if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.2) return
  if (dx < 0 && !fullLyric.value) {
    lyricSuppressUntil = Date.now() + 350
    setFullLyric(true)
  } else if (dx > 0 && fullLyric.value) {
    lyricSuppressUntil = Date.now() + 350
    setFullLyric(false)
  }
}

function onLyricBlankClick() {
  if (Date.now() < lyricSuppressUntil) return
  setFullLyric(!fullLyric.value)
}

function onLyricLineClick(line) {
  if (Date.now() < lyricSuppressUntil) return
  if (fullLyric.value) {
    setFullLyric(false)
    return
  }
  seek(line.time)
}

function onSeek(event) {
  seek(Number(event.target.value))
}

function back() {
  router.back()
}

const commentsOpen = ref(false)
const comments = ref([])
const commentPage = ref(1)
const commentLoading = ref(false)
const commentTotal = ref(0)
const repliesMap = ref({})
let commentSeq = 0

async function openComments() {
  commentsOpen.value = true
  comments.value = []
  commentPage.value = 1
  commentTotal.value = 0
  repliesMap.value = {}
  commentSeq += 1
  commentLoading.value = false
  await loadComments()
}

async function loadComments(more = false) {
  if (commentLoading.value) return
  const song = player.current
  if (!song) return
  const targetHash = song.hash
  const targetPage = more ? commentPage.value + 1 : 1
  const seq = ++commentSeq
  commentLoading.value = true
  try {
    const result = await api.musicComments(song, targetPage)
    if (seq !== commentSeq || player.current?.hash !== targetHash) return
    commentPage.value = targetPage
    comments.value = targetPage > 1 ? [...comments.value, ...result.comments] : result.comments
    commentTotal.value = result.total
  } catch (error) {
    if (seq === commentSeq) showToast(error.message)
  } finally {
    if (seq === commentSeq) commentLoading.value = false
  }
}

async function toggleReplies(comment) {
  const state = repliesMap.value[comment.id]
  if (state?.loaded) {
    repliesMap.value = { ...repliesMap.value, [comment.id]: { ...state, open: !state.open } }
    return
  }
  const targetHash = player.current?.hash
  const song = player.current
  if (!song) return
  repliesMap.value = {
    ...repliesMap.value,
    [comment.id]: { loading: true, loaded: false, open: true, list: [] },
  }
  try {
    const result = await api.commentReplies(song, comment.id)
    if (player.current?.hash !== targetHash) return
    repliesMap.value = {
      ...repliesMap.value,
      [comment.id]: { loading: false, loaded: true, open: true, list: result.replies },
    }
  } catch (error) {
    showToast(error.message)
    repliesMap.value = {
      ...repliesMap.value,
      [comment.id]: { loading: false, loaded: false, open: false, list: [] },
    }
  }
}
</script>

<template>
  <div
    v-if="player.current"
    ref="playerEl"
    class="player"
    :class="{ 'lyric-full': fullLyric }"
    @touchstart="onTouchStart"
    @touchmove="onTouchMove"
    @touchend="onTouchEnd"
    @touchcancel="onTouchCancel"
  >
    <div
      class="player-bg"
      :style="{ backgroundImage: player.current.cover ? `url(${fixImg(player.current.cover)})` : 'none' }"
    ></div>
    <div class="player-mask"></div>

    <header class="player-top">
      <button class="icon-btn" aria-label="返回" @click="back">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="m6 9 6 6 6-6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <span class="player-top-title">正在播放</span>
      <button class="icon-btn" aria-label="播放队列" @click="queueOpen = true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <path d="M4 6h16M4 12h16M4 18h10" stroke-linecap="round" />
        </svg>
      </button>
    </header>
    <div class="drag-handle" aria-hidden="true"></div>

    <div class="art-wrap">
      <div
        class="art"
        :class="{ paused: !player.playing }"
        role="button"
        aria-label="全屏歌词"
        @click="setFullLyric(true)"
      >
        <img v-if="player.current.cover" :src="fixImg(player.current.cover)" alt="" />
        <div v-else class="art-fallback">♪</div>
      </div>
    </div>

    <div class="song-title" @click="setFullLyric(true)">{{ player.current.name }}</div>
    <div class="song-sub" @click="setFullLyric(true)">
      {{ player.current.singer }}<template v-if="player.current.album"> · {{ player.current.album }}</template>
    </div>

    <div
      ref="lyricBox"
      class="lyrics"
      @click.self="onLyricBlankClick"
      @touchstart.passive="onLyricTouchStart"
      @touchend="onLyricTouchEnd"
    >
      <p v-if="!player.lyric.length" class="lyric-empty">暂无歌词</p>
      <p
        v-for="(line, i) in player.lyric"
        :key="i"
        class="lyric-line"
        :class="{ active: i === player.lyricIndex }"
        @click="onLyricLineClick(line)"
      >
        {{ line.text }}
      </p>
    </div>

    <p v-if="fullLyric" class="lyric-full-hint">点击任意处或右滑返回</p>

    <div class="progress-wrap">
      <input
        class="progress"
        type="range"
        min="0"
        :max="player.duration || 0"
        step="0.1"
        :value="player.currentTime"
        :style="{ '--p': progress + '%' }"
        @input="onSeek"
      />
      <div class="time-row"><span>{{ currentText }}</span><span>{{ durationText }}</span></div>
    </div>

    <div class="controls">
      <button class="ctrl" aria-label="上一首" @click="prev">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
          <path d="M18 5.5v13l-9-6.5zM6 5h2v14H6z" />
        </svg>
      </button>
      <button class="play-btn" :aria-label="player.playing ? '暂停' : '播放'" @click="toggle">
        <svg v-if="player.playing" width="30" height="30" viewBox="0 0 24 24" fill="currentColor">
          <rect x="6" y="5" width="4" height="14" rx="1" />
          <rect x="14" y="5" width="4" height="14" rx="1" />
        </svg>
        <svg v-else width="30" height="30" viewBox="0 0 24 24" fill="currentColor">
          <path d="M8 5.5v13l11-6.5z" />
        </svg>
      </button>
      <button class="ctrl" aria-label="下一首" @click="next">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
          <path d="M6 5.5v13l9-6.5zM17 5h2v14h-2z" />
        </svg>
      </button>
    </div>

    <div class="bottom-row">
      <button :aria-label="modeLabel" @click="toggleMode">
        <svg v-if="player.mode === 'list'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <path d="M17 3l3 3-3 3" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M4 11V9a3 3 0 0 1 3-3h13" stroke-linecap="round" />
          <path d="M7 21l-3-3 3-3" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M20 13v2a3 3 0 0 1-3 3H4" stroke-linecap="round" />
        </svg>
        <svg v-else-if="player.mode === 'single'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <path d="M17 3l3 3-3 3" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M4 11V9a3 3 0 0 1 3-3h13" stroke-linecap="round" />
          <path d="M7 21l-3-3 3-3" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M20 13v2a3 3 0 0 1-3 3H4" stroke-linecap="round" />
          <path d="M11 9.5 12 9v6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <path d="M4 7h3l10 10h3" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M4 17h3L17 7h3" stroke-linecap="round" stroke-linejoin="round" />
          <path d="m18 4 3 3-3 3" stroke-linecap="round" stroke-linejoin="round" />
          <path d="m18 14 3 3-3 3" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <div class="bottom-actions">
        <button
          :class="{ liked }"
          :aria-label="liked ? '取消喜欢' : '喜欢'"
          @click="toggleLike(player.current)"
        >
          <svg viewBox="0 0 24 24" :fill="liked ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.8">
            <path d="M12 20.3 4.6 13a4.7 4.7 0 0 1 6.6-6.7l.8.8.8-.8A4.7 4.7 0 1 1 19.4 13z" />
          </svg>
        </button>
        <button aria-label="评论" @click="openComments">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z" stroke-linejoin="round" />
          </svg>
        </button>
        <button :aria-label="cached ? '已缓存' : '缓存到本地'" @click="toggleCache">
          <svg v-if="cached" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <circle cx="12" cy="12" r="8.5" />
            <path d="m8.5 12.2 2.4 2.4 4.6-4.8" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M12 4v10m0 0-4-4m4 4 4-4M5 19h14" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
        <button :aria-label="`音质：${qualityShort}`" @click="cycleQuality">
          <span class="quality-short">{{ qualityShort }}</span>
        </button>
        <button :aria-label="`播放速度 ${player.rate}x`" @click="cycleRate">
          <span class="quality-short">{{ player.rate }}x</span>
        </button>
        <button :class="{ active: sleepLeft > 0 }" aria-label="睡眠定时器" @click="sleepOpen = true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <circle cx="12" cy="12" r="8.5" />
            <path d="M12 7.5V12l3 2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>
    </div>

    <transition name="sheet" :duration="240">
      <div v-if="commentsOpen" class="comment-mask" @click.self="commentsOpen = false">
      <div class="comment-sheet">
        <div class="sheet-head">
          <span>评论{{ commentTotal ? ` ${commentTotal}` : '' }}</span>
          <button @click="commentsOpen = false">关闭</button>
        </div>
        <div class="sheet-body">
          <div v-if="commentLoading && !comments.length" class="loading">加载中…</div>
          <div v-else-if="!comments.length" class="empty">暂无评论</div>
          <div v-for="item in comments" :key="item.id" class="comment-item">
            <img v-if="item.pic" class="comment-avatar" :src="fixImg(item.pic, 60)" alt="" />
            <div v-else class="comment-avatar comment-avatar-fallback">♪</div>
            <div class="comment-main">
              <div class="comment-meta">{{ item.user }} · {{ item.time }}</div>
              <div class="comment-text">{{ item.content }}</div>
              <div class="comment-foot">
                <span class="comment-like">
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 20.3 4.6 13a4.7 4.7 0 0 1 6.6-6.7l.8.8.8-.8A4.7 4.7 0 1 1 19.4 13z" />
                  </svg>
                  {{ item.likes }}
                </span>
                <button v-if="item.replyCount" class="reply-toggle" @click="toggleReplies(item)">
                  {{ repliesMap[item.id]?.open ? '收起回复' : `展开 ${item.replyCount} 条回复` }}
                </button>
              </div>
              <div v-if="repliesMap[item.id]?.open" class="reply-list">
                <div v-if="repliesMap[item.id].loading" class="reply-loading">加载中…</div>
                <div
                  v-for="(reply, i) in repliesMap[item.id].list"
                  :key="reply.id || i"
                  class="reply-item"
                >
                  <span class="reply-user">{{ reply.user }}：</span>{{ reply.content }}
                  <span class="reply-like">♥ {{ reply.likes }}</span>
                </div>
              </div>
            </div>
          </div>
          <button
            v-if="comments.length && comments.length < commentTotal"
            class="load-more"
            :disabled="commentLoading"
            @click="loadComments(true)"
          >
            {{ commentLoading ? '加载中…' : '加载更多' }}
          </button>
        </div>

        <div class="comment-input-row">
          <input
            v-model="commentText"
            type="text"
            maxlength="200"
            placeholder="写评论…"
            @keyup.enter="submitComment"
          />
          <button :disabled="commentSending || !commentText.trim()" @click="submitComment">
            {{ commentSending ? '发送中…' : '发送' }}
          </button>
        </div>
      </div>
    </div>
    </transition>

    <transition name="sheet" :duration="240">
      <div v-if="queueOpen" class="comment-mask" @click.self="queueOpen = false">
        <div class="comment-sheet">
          <div class="sheet-head">
            <span>播放队列 {{ player.queue.length }}</span>
            <button @click="queueOpen = false">关闭</button>
          </div>
          <div class="sheet-body">
            <div
              v-for="(item, i) in player.queue"
              :key="item.hash + i"
              class="queue-item"
              :class="{ active: i === player.index, dragging: dragIndex === i }"
              @click="playAt(i); queueOpen = false"
            >
              <span
                class="queue-drag"
                aria-hidden="true"
                @touchstart.passive="startQueueDrag(i, $event)"
                @touchend="endQueueDrag"
                @touchcancel="cancelQueueDrag"
              >⋮⋮</span>
              <span class="queue-index">{{ i === player.index && player.playing ? '♪' : i + 1 }}</span>
              <span class="queue-name">{{ item.name }}<small> · {{ item.singer }}</small></span>
              <button class="queue-del" aria-label="从队列移除" @click.stop="removeFromQueue(i)">×</button>
            </div>
            <div v-if="!player.queue.length" class="empty">队列为空</div>
            <button v-if="player.queue.length" class="queue-clear" @click="clearQueue(); queueOpen = false">
              清空队列
            </button>
          </div>
        </div>
      </div>
    </transition>

    <transition name="sheet" :duration="240">
      <div v-if="sleepOpen" class="comment-mask" @click.self="sleepOpen = false">
        <div class="comment-sheet">
          <div class="sheet-head">
            <span>睡眠定时器</span>
            <button @click="sleepOpen = false">关闭</button>
          </div>
          <div class="sheet-body">
            <p v-if="sleepLeft" class="sleep-left">剩余约 {{ sleepLeft }} 分钟</p>
            <button
              v-for="m in [15, 30, 60, 90]"
              :key="m"
              class="sleep-option"
              @click="setSleep(m); sleepOpen = false"
            >
              {{ m }} 分钟后停止
            </button>
            <button v-if="sleepLeft" class="sleep-option" @click="setSleep(0); sleepOpen = false">
              关闭定时
            </button>
          </div>
        </div>
      </div>
    </transition>
  </div>

  <div v-else class="page full">
    <div class="back-bar">
      <button class="icon-btn" aria-label="返回" @click="back">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="m15 5-7 7 7 7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <h2>正在播放</h2>
    </div>
    <div class="empty">还没有播放中的歌曲</div>
  </div>
</template>

<style scoped>
.sheet-enter-active .comment-sheet,
.sheet-leave-active .comment-sheet {
  transition: transform 0.22s cubic-bezier(0.32, 0.72, 0, 1);
}

.sheet-enter-from .comment-sheet,
.sheet-leave-to .comment-sheet {
  transform: translateY(100%);
}

html[data-theme='light'] .player-bg {
  opacity: 0.22;
}

html[data-theme='light'] .player-mask {
  background: linear-gradient(
    180deg,
    rgba(245, 247, 251, 0.4),
    rgba(245, 247, 251, 0.93) 62%,
    #f5f7fb
  );
}

html[data-theme='light'] .progress {
  background: linear-gradient(
    to right,
    var(--primary) var(--p, 0%),
    rgba(15, 23, 42, 0.14) var(--p, 0%)
  );
}

html[data-theme='light'] .progress::-webkit-slider-thumb {
  background: var(--primary);
}

html[data-theme='light'] .progress::-moz-range-thumb {
  background: var(--primary);
}

html[data-theme='light'] .play-btn {
  background: var(--primary);
  color: #fff;
  box-shadow: 0 10px 30px rgba(59, 124, 255, 0.35);
}

html[data-theme='light'] .ctrl:active {
  background: rgba(15, 23, 42, 0.06);
}

html[data-theme='light'] .art {
  box-shadow: 0 20px 60px rgba(15, 23, 42, 0.18);
}

.player {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: calc(14px + env(safe-area-inset-top)) 22px calc(16px + env(safe-area-inset-bottom));
  overflow: hidden;
  animation: player-in 0.22s cubic-bezier(0.32, 0.72, 0, 1);
}

@keyframes player-in {
  from {
    transform: translateY(100%);
  }
  to {
    transform: translateY(0);
  }
}

.player-bg {
  position: absolute;
  inset: -40px;
  background-size: cover;
  background-position: center;
  filter: blur(60px);
  opacity: 0.4;
  transform: scale(1.15);
}

.player-mask {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(12, 13, 18, 0.35), rgba(12, 13, 18, 0.92) 62%, #0c0d12);
}

.player-top,
.art-wrap,
.song-title,
.song-sub,
.lyrics,
.progress-wrap,
.controls,
.bottom-row {
  position: relative;
  z-index: 1;
}

.player-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.drag-handle {
  position: relative;
  z-index: 1;
  width: 40px;
  height: 5px;
  border-radius: 999px;
  margin: 4px auto 2px;
  background: var(--glass-border);
  flex: none;
}

.player-top-title {
  color: var(--text-2);
  font-size: 12px;
  letter-spacing: 1px;
}

.top-spacer {
  width: 38px;
  flex: none;
}

.art-wrap {
  display: flex;
  justify-content: center;
  margin-top: 26px;
}

.art {
  width: min(62vw, 280px);
  height: min(62vw, 280px);
  border-radius: 50%;
  overflow: hidden;
  background: var(--card-2);
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.55);
  animation: spin 26s linear infinite;
}

.art.paused {
  animation-play-state: paused;
}

.art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.art-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: var(--text-3);
  font-size: 46px;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.song-title {
  margin-top: 26px;
  text-align: center;
  font-size: 20px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.song-sub {
  margin-top: 6px;
  text-align: center;
  color: var(--text-3);
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.lyrics {
  flex: 1;
  min-height: 0;
  margin-top: 20px;
  overflow-y: auto;
  overscroll-behavior: contain;
  text-align: center;
  scrollbar-width: none;
  mask-image: linear-gradient(180deg, transparent, #000 16%, #000 84%, transparent);
}

.lyrics::-webkit-scrollbar {
  display: none;
}

.player.lyric-full {
  padding-bottom: calc(12px + env(safe-area-inset-bottom));
}

.player.lyric-full .player-top,
.player.lyric-full .drag-handle,
.player.lyric-full .art-wrap,
.player.lyric-full .song-title,
.player.lyric-full .song-sub,
.player.lyric-full .progress-wrap,
.player.lyric-full .controls,
.player.lyric-full .bottom-actions {
  display: none;
}

.player.lyric-full .lyrics {
  margin-top: calc(16px + env(safe-area-inset-top));
  mask-image: none;
  -webkit-mask-image: none;
}

.player.lyric-full .lyric-line {
  padding: 9px 0;
  font-size: 18px;
}

.player.lyric-full .lyric-line.active {
  font-size: 21px;
  transform: none;
}

.player.lyric-full .lyric-empty {
  font-size: 15px;
}

.lyric-full-hint {
  position: relative;
  z-index: 1;
  margin: 6px 0 0;
  text-align: center;
  color: var(--text-3);
  font-size: 11px;
  pointer-events: none;
}

.lyric-line {
  margin: 0;
  padding: 7px 0;
  color: var(--text-3);
  font-size: 14px;
  line-height: 1.5;
  transition: color 0.2s, transform 0.2s;
}

.lyric-line.active {
  color: var(--text);
  font-size: 16px;
  font-weight: 600;
  transform: scale(1.02);
}

.lyric-empty {
  margin-top: 30px;
  color: var(--text-3);
  font-size: 13px;
}

.progress-wrap {
  margin-top: 14px;
}

.progress {
  width: 100%;
  height: 4px;
  margin: 0;
  appearance: none;
  border-radius: 2px;
  outline: none;
  background: linear-gradient(
    to right,
    var(--primary) var(--p, 0%),
    rgba(255, 255, 255, 0.16) var(--p, 0%)
  );
}

.progress::-webkit-slider-thumb {
  appearance: none;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 8px rgba(0, 0, 0, 0.4);
}

.progress::-moz-range-thumb {
  width: 12px;
  height: 12px;
  border: 0;
  border-radius: 50%;
  background: #fff;
}

.time-row {
  display: flex;
  justify-content: space-between;
  margin-top: 8px;
  color: var(--text-3);
  font-size: 11px;
}

.controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 34px;
  margin-top: 20px;
}

.ctrl {
  width: 48px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: var(--text-2);
}

.ctrl:active {
  background: rgba(255, 255, 255, 0.06);
}

.play-btn {
  width: 66px;
  height: 66px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: #fff;
  color: #12141b;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
}

.play-btn:active {
  transform: scale(0.95);
}

.bottom-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 12px;
}

.bottom-row button {
  width: 38px;
  height: 38px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: var(--text-2);
}

.bottom-row button:active {
  background: rgba(255, 255, 255, 0.06);
}

.bottom-row svg {
  width: 20px;
  height: 20px;
}

.bottom-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.bottom-actions button.liked {
  color: #ff5f7e;
}

.quality-short {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: -0.3px;
}

.bottom-actions button.active {
  color: var(--primary);
}

.queue-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 0;
  border-bottom: 1px solid var(--line);
  color: var(--text-2);
  font-size: 13px;
}

.queue-item.active {
  color: var(--text);
}

.queue-item.dragging {
  opacity: 0.55;
}

.queue-drag {
  width: 22px;
  flex: none;
  text-align: center;
  color: var(--text-3);
  font-size: 14px;
  letter-spacing: -2px;
  touch-action: none;
}

.queue-clear {
  display: block;
  width: 100%;
  margin-top: 10px;
  padding: 12px 0;
  text-align: center;
  color: #ff7a7a;
  font-size: 13px;
}

.queue-index {
  width: 20px;
  flex: none;
  text-align: center;
  color: var(--text-3);
  font-size: 11px;
}

.queue-name {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.queue-name small {
  color: var(--text-3);
  font-size: 11px;
}

.queue-del {
  width: 28px;
  height: 28px;
  flex: none;
  border-radius: 50%;
  color: var(--text-3);
  font-size: 17px;
  line-height: 1;
}

.sleep-left {
  margin: 4px 0 8px;
  text-align: center;
  color: var(--text-3);
  font-size: 12px;
}

.sleep-option {
  display: block;
  width: 100%;
  padding: 14px 0;
  text-align: center;
  border-bottom: 1px solid var(--line);
  color: var(--text);
  font-size: 14px;
}

.comment-input-row {
  display: flex;
  gap: 8px;
  padding: 10px 16px 12px;
  border-top: 1px solid var(--line);
}

.comment-input-row input {
  flex: 1;
  min-width: 0;
  height: 38px;
  padding: 0 12px;
  border: 0;
  outline: none;
  border-radius: 999px;
  background: var(--card);
  color: var(--text);
  font-size: 13px;
}

.comment-input-row input::placeholder {
  color: var(--text-3);
}

.comment-input-row button {
  flex: none;
  height: 38px;
  padding: 0 16px;
  border-radius: 999px;
  background: var(--primary);
  color: #fff;
  font-size: 13px;
}

.comment-input-row button:disabled {
  opacity: 0.5;
}

.comment-mask {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(0, 0, 0, 0.55);
}

.comment-sheet {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 520px;
  max-height: 72dvh;
  background: var(--glass-bg);
  -webkit-backdrop-filter: var(--glass-blur);
  backdrop-filter: var(--glass-blur);
  border: 1px solid var(--glass-border);
  border-bottom: 0;
  border-radius: 28px 28px 0 0;
  padding-bottom: env(safe-area-inset-bottom);
  box-shadow: var(--glass-shadow);
}

.comment-sheet::before {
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
  padding: 22px 16px 16px;
  font-size: 15px;
  font-weight: 600;
  border-bottom: 1px solid var(--line);
}

.sheet-head button {
  color: var(--text-3);
  font-size: 13px;
  font-weight: 400;
}

.sheet-body {
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 6px 16px 16px;
}

.comment-item {
  display: flex;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}

.comment-avatar {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  object-fit: cover;
  flex: none;
  background: var(--card-2);
}

.comment-avatar-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
  font-size: 13px;
}

.comment-main {
  min-width: 0;
}

.comment-meta {
  color: var(--text-3);
  font-size: 11px;
}

.comment-text {
  margin-top: 4px;
  font-size: 13px;
  line-height: 1.5;
  word-break: break-word;
}

.comment-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 6px;
  color: var(--text-3);
  font-size: 11px;
}

.comment-like {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.comment-like svg {
  width: 12px;
  height: 12px;
}

.reply-toggle {
  color: #7fb0ff;
  font-size: 11px;
}

.reply-list {
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--card);
}

.reply-loading {
  color: var(--text-3);
  font-size: 11px;
}

.reply-item {
  padding: 4px 0;
  color: var(--text-2);
  font-size: 12px;
  line-height: 1.6;
  word-break: break-word;
}

.reply-user {
  color: #7fb0ff;
}

.reply-like {
  margin-left: 6px;
  color: var(--text-3);
  font-size: 11px;
}

.load-more {
  display: block;
  width: 100%;
  height: 38px;
  margin-top: 12px;
  border-radius: 999px;
  background: var(--card);
  color: var(--text-2);
  font-size: 12px;
}
</style>
