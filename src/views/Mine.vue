<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { api, auth, ensureDevice, logout } from '../api'
import {
  dailyStatus,
  performClaimVip,
  performSignIn,
  performUpgradeVip,
} from '../services/daily'
import { installApp, installState } from '../pwa'
import { clearAllOffline as clearOfflineCache, initOffline, offlineState, removeOffline } from '../offline'
import { getMyPlaylists } from '../likes'
import { fixImg, fmtSize } from '../utils'

defineOptions({ name: 'Mine' })
import SongItem from '../components/SongItem.vue'
import { clearHistory, getHistory, playList, player, toggle } from '../play'
import { themeModeLabel, themeState, toggleTheme } from '../theme'
import { showToast } from '../toast'

const router = useRouter()
const themeLabel = computed(() => themeModeLabel())
const user = ref(null)
const qr = ref(null)
const qrStatus = ref('')
const history = ref([])
const likedPlaylist = ref(null)
const myPlaylists = ref([])
const loginMode = ref('qr')
const mobile = ref('')
const code = ref('')
const sending = ref(false)
const logging = ref(false)
const loadUserFailed = ref(false)
const offlineExpanded = ref(false)
const historyExpanded = ref(false)
const confirmDialog = ref(null)
const visibleOfflineItems = computed(() =>
  offlineExpanded.value ? offlineState.items : offlineState.items.slice(0, 3)
)
const visibleHistory = computed(() =>
  historyExpanded.value ? history.value : history.value.slice(0, 3)
)

function askConfirm({ title, message, confirmText = '确认' }) {
  return new Promise((resolve) => {
    confirmDialog.value = { title, message, confirmText, resolve }
  })
}

function closeConfirm(ok) {
  const dialog = confirmDialog.value
  confirmDialog.value = null
  dialog?.resolve(ok)
}
const countdown = ref(0)
let timer = null
let cdTimer = null

onMounted(async () => {
  history.value = getHistory()
  initOffline()
  await ensureDevice()
  if (auth.token) {
    try {
      const cached = JSON.parse(localStorage.getItem('kg_user') || 'null')
      if (cached && String(cached.userid || '') === String(auth.userid)) user.value = cached
    } catch {
      // 缓存资料损坏时忽略
    }
    loadUser()
  }
})

onBeforeUnmount(() => {
  stopPolling()
  clearInterval(cdTimer)
})

async function loadUser() {
  loadUserFailed.value = false
  try {
    const detail = await api.userDetail()
    user.value = detail
    try {
      localStorage.setItem('kg_user', JSON.stringify(detail))
    } catch {
      // 忽略缓存失败
    }
    loadMyPlaylists()
  } catch (error) {
    if (error.code === 51002 || error.code === 20002) {
      logout()
      user.value = null
      localStorage.removeItem('kg_user')
      return
    }
    loadUserFailed.value = true
  }
}

// 切换账号时清掉上一个账号的信息并重新加载
watch(
  () => auth.userid,
  (id) => {
    if (!id) {
      user.value = null
      likedPlaylist.value = null
      myPlaylists.value = []
      loadUserFailed.value = false
      return
    }
    if (String(user.value?.userid || '') !== String(id)) {
      user.value = null
      loadUser()
    }
  }
)

async function loadMyPlaylists() {
  try {
    const result = await getMyPlaylists()
    likedPlaylist.value = result.liked
    myPlaylists.value = result.playlists
  } catch {
    // 获取失败时不展示我的歌单
  }
}

function openPlaylist(item) {
  router.push({ path: '/list', query: { type: 'playlist', id: item.id, title: item.name } })
}

async function startLogin() {
  try {
    const { key, img } = await api.qrKey()
    qr.value = { key, img }
    qrStatus.value = ''
    stopPolling()
    const poll = async () => {
      if (!qr.value || qr.value.key !== key) return
      try {
        const status = await api.qrCheck(key)
        if (status === 2) {
          qrStatus.value = '已扫码，请在手机上确认'
        } else if (status === 4) {
          stopPolling()
          qr.value = null
          showToast('登录成功')
          return
        } else if (status === 0) {
          qrStatus.value = '二维码已过期，请刷新'
          stopPolling()
          return
        }
      } catch {
        // 轮询失败时等待下一次
      }
      if (qr.value) timer = setTimeout(poll, 2000)
    }
    timer = setTimeout(poll, 2000)
  } catch (error) {
    showToast(error.message)
  }
}

