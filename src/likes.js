import { reactive } from 'vue'
import { api, auth } from './api'
import { showToast } from './toast'

export const likeState = reactive({
  hashes: [],
  fileids: {},
  listid: '',
  loaded: false,
})

export async function loadLikes() {
  if (!auth.token || !auth.userid) {
    likeState.hashes = []
    likeState.fileids = {}
    likeState.listid = ''
    likeState.loaded = false
    return
  }
  try {
    const result = await api.myPlaylists()
    const liked = result.liked
    if (!liked) return
    likeState.listid = liked.listid || ''
    const songs = await api.playlistSongs(liked.id, 200)
    likeState.hashes = songs.map((song) => song.hash)
    likeState.fileids = Object.fromEntries(songs.map((song) => [song.hash, song.fileid || 0]))
    likeState.loaded = true
  } catch {
    // 离线或请求失败时保留现有状态
  }
}

export function isLiked(hash) {
  return likeState.hashes.includes(hash)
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
  if (!likeState.listid) await loadLikes()
  if (!likeState.listid) {
    showToast('未找到「我喜欢」歌单')
    return
  }
  const liked = likeState.hashes.includes(song.hash)
  try {
    if (liked) {
      const fileid = song.fileid || likeState.fileids[song.hash]
      if (!fileid) {
        showToast('缺少歌曲信息，无法取消喜欢')
        return
      }
      await api.removeLike({ ...song, fileid }, likeState.listid)
      likeState.hashes = likeState.hashes.filter((hash) => hash !== song.hash)
      showToast('已取消喜欢')
    } else {
      await api.addLike(song, likeState.listid)
      likeState.hashes = [...likeState.hashes, song.hash]
      showToast('已添加到我喜欢')
    }
  } catch (error) {
    showToast(error.message)
  }
}
