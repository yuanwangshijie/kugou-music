<script setup>
import { computed } from 'vue'
import { auth } from '../api'
import { offlineState, cacheList } from '../offline'

const props = defineProps({
  songs: { type: Array, required: true },
  label: { type: String, default: '全部缓存' },
})

const disabled = computed(() => !auth.token || !!offlineState.batch)
const text = computed(() => {
  if (offlineState.batch) return `缓存中 ${offlineState.batch.done}/${offlineState.batch.total}`
  return auth.token ? props.label : '登录后缓存'
})
</script>

<template>
  <button :disabled="disabled" @click="cacheList(songs)">{{ text }}</button>
</template>