function stopPolling() {
  clearTimeout(timer)
  timer = null
}

async function sendCode() {
  const phone = mobile.value.trim()
  if (!/^1\d{10}$/.test(phone)) {
    showToast('请输入 11 位手机号')
    return
  }
  sending.value = true
  try {
    await api.sendCode(phone)
    showToast('验证码已发送')
    countdown.value = 60
    clearInterval(cdTimer)
    cdTimer = setInterval(() => {
      countdown.value -= 1
      if (countdown.value <= 0) clearInterval(cdTimer)
    }, 1000)
  } catch (error) {
    showToast(error.message)
  } finally {
    sending.value = false
  }
}

async function mobileLogin() {
  const phone = mobile.value.trim()
  if (!/^1\d{10}$/.test(phone)) {
    showToast('请输入 11 位手机号')
    return
  }
  if (!code.value.trim()) {
    showToast('请输入验证码')
    return
  }
  logging.value = true
  try {
    await api.cellphoneLogin(phone, code.value.trim())
    code.value = ''
    showToast('登录成功')
  } catch (error) {
    showToast(error.message)
  } finally {
    logging.value = false
  }
}

function closeQr() {
  stopPolling()
  qr.value = null
  qrStatus.value = ''
}

async function signIn() {
  const result = await performSignIn()
  if (!result.ok) {
    showToast(result.error.message)
    return
  }
  if (result.already) {
    showToast('今天已经签到过了')
    return
  }
  const hour = result.json?.data?.award_vip_hour
  showToast(hour ? `签到成功，获得 ${hour} 小时 VIP` : '签到成功')
}

async function claimVip() {
  const result = await performClaimVip()
  if (!result.ok) {
    showToast(result.error.message)
    return
  }
  showToast(result.already ? '今天已经领取过了' : '领取成功，获得 1 天畅听 VIP')
}

async function upgradeVip() {
  const result = await performUpgradeVip()
  if (!result.ok) {
    showToast(result.error.message)
    return
  }
  showToast(result.already ? '今天已经升级过了' : '升级成功，获得概念版 VIP')
}

function playHistory(index) {
  playList(history.value, index)
}

function playOffline(item) {
  playList([item.song], 0)
}

async function deleteOffline(item) {
  const ok = await askConfirm({
    title: '删除离线缓存',
    message: `确定删除《${item.song.name}》的离线缓存吗？`,
    confirmText: '删除',
  })
  if (!ok) return
  try {
    const playing = player.current?.hash === item.hash
    await removeOffline(item.hash)
    if (playing && player.playing) toggle()
    showToast(playing ? '已删除缓存，当前歌曲已暂停' : '已删除缓存')
  } catch (error) {
    showToast(error.message)
  }
}

async function clearAllOffline() {
  const total = offlineState.items.length
  if (!total) return
  const ok = await askConfirm({
    title: '清除全部离线缓存',
    message: `确定清除全部 ${total} 首离线缓存吗？清除后需要重新联网缓存。`,
    confirmText: '清除全部',
  })
  if (!ok) return
  try {
    const playingCached = Boolean(player.current && offlineState.hashes.includes(player.current.hash))
    await clearOfflineCache()
    if (playingCached && player.playing) toggle()
    offlineExpanded.value = false
    showToast(playingCached ? '已清除全部缓存，当前歌曲已暂停' : '已清除全部离线缓存')
  } catch (error) {
    showToast(error.message)
  }
}

function clearAllHistory() {
  clearHistory()
  history.value = []
  historyExpanded.value = false
  showToast('已清空播放记录')
}

function doLogout() {
  logout()
  user.value = null
  likedPlaylist.value = null
  myPlaylists.value = []
  loadUserFailed.value = false
  localStorage.removeItem('kg_user')
  showToast('已退出登录')
}

async function install() {
  const accepted = await installApp()
  if (accepted) showToast('已添加到桌面')
}
</script>

