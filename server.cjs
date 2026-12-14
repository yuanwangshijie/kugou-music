// 上游接口对 userid 类型敏感，把 Authorization 解析出的 userid 统一转成数字
const utilPath = require.resolve('kugoumusicapi/util/index.js')
const util = require(utilPath)
const parseCookie = util.cookieToJson

require.cache[utilPath].exports = {
  ...util,
  cookieToJson: (cookie) => {
    const data = parseCookie(cookie)
    if (data.userid !== undefined) data.userid = Number(data.userid) || 0
    return data
  },
}

// 评论列表接口需要额外带 hash/childrenid，官方模块只传了 mixsongid
const commentPath = require.resolve('kugoumusicapi/module/comment_music.js')
require(commentPath)
require.cache[commentPath].exports = (params, useAxios) =>
  useAxios({
    url: '/mcomment/v1/cmtlist',
    encryptType: 'android',
    method: 'POST',
    params: {
      ver: 6,
      mixsongid: params.mixsongid,
      hash: params.hash,
      childrenid: params.childrenid,
      need_show_image: 1,
      p: params.page || 1,
      pagesize: params.pagesize || 30,
      show_classify: 1,
      show_hotword_list: 1,
      extdata: '0',
      code: 'fc4be23b4e972707f36b8a828a93ba8a',
    },
    cookie: params?.cookie || {},
  })

// 歌词搜索改走旧版 /search，新版 /v1/search 需要额外签名，现在会返回空
const lyricSearchPath = require.resolve('kugoumusicapi/module/search_lyric.js')
require(lyricSearchPath)
require.cache[lyricSearchPath].exports = (params, useAxios) =>
  useAxios({
    baseURL: 'https://lyrics.kugou.com',
    url: '/search',
    method: 'GET',
    params: {
      ver: 1,
      man: 'yes',
      client: 'pc',
      keyword: params?.keywords || '',
      duration: params?.duration || 0,
      hash: params?.hash || '',
    },
    cookie: params?.cookie || {},
    headers: { 'User-Agent': 'Mozilla/5.0' },
    clearDefaultParams: true,
    notSignature: true,
  })

// 以概念版(lite)模式启动 KuGouMusicApi
process.env.platform = 'lite'
require('kugoumusicapi').startService()
