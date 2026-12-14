<script setup>
import { computed } from 'vue'
import { player } from '../play'
import { fmtDuration } from '../utils'

const props = defineProps({
  song: { type: Object, required: true },
  index: { type: Number, default: -1 },
})

defineEmits(['play'])

const active = computed(() => player.current?.hash === props.song.hash)
</script>

<template>
  <div class="song" :class="{ active }" :data-index="index" @click="$emit('play')">
    <span v-if="index >= 0" class="song-index">{{ active && player.playing ? '♪' : index + 1 }}</span>
    <img v-if="song.cover" class="song-cover" :src="song.cover" alt="" loading="lazy" />
    <div v-else class="song-cover song-cover-fallback">♪</div>
    <div class="song-info">
      <div class="song-name">{{ song.name }}</div>
      <div class="song-singer">{{ song.singer }}<template v-if="song.album"> · {{ song.album }}</template></div>
    </div>
    <span class="song-duration">{{ fmtDuration(song.duration) }}</span>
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
</style>