<template>
  <div class="page">
    <header class="page-header">
      <div>
        <h1>我的</h1>
        <p>登录后领取每日 VIP</p>
      </div>
      <button
        class="theme-btn"
        :aria-label="`切换主题（当前：${themeLabel}）`"
        :title="themeLabel"
        @click="toggleTheme"
      >
        <svg
          v-if="themeState.effective === 'dark'"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
        >
          <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5 8.5 8.5 0 1 0 20.5 14.5z" stroke-linejoin="round" />
        </svg>
        <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <circle cx="12" cy="12" r="4" />
          <path
            d="M12 2.5v2.2M12 19.3v2.2M4.7 4.7l1.6 1.6M17.7 17.7l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.7 19.3l1.6-1.6M17.7 6.3l1.6-1.6"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </header>

    <div v-if="user" class="profile">
      <img v-if="user.pic" class="avatar" :src="fixImg(user.pic, 120)" alt="" />
      <div v-else class="avatar avatar-fallback">♪</div>
      <div class="profile-info">
        <div class="nickname">{{ user.nickname || user.nick_name || '酷狗用户' }}</div>
      </div>
      <div class="user-actions">
        <button
          class="user-action"
          :class="{ done: dailyStatus.sign }"
          aria-label="每日签到"
          @click="signIn"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <rect x="3.5" y="5" width="17" height="15" rx="3" />
            <path d="M8 3v4M16 3v4M3.5 10h17" stroke-linecap="round" />
            <path d="m9 15 2 2 4-4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
        <button
          class="user-action"
          :class="{ done: dailyStatus.vip }"
          aria-label="领取每日 VIP"
          @click="claimVip"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M4 18h16l1-9-5 3-4-6-4 6-5-3z" stroke-linejoin="round" />
            <path d="M4 21h16" stroke-linecap="round" />
          </svg>
        </button>
        <button
          class="user-action"
          :class="{ done: dailyStatus.upgrade }"
          aria-label="升级概念版 VIP"
          @click="upgradeVip"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.5l-1.9-5.7L4.5 10.9 10.1 9z" stroke-linejoin="round" />
          </svg>
        </button>
      </div>
    </div>

    <div v-else class="login-card">
      <button v-if="auth.token && loadUserFailed" class="pill-btn" @click="loadUser">
        资料加载失败，点击重试
      </button>
      <div class="login-tabs">
        <button :class="{ active: loginMode === 'qr' }" @click="loginMode = 'qr'">扫码登录</button>
        <button :class="{ active: loginMode === 'mobile' }" @click="loginMode = 'mobile'">手机号登录</button>
      </div>

      <template v-if="loginMode === 'qr'">
        <p class="login-desc">使用酷狗音乐 App 扫码，登录后可签到、领取每日 VIP</p>
        <button class="pill-btn" @click="startLogin">获取登录二维码</button>
      </template>

      <template v-else>
        <p class="login-desc">使用酷狗绑定手机号，接收短信验证码登录</p>
        <input
          v-model="mobile"
          class="login-input"
          type="tel"
          inputmode="numeric"
          maxlength="11"
          placeholder="手机号"
        />
        <div class="code-row">
          <input
            v-model="code"
            class="login-input"
            type="tel"
            inputmode="numeric"
            maxlength="6"
            placeholder="验证码"
          />
          <button class="code-btn" :disabled="sending || countdown > 0" @click="sendCode">
            {{ countdown > 0 ? countdown + 's' : '获取验证码' }}
          </button>
        </div>
        <button class="pill-btn" :disabled="logging" @click="mobileLogin">
          {{ logging ? '登录中…' : '登录' }}
        </button>
      </template>
    </div>

    <section v-if="user && (likedPlaylist || myPlaylists.length)" class="section">
      <div class="section-head">
        <h2>我的音乐</h2>
      </div>
      <div class="hscroll">
        <div v-if="likedPlaylist" class="cover-card" @click="openPlaylist(likedPlaylist)">
          <div class="liked-cover">♥</div>
          <div class="title">我喜欢</div>
          <div class="sub">{{ likedPlaylist.count }} 首</div>
        </div>
        <div
          v-for="item in myPlaylists"
          :key="item.listid"
          class="cover-card"
          @click="openPlaylist(item)"
        >
          <img v-if="item.cover" class="cover" :src="item.cover" alt="" loading="lazy" />
          <div v-else class="cover-fallback">歌</div>
          <div class="title">{{ item.name }}</div>
          <div class="sub">{{ item.count }} 首</div>
        </div>
      </div>
    </section>

    <section v-if="offlineState.items.length" class="section">
      <div class="section-head offline-head">
        <h2>离线音乐</h2>
        <div class="offline-head-actions">
          <span class="offline-size">{{ fmtSize(offlineState.totalSize) }}</span>
          <button class="offline-clear" @click="clearAllOffline">清除全部</button>
        </div>
      </div>
      <div v-for="item in visibleOfflineItems" :key="item.hash" class="offline-item">
        <button class="offline-main" @click="playOffline(item)">
          <img v-if="item.song.cover" class="offline-cover" :src="fixImg(item.song.cover)" alt="" />
          <div v-else class="offline-cover offline-cover-fallback">♪</div>
          <div class="offline-info">
            <div class="offline-name">{{ item.song.name }}</div>
            <div class="offline-meta">{{ item.song.singer }} · {{ fmtSize(item.size) }}</div>
          </div>
        </button>
        <button class="offline-del" aria-label="删除缓存" @click="deleteOffline(item)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M6 6l12 12M18 6 6 18" stroke-linecap="round" />
          </svg>
        </button>
      </div>
      <button
        v-if="offlineState.items.length > 3"
        class="offline-toggle"
        @click="offlineExpanded = !offlineExpanded"
      >
        {{ offlineExpanded ? '收起' : `展开全部（${offlineState.items.length} 首）` }}
      </button>
    </section>

    <section class="section">
      <div class="section-head">
        <h2>最近播放</h2>
        <button v-if="history.length" @click="clearAllHistory">清空</button>
      </div>
      <div v-if="!history.length" class="empty">还没有播放记录</div>
      <SongItem
        v-for="(song, i) in visibleHistory"
        :key="song.hash"
        :song="song"
        :index="i"
        @play="playHistory(i)"
      />
      <button
        v-if="history.length > 3"
        class="history-toggle"
        @click="historyExpanded = !historyExpanded"
      >
        {{ historyExpanded ? '收起' : `展开全部（${history.length} 首）` }}
      </button>
    </section>

    <button v-if="installState.available" class="install-btn" @click="install">添加到桌面</button>
    <button v-if="user" class="logout" @click="doLogout">退出登录</button>

    <transition name="pop" :duration="200">
      <div v-if="qr" class="qr-mask" @click.self="closeQr">
      <div class="qr-panel">
        <div class="qr-title">请使用酷狗音乐 App 扫码</div>
        <img class="qr-img" :src="qr.img" alt="登录二维码" />
        <div class="qr-status">{{ qrStatus || '等待扫码…' }}</div>
        <button class="pill-btn ghost" @click="closeQr">关闭</button>
      </div>
    </div>
    </transition>

    <transition name="pop" :duration="200">
      <div v-if="confirmDialog" class="confirm-mask" @click.self="closeConfirm(false)">
        <div class="confirm-panel">
          <div class="confirm-title">{{ confirmDialog.title }}</div>
          <div class="confirm-message">{{ confirmDialog.message }}</div>
          <div class="confirm-actions">
            <button class="pill-btn ghost" @click="closeConfirm(false)">取消</button>
            <button class="pill-btn offline-danger" @click="closeConfirm(true)">
              {{ confirmDialog.confirmText }}
            </button>
          </div>
        </div>
      </div>
    </transition>
  </div>
