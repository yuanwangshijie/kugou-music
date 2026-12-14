<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, auth, dailyStatus, ensureDevice, logout, markDaily } from '../api'
import { installApp, installState } from '../pwa'
import { initOffline, offlineState, removeOffline } from '../offline'
import { fmtSize } from '../utils'

defineOptions({ name: 'Mine' })
import SongItem from '../components/SongItem.vue'
import { clearHistory, getHistory, playList, player, toggle } from '../play'
import { showToast } from '../toast'

const router = useRouter()
const user = ref(null)
const qr = ref(null)
const qrStatus = ref('')
const history = ref([])
const likedPlaylist = ref(null)
const myPlaylists = ref([])
const loginMode = ref('qr')
const mobile = ref('')
const code = ref('')
const password = ref('')
const sending = ref(false)
const logging = ref(false)
const countdown = ref(0)
let timer = null
let cdTimer = null

onMounted(async () => {
  history.value = getHistory()
  initOffline()
  await ensureDevice()
  if (auth.token) loadUser()
})

onBeforeUnmount(() => {
  stopPolling()
  clearInterval(cdTimer)
})

async function loadUser() {
  try {
    user.value = await api.userDetail()
    loadMyPlaylists()
  } catch (error) {
    if (error.code === 51002 || error.code === 20002) {
      logout()
      user.value = null
    }
  }
}

async function loadMyPlaylists() {
  try {
    const result = await api.myPlaylists()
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
    timer = setInterval(async () => {
      try {
        const status = await api.qrCheck(key)
        if (status === 2) {
          qrStatus.value = '已扫码，请在手机上确认'
        } else if (status === 4) {
          stopPolling()
          qr.value = null
          await loadUser()
          showToast('登录成功')
        } else if (status === 0) {
          qrStatus.value = '二维码已过期，请刷新'
          stopPolling()
        }
      } catch {
        // 轮询失败时等待下一次
      }
    }, 2000)
  } catch (error) {
    showToast(error.message)
  }
}

function stopPolling() {
  clearInterval(timer)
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
    await api.sendCode(phone, loginMode.value === 'register' ? 1 : undefined)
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
  const register = loginMode.value === 'register'
  try {
    await api.cellphoneLogin(phone, code.value.trim())
    code.value = ''
    await loadUser()
    showToast(register ? '注册并登录成功' : '登录成功')
  } catch (error) {
    showToast(error.message)
  } finally {
    logging.value = false
  }
}

