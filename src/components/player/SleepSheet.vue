<script setup>
import { computed } from 'vue'
import { setSleep, sleep } from '../../play'
import '../../styles/sheets.css'

const open = defineModel('open', { type: Boolean, default: false })
const sleepLeft = computed(() => {
  if (!sleep.until) return 0
  return Math.max(1, Math.round((sleep.until - sleep.now) / 60000))
})
</script>

<template>
  <transition name="sheet" :duration="240">
        <div v-if="open" class="comment-mask" @click.self="open = false">
          <div class="comment-sheet">
            <div class="sheet-head">
              <span>睡眠定时器</span>
              <button @click="open = false">关闭</button>
            </div>
            <div class="sheet-body">
              <p v-if="sleepLeft" class="sleep-left">剩余约 {{ sleepLeft }} 分钟</p>
              <button
                v-for="m in [15, 30, 60, 90]"
                :key="m"
                class="sleep-option"
                @click="setSleep(m); open = false"
              >
                {{ m }} 分钟后停止
              </button>
              <button v-if="sleepLeft" class="sleep-option" @click="setSleep(0); open = false">
                关闭定时
              </button>
            </div>
          </div>
        </div>
      </transition>
</template>