</template>

<style scoped>
.pop-enter-active .qr-panel,
.pop-leave-active .qr-panel {
  transition: transform 0.18s cubic-bezier(0.32, 0.72, 0, 1);
}

.pop-enter-from .qr-panel,
.pop-leave-to .qr-panel {
  transform: scale(0.92);
}

.theme-btn {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--card);
  color: var(--text-2);
  flex: none;
}

.theme-btn svg {
  width: 18px;
  height: 18px;
}

.theme-btn:active {
  transform: scale(0.94);
}

.profile,
.login-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px;
  border-radius: var(--radius);
  background: var(--glass-bg);
  -webkit-backdrop-filter: var(--glass-blur);
  backdrop-filter: var(--glass-blur);
  border: 1px solid var(--glass-border);
}

.login-card {
  display: block;
}

.login-tabs {
  display: flex;
  gap: 8px;
}

.login-tabs button {
  padding: 7px 13px;
  border-radius: 999px;
  background: var(--card-2);
  color: var(--text-3);
  font-size: 12px;
}

.login-tabs button.active {
  background: rgba(76, 141, 255, 0.16);
  color: #7fb0ff;
}

.login-desc {
  margin: 12px 0 14px;
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.6;
}

.login-input {
  width: 100%;
  height: 42px;
  margin-bottom: 10px;
  padding: 0 14px;
  border: 0;
  border-radius: 12px;
  background: var(--card-2);
  color: var(--text);
  font-size: 14px;
  outline: none;
}

