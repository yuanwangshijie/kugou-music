import { reactive } from 'vue'
import { api, ensureDevice } from './api'
import { showToast } from './toast'

const DB_NAME = 'kugou-lite'
const DB_VERSION = 2
const STORE = 'offline'
const META = 'meta'
const MAX_BYTES = 300 * 1024 * 1024

export const offlineState = reactive({
  hashes: [],
  items: [],
  totalSize: 0,
  caching: [],
  batch: null,
})

let dbPromise = null
let persistRequested = false
let cachedSet = new Set()
let cachingSet = new Set()
const objectUrls = new Map()

function openDb() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      const tx = request.transaction
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'hash' })
      }
      if (!db.objectStoreNames.contains(META)) {
        const meta = db.createObjectStore(META, { keyPath: 'hash' })
        // 旧版本只有 blob store，升级时把元数据迁移到独立 store
        if (db.objectStoreNames.contains(STORE)) {
          const cursorReq = tx.objectStore(STORE).openCursor()
          cursorReq.onsuccess = () => {
            const cursor = cursorReq.result
            if (!cursor) return
            const record = cursor.value
            meta.put({
              hash: record.hash,
              song: record.song,
              size: record.size || 0,
              savedAt: record.savedAt || 0,
            })
            cursor.continue()
          }
        }
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return dbPromise
}

function revokeUrl(hash) {
  const url = objectUrls.get(hash)
  if (url) {
    URL.revokeObjectURL(url)
    objectUrls.delete(hash)
  }
}

function setItems(items) {
  offlineState.items = items
  offlineState.hashes = items.map((item) => item.hash)
  cachedSet = new Set(offlineState.hashes)
  offlineState.totalSize = items.reduce((sum, item) => sum + item.size, 0)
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

function getAllMeta() {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const request = db.transaction(META, 'readonly').objectStore(META).getAll()
        request.onsuccess = () => resolve(request.result || [])
        request.onerror = () => reject(request.error)
      })
  )
}

function putRecord(record) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction([STORE, META], 'readwrite')
        tx.objectStore(STORE).put(record)
        tx.objectStore(META).put({
          hash: record.hash,
          song: record.song,
          size: record.size || 0,
          savedAt: record.savedAt || 0,
        })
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
        const tx = db.transaction([STORE, META], 'readwrite')
        tx.objectStore(STORE).delete(hash)
        tx.objectStore(META).delete(hash)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      })
  )
}

export async function initOffline() {
  try {
    const records = await getAllMeta()
    const items = records.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))
    setItems(items)
  } catch {
    // IndexedDB 不可用时忽略
  }
}

export function isCached(hash) {
  return cachedSet.has(hash)
}

export function isCaching(hash) {
  return cachingSet.has(hash)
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

async function evictFor(needed, keepHash) {
  let total = offlineState.totalSize
  if (total + needed <= MAX_BYTES) return
  const evicted = new Set()
  const items = offlineState.items
  for (let i = items.length - 1; i >= 0 && total + needed > MAX_BYTES; i -= 1) {
    const item = items[i]
    if (item.hash === keepHash) continue
    await deleteRecord(item.hash)
    revokeUrl(item.hash)
    total -= item.size
    evicted.add(item.hash)
  }
  if (evicted.size) setItems(items.filter((item) => !evicted.has(item.hash)))
}

export async function cacheSong(song, options = {}) {
  if (!song?.hash || isCached(song.hash) || isCaching(song.hash)) return false
  const { silent = false, url: presetUrl } = options
  cachingSet.add(song.hash)
  offlineState.caching = [...offlineState.caching, song.hash]
  if (!silent) showToast(`开始缓存：${song.name}`)
  try {
    if (navigator.storage?.persist && !persistRequested) {
      persistRequested = true
      navigator.storage.persist().catch(() => {})
    }
    await ensureDevice()
    const media = presetUrl || (await api.songUrl(song))
    const res = await fetch(`/media/?url=${encodeURIComponent(media)}`)
    if (!res.ok) throw new Error(`下载失败 (${res.status})`)
    const blob = await res.blob()
    if (!blob.size) throw new Error('下载内容为空')
    if (blob.size > MAX_BYTES) throw new Error('文件过大，超出本地缓存上限')

    let lyric = []
    try {
      lyric = await api.lyric(song)
    } catch {
      // 歌词获取失败不影响离线播放
    }

    const plainSong = JSON.parse(JSON.stringify(song))
    const savedAt = Date.now()
    await evictFor(blob.size, song.hash)
    await putRecord({
      hash: song.hash,
      song: plainSong,
      blob,
      lyric,
      size: blob.size,
      savedAt,
    })
    setItems([
      { hash: song.hash, song: plainSong, size: blob.size, savedAt },
      ...offlineState.items.filter((item) => item.hash !== song.hash),
    ])
    if (!silent) showToast(`已缓存：${song.name}`)
    return true
  } catch (error) {
    if (!silent) showToast(`缓存失败：${error.message}`)
    return false
  } finally {
    cachingSet.delete(song.hash)
    offlineState.caching = offlineState.caching.filter((hash) => hash !== song.hash)
  }
}

export async function cacheList(songs) {
  if (offlineState.batch) return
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
  revokeUrl(hash)
  setItems(offlineState.items.filter((item) => item.hash !== hash))
}