async function mobileRegister() {
  const phone = mobile.value.trim()
  if (!/^1\d{10}$/.test(phone)) {
    showToast('请输入 11 位手机号')
    return
  }
  if (!code.value.trim()) {
    showToast('请输入验证码')
    return
  }
  if (password.value.length < 6 || password.value.length > 20) {
    showToast('密码需要 6-20 位')
    return
  }
  logging.value = true
  try {
    await api.register(phone, code.value.trim(), password.value)
    code.value = ''
    password.value = ''
    if (auth.token) {
      await loadUser()
      showToast('注册成功')
    } else {
      showToast('注册成功，请登录')
      loginMode.value = 'mobile'
    }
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
  try {
    const json = await api.signIn()
    markDaily('sign')
    const hour = json.data?.award_vip_hour
    showToast(hour ? `签到成功，获得 ${hour} 小时 VIP` : '签到成功')
  } catch (error) {
    if (error.code === 30000) {
      markDaily('sign')
      showToast('今天已经签到过了')
    } else {
      showToast(error.message)
    }
  }
}

async function claimVip() {
  try {
    await api.dayVip()
    markDaily('vip')
    showToast('领取成功，获得 1 天畅听 VIP')
  } catch (error) {
    if (error.code === 131001) {
      markDaily('vip')
      showToast('今天已经领取过了')
    } else {
      showToast(error.message)
    }
  }
}

async function upgradeVip() {
  try {
    await api.upgradeVip()
    markDaily('upgrade')
    showToast('升级成功，获得概念版 VIP')
  } catch (error) {
    if (/一天|已|频繁/.test(error.message)) {
      markDaily('upgrade')
      showToast('今天已经升级过了')
    } else {
      showToast(error.message)
    }
  }
}

function playHistory(index) {
  playList(history.value, index)
}

function playOffline(item) {
  playList([item.song], 0)
}

async function deleteOffline(item) {
  try {
    const playing = player.current?.hash === item.hash
    await removeOffline(item.hash)
    if (playing && player.playing) toggle()
    showToast(playing ? '已删除缓存，当前歌曲已暂停' : '已删除缓存')
  } catch (error) {
    showToast(error.message)
  }
}

function clearAllHistory() {
  clearHistory()
  history.value = []
  showToast('已清空播放记录')
}

function doLogout() {
  logout()
  user.value = null
  likedPlaylist.value = null
  myPlaylists.value = []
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
    </header>

    <div v-if="user" class="profile">
      <img v-if="user.pic" class="avatar" :src="user.pic" alt="" />
      <div v-else class="avatar avatar-fallback">♪</div>
      <div class="profile-info">
        <div class="nickname">{{ user.nickname || user.nick_name || '酷狗用户' }}</div>
        <div class="uid">ID {{ user.userid || auth.userid }}</div>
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
      <div class="login-tabs">
        <button :class="{ active: loginMode === 'qr' }" @click="loginMode = 'qr'">扫码登录</button>
        <button :class="{ active: loginMode === 'mobile' }" @click="loginMode = 'mobile'">手机号登录</button>
        <button :class="{ active: loginMode === 'register' }" @click="loginMode = 'register'">
          手机号注册
        </button>
      </div>

      <template v-if="loginMode === 'qr'">
        <p class="login-desc">使用酷狗音乐 App 扫码，登录后可签到、领取每日 VIP</p>
        <button class="pill-btn" @click="startLogin">获取登录二维码</button>
      </template>

      <template v-else>
        <p class="login-desc">
          {{
            loginMode === 'register'
              ? '输入手机号获取验证码，未注册的手机号验证后会自动创建酷狗账号'
              : '使用酷狗绑定手机号，接收短信验证码登录'
          }}
        </p>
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
        <input
          v-if="loginMode === 'register'"
          v-model="password"
          class="login-input"
          type="password"
          maxlength="20"
          autocomplete="new-password"
          placeholder="设置密码（6-20 位）"
        />
        <button
          class="pill-btn"
          :disabled="logging"
          @click="loginMode === 'register' ? mobileRegister() : mobileLogin()"
        >
          {{
            logging
              ? loginMode === 'register'
                ? '注册中…'
                : '登录中…'
              : loginMode === 'register'
                ? '注册并登录'
                : '登录'
          }}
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
      <div class="section-head">
        <h2>离线音乐</h2>
        <span class="offline-size">{{ fmtSize(offlineState.totalSize) }}</span>
      </div>
      <div v-for="item in offlineState.items" :key="item.hash" class="offline-item">
        <button class="offline-main" @click="playOffline(item)">
          <img v-if="item.song.cover" class="offline-cover" :src="item.song.cover" alt="" />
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
    </section>

    <section class="section">
      <div class="section-head">
        <h2>最近播放</h2>
        <button v-if="history.length" @click="clearAllHistory">清空</button>
      </div>
      <div v-if="!history.length" class="empty">还没有播放记录</div>
      <SongItem
        v-for="(song, i) in history"
        :key="song.hash + i"
        :song="song"
        :index="i"
        @play="playHistory(i)"
      />
    </section>

    <button v-if="installState.available" class="install-btn" @click="install">添加到桌面</button>
    <button v-if="user" class="logout" @click="doLogout">退出登录</button>

    <div v-if="qr" class="qr-mask" @click.self="closeQr">
      <div class="qr-panel">
        <div class="qr-title">请使用酷狗音乐 App 扫码</div>
        <img class="qr-img" :src="qr.img" alt="登录二维码" />
        <div class="qr-status">{{ qrStatus || '等待扫码…' }}</div>
        <button class="pill-btn ghost" @click="closeQr">关闭</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.profile,
.login-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px;
  border-radius: var(--radius);
  background: var(--card);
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

.uid {
  margin-top: 5px;
  color: var(--text-3);
  font-size: 12px;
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
  border-radius: 20px;
  background: var(--bg-soft);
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
