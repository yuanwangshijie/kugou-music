<script setup>
import { computed } from 'vue'
import { cacheSong, isCached, isCaching } from '../offline'
import { isLiked, toggleLike } from '../likes'
import { player } from '../play'
import { fixImg, fmtDuration } from '../utils'

const props = defineProps({
  song: { type: Object, required: true },
  index: { type: Number, default: -1 },
})

defineEmits(['play'])

const active = computed(() => player.current?.hash === props.song.hash)
const liked = computed(() => isLiked(props.song.hash))
const cached = computed(() => isCached(props.song.hash))
const caching = computed(() => isCaching(props.song.hash))
</script>

<template>
  <div class="song" :class="{ active }" :data-index="index" @click="$emit('play')">
    <span v-if="index >= 0" class="song-index">{{ active && player.playing ? '♪' : index + 1 }}</span>
    <img v-if="song.cover" class="song-cover" :src="fixImg(song.cover)" alt="" loading="lazy" />
    <div v-else class="song-cover song-cover-fallback">♪</div>
    <div class="song-info">
      <div class="song-name">{{ song.name }}</div>
      <div class="song-singer">{{ song.singer }}<template v-if="song.album"> · {{ song.album }}</template></div>
    </div>
    <span class="song-duration">{{ fmtDuration(song.duration) }}</span>
    <div class="song-actions">
      <button
        class="song-action"
        :class="{ liked }"
        :aria-label="liked ? '取消喜欢' : '喜欢'"
        @click.stop="toggleLike(song)"
      >
        <svg viewBox="0 0 24 24" :fill="liked ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.8">
          <path d="M12 20.3 4.6 13a4.7 4.7 0 0 1 6.6-6.7l.8.8.8-.8A4.7 4.7 0 1 1 19.4 13z" />
        </svg>
      </button>
      <button
        class="song-action"
        :class="{ cached, caching }"
        :aria-label="cached ? '已缓存' : caching ? '缓存中' : '缓存到本地'"
        @click.stop="cacheSong(song)"
      >
        <svg v-if="cached" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <circle cx="12" cy="12" r="8.5" />
          <path d="m8.5 12.2 2.4 2.4 4.6-4.8" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <path d="M12 4v10m0 0-4-4m4 4 4-4M5 19h14" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
.song {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 0;
}

.song:active {
  opacity: 0.7;
}

.song-index {
  width: 20px;
  flex: none;
  text-align: center;
  color: var(--text-3);
  font-size: 12px;
}

.song-cover {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  object-fit: cover;
  background: var(--card-2);
  flex: none;
}

.song-cover-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
}

.song-info {
  flex: 1;
  min-width: 0;
}

.song-name {
  font-size: 14px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.song.active .song-name {
  color: var(--primary);
}

.song-singer {
  margin-top: 4px;
  color: var(--text-3);
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.song-duration {
  color: var(--text-3);
  font-size: 11px;
  flex: none;
}

.song-actions {
  display: flex;
  align-items: center;
  gap: 0;
  flex: none;
}

.song-action {
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: var(--text-3);
}

.song-action svg {
  width: 16px;
  height: 16px;
}

.song-action.liked {
  color: var(--danger-text);
}

.song-action.cached {
  color: var(--accent-text);
}

.song-action.caching {
  opacity: 0.5;
}
</style>
