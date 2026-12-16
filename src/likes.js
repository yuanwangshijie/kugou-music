import { reactive } from 'vue'
import { api, auth } from './api'
import { showToast } from './toast'

export const likeState = reactive({
  hashes: new Set(),
  fileids: {},
  listid: '',
})

let loadPromise = null
let playlistsPromise = null
const toggling = new Set()

export function getMyPlaylists() {
  if (!playlistsPromise) {
    playlistsPromise = api.myPlaylists().finally(() => {
      playlistsPromise = null
    })
  }
  return playlistsPromise
}

export async function loadLikes() {
  if (!auth.token || !auth.userid) {
    likeState.hashes = new Set()
    likeState.fileids = {}
    likeState.listid = ''
    return
  }
  if (loadPromise) return loadPromise
  loadPromise = (async () => {
    try {
      const result = await getMyPlaylists()
      const liked = result.liked
      if (!liked) return
      likeState.listid = liked.listid || ''
      const songs = await api.playlistSongs(liked.id, 200)
      likeState.hashes = new Set(songs.map((song) => song.hash))
      likeState.fileids = Object.fromEntries(songs.map((song) => [song.hash, song.fileid || 0]))
    } catch {
      // 离线或请求失败时保留现有状态
    } finally {
      loadPromise = null
    }
  })()
  return loadPromise
}

export function isLiked(hash) {
  return likeState.hashes.has(hash)
}

export async function toggleLike(song) {
  if (!song?.hash) return
  if (!auth.token || !auth.userid) {
    showToast('请先登录')
    return
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    showToast('离线状态无法操作')
    return
  }
  if (toggling.has(song.hash)) return
  toggling.add(song.hash)
  try {
    if (!likeState.listid) await loadLikes()
    if (!likeState.listid) {
      showToast('未找到「我喜欢」歌单')
      return
    }
    const liked = likeState.hashes.has(song.hash)
    try {
      if (liked) {
        const fileid = song.fileid || likeState.fileids[song.hash]
        if (!fileid) {
          showToast('缺少歌曲信息，无法取消喜欢')
          return
        }
        await api.removeLike({ ...song, fileid }, likeState.listid)
        likeState.hashes.delete(song.hash)
        showToast('已取消喜欢')
      } else {
        await api.addLike(song, likeState.listid)
        likeState.hashes.add(song.hash)
        showToast('已添加到我喜欢')
      }
    } catch (error) {
      showToast(error.message)
    }
  } finally {
    toggling.delete(song.hash)
  }
}