.login-input::placeholder {
  color: var(--text-3);
}

.code-row {
  display: flex;
  gap: 8px;
}

.code-row .login-input {
  flex: 1;
  min-width: 0;
}

.code-btn {
  flex: none;
  height: 42px;
  padding: 0 14px;
  border-radius: 12px;
  background: rgba(76, 141, 255, 0.16);
  color: #7fb0ff;
  font-size: 12px;
}

.code-btn:disabled {
  opacity: 0.5;
}

.login-card .pill-btn {
  width: 100%;
}

.avatar {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  object-fit: cover;
  background: var(--card-2);
  flex: none;
}

.avatar-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
  font-size: 22px;
}

.nickname {
  font-size: 17px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.profile-info {
  flex: 1;
  min-width: 0;
}

.user-actions {
  flex: none;
  display: flex;
  gap: 8px;
}

.user-action {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--card-2);
  color: var(--text-3);
}

.user-action:active {
  transform: scale(0.94);
}

.user-action.done {
  background: rgba(76, 141, 255, 0.16);
  color: #7fb0ff;
}

.user-action svg {
  width: 18px;
  height: 18px;
}

.liked-cover {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 118px;
  height: 118px;
  border-radius: 14px;
  background: linear-gradient(135deg, #ff5f7e, #ff8a5c);
  color: #fff;
  font-size: 34px;
}

.install-btn {
  display: block;
  width: 100%;
  height: 42px;
  margin-top: 24px;
  border-radius: 999px;
  background: rgba(76, 141, 255, 0.16);
  color: #7fb0ff;
  font-size: 13px;
}

.offline-size {
  color: var(--text-3);
  font-size: 11px;
}

.offline-head-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.offline-clear {
  color: #ff7a7a;
  font-size: 12px;
}

.offline-toggle,
.history-toggle {
  display: block;
  width: 100%;
  margin-top: 10px;
  padding: 8px 0;
  text-align: center;
  color: var(--primary);
  font-size: 12px;
}

.offline-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 0;
  border-bottom: 1px solid var(--line);
}

.offline-main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  text-align: left;
}

.offline-cover {
  width: 42px;
  height: 42px;
  border-radius: 10px;
  object-fit: cover;
  flex: none;
  background: var(--card-2);
}

.offline-cover-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
}

.offline-info {
  min-width: 0;
}

.offline-name {
  font-size: 14px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.offline-meta {
  margin-top: 3px;
  color: var(--text-3);
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.offline-del {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: var(--text-3);
  flex: none;
}

.install-btn + .logout {
  margin-top: 10px;
}

.logout {
  display: block;
  width: 100%;
  height: 42px;
  margin-top: 24px;
  border-radius: 999px;
  background: var(--card);
  color: var(--text-2);
  font-size: 13px;
}

.confirm-mask {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.55);
}

.confirm-panel {
  width: min(320px, 100%);
  padding: 20px 18px 16px;
  border-radius: 20px;
  background: var(--card);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow);
}

.confirm-title {
  font-size: 16px;
  font-weight: 600;
}

.confirm-message {
  margin-top: 10px;
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.6;
}

.confirm-actions {
  display: flex;
  gap: 10px;
  margin-top: 18px;
}

.confirm-actions .pill-btn {
  flex: 1;
  margin-top: 0;
}

.offline-danger {
  background: rgba(255, 92, 92, 0.16);
  color: #ff7a7a;
}

.qr-mask {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.7);
  backdrop-filter: blur(6px);
}

.qr-panel {
  width: 100%;
  max-width: 300px;
  padding: 22px;
  border-radius: 26px;
  background: var(--glass-bg);
  -webkit-backdrop-filter: var(--glass-blur);
  backdrop-filter: var(--glass-blur);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow);
  text-align: center;
}

.qr-title {
  font-size: 14px;
  margin-bottom: 14px;
}

.qr-img {
  width: 200px;
  height: 200px;
  margin: 0 auto;
  border-radius: 12px;
  background: #fff;
}

.qr-status {
  margin: 12px 0 16px;
  color: var(--text-3);
  font-size: 12px;
}
</style>
