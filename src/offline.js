import { reactive } from 'vue'
import { api, ensureDevice } from './api'
import { showToast } from './toast'

const DB_NAME = 'kugou-lite'
const DB_VERSION = 1
const STORE = 'offline'

export const offlineState = reactive({
  hashes: [],
  items: [],
  totalSize: 0,
  caching: [],
  batch: null,
})

let dbPromise = null
const objectUrls = new Map()

function openDb() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'hash' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return dbPromise
}

function getRecord(hash) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(hash)
        request.onsuccess = () => resolve(request.result || null)
        request.onerror = () => reject(request.error)
      })
  )
}

function getAllRecords() {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll()
        request.onsuccess = () => resolve(request.result || [])
        request.onerror = () => reject(request.error)
      })
  )
}

function putRecord(record) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite')
        tx.objectStore(STORE).put(record)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      })
  )
}

function deleteRecord(hash) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite')
        tx.objectStore(STORE).delete(hash)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      })
  )
}

export async function initOffline() {
  try {
    const records = await getAllRecords()
    const items = records
      .map((r) => ({
        hash: r.hash,
        song: r.song,
        size: r.size || 0,
        savedAt: r.savedAt || 0,
      }))
      .sort((a, b) => b.savedAt - a.savedAt)
    offlineState.items = items
    offlineState.hashes = items.map((item) => item.hash)
    offlineState.totalSize = items.reduce((sum, item) => sum + item.size, 0)
  } catch {
    // IndexedDB 不可用时忽略
  }
}

export function isCached(hash) {
  return offlineState.hashes.includes(hash)
}

export function isCaching(hash) {
  return offlineState.caching.includes(hash)
}

export async function getOffline(hash) {
  const record = await getRecord(hash)
  if (!record?.blob) return null
  let url = objectUrls.get(hash)
  if (!url) {
    url = URL.createObjectURL(record.blob)
    objectUrls.set(hash, url)
  }
  return { url, lyric: record.lyric || [] }
}

export async function cacheSong(song, options = {}) {
  if (!song?.hash || isCached(song.hash) || isCaching(song.hash)) return false
  const { silent = false, url: presetUrl } = options
  offlineState.caching = [...offlineState.caching, song.hash]
  if (!silent) showToast(`开始缓存：${song.name}`)
  try {
    if (navigator.storage?.persist) navigator.storage.persist().catch(() => {})
    await ensureDevice()
    const media = presetUrl || (await api.songUrl(song))
    const res = await fetch(`/media/?url=${encodeURIComponent(media)}`)
    if (!res.ok) throw new Error(`下载失败 (${res.status})`)
    const blob = await res.blob()
    if (!blob.size) throw new Error('下载内容为空')

    let lyric = []
    try {
      lyric = await api.lyric(song)
    } catch {
      // 歌词获取失败不影响离线播放
    }

    const plainSong = JSON.parse(JSON.stringify(song))
    await putRecord({
      hash: song.hash,
      song: plainSong,
      blob,
      lyric,
      size: blob.size,
      savedAt: Date.now(),
    })
    await initOffline()
    if (!silent) showToast(`已缓存：${song.name}`)
    return true
  } catch (error) {
    if (!silent) showToast(`缓存失败：${error.message}`)
    return false
  } finally {
    offlineState.caching = offlineState.caching.filter((hash) => hash !== song.hash)
  }
}

export async function cacheList(songs) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    showToast('离线状态无法缓存')
    return
  }
  const targets = (songs || []).filter((s) => s?.hash && !isCached(s.hash) && !isCaching(s.hash))
  if (!targets.length) {
    showToast('所选歌曲已全部缓存')
    return
  }
  offlineState.batch = { total: targets.length, done: 0 }
  let ok = 0
  let fail = 0
  for (const song of targets) {
    const success = await cacheSong(song, { silent: true })
    if (success) ok += 1
    else fail += 1
    offlineState.batch = { total: targets.length, done: ok + fail }
  }
  offlineState.batch = null
  showToast(`缓存完成：成功 ${ok} 首${fail ? `，失败 ${fail} 首` : ''}`)
}

export async function removeOffline(hash) {
  await deleteRecord(hash)
  const url = objectUrls.get(hash)
  if (url) {
    URL.revokeObjectURL(url)
    objectUrls.delete(hash)
  }
  await initOffline()
}
