import { reactive, watch } from 'vue'
import { api, auth, ensureDevice, todayKey } from '../api'

const DAILY_SIGN_KEY = 'kg_sign_ok'
const DAILY_VIP_KEY = 'kg_vip_ok'
const DAILY_UPGRADE_KEY = 'kg_upgrade_ok'
const DAILY_KEYS = { sign: DAILY_SIGN_KEY, vip: DAILY_VIP_KEY, upgrade: DAILY_UPGRADE_KEY }

function scopedKey(key) {
  return `${key}_${auth.userid || 'guest'}`
}

function dailyDone(key) {
  return localStorage.getItem(scopedKey(key)) === todayKey()
}

export const dailyStatus = reactive({
  sign: false,
  vip: false,
  upgrade: false,
})

function refreshDailyStatus() {
  dailyStatus.sign = dailyDone(DAILY_SIGN_KEY)
  dailyStatus.vip = dailyDone(DAILY_VIP_KEY)
  dailyStatus.upgrade = dailyDone(DAILY_UPGRADE_KEY)
}

watch(() => auth.userid, refreshDailyStatus, { immediate: true })

export function markDaily(kind) {
  localStorage.setItem(scopedKey(DAILY_KEYS[kind]), todayKey())
  dailyStatus[kind] = true
}

export async function performSignIn() {
  try {
    const json = await api.signIn()
    markDaily('sign')
    return { ok: true, already: false, json }
  } catch (error) {
    if (error.code === 30000) {
      markDaily('sign')
      return { ok: true, already: true, error }
    }
    return { ok: false, error }
  }
}

export async function performClaimVip() {
  try {
    await api.dayVip()
    markDaily('vip')
    return { ok: true, already: false }
  } catch (error) {
    if (error.code === 131001) {
      markDaily('vip')
      return { ok: true, already: true, error }
    }
    return { ok: false, error }
  }
}

export async function performUpgradeVip() {
  try {
    await api.upgradeVip()
    markDaily('upgrade')
    return { ok: true, already: false }
  } catch (error) {
    if (/一天|已|频繁/.test(error.message || '')) {
      markDaily('upgrade')
      return { ok: true, already: true, error }
    }
    return { ok: false, error }
  }
}

export async function autoDaily() {
  if (!auth.token || !auth.userid) return { status: 'skip' }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { status: 'skip' }

  const needSign = !dailyDone(DAILY_SIGN_KEY)
  const needVip = !dailyDone(DAILY_VIP_KEY)
  const needUpgrade = !dailyDone(DAILY_UPGRADE_KEY)
  if (!needSign && !needVip && !needUpgrade) return { status: 'done' }

  await ensureDevice()
  const errors = []

  const tasks = []
  if (needSign) {
    tasks.push(
      performSignIn().then((result) => {
        if (!result.ok) errors.push(`签到：${result.error.message}`)
      })
    )
  }
  if (needVip) {
    tasks.push(
      performClaimVip().then((result) => {
        if (!result.ok) errors.push(`VIP：${result.error.message}`)
      })
    )
  }
  await Promise.all(tasks)

  if (needUpgrade && dailyDone(DAILY_VIP_KEY)) {
    const result = await performUpgradeVip()
    if (!result.ok) errors.push(`概念版VIP：${result.error.message}`)
  }

  return errors.length ? { status: 'fail', errors } : { status: 'ok' }
}
