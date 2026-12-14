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

// 媒体下载代理：前端通过同源 /media 下载音频做离线缓存，避免 CDN 跨域限制
const http = require('node:http')
const https = require('node:https')

const MEDIA_PORT = Number(process.env.MEDIA_PORT || 3001)

function isAllowedHost(url) {
  return (
    url.protocol === 'https:' &&
    (url.hostname === 'kugou.com' || url.hostname.endsWith('.kugou.com'))
  )
}

function requestMedia(url, headers, depth = 0) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers }, (res) => {
      const location = res.headers.location
      if (location && [301, 302, 303, 307, 308].includes(res.statusCode) && depth < 3) {
        res.resume()
        let next
        try {
          next = new URL(location, url)
        } catch {
          reject(new Error('bad redirect'))
          return
        }
        if (!isAllowedHost(next)) {
          reject(new Error('redirect host not allowed'))
          return
        }
        resolve(requestMedia(next, headers, depth + 1))
        return
      }
      resolve({ res, req })
    })
    req.on('error', reject)
  })
}

http
  .createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS')
    if (req.method === 'OPTIONS') {
      res.statusCode = 204
      res.end()
      return
    }

    const requestUrl = new URL(req.url, 'http://127.0.0.1')
    const target = requestUrl.searchParams.get('url')
    if (!target) {
      res.statusCode = 400
      res.end('missing url')
      return
    }

    let parsed
    try {
      parsed = new URL(target)
    } catch {
      res.statusCode = 400
      res.end('bad url')
      return
    }

    if (!isAllowedHost(parsed)) {
      res.statusCode = 403
      res.end('host not allowed')
      return
    }

    const headers = { 'User-Agent': 'Mozilla/5.0' }
    if (req.headers.range) headers.Range = req.headers.range

    requestMedia(parsed, headers)
      .then(({ res: upstreamRes, req: upstreamReq }) => {
        res.writeHead(upstreamRes.statusCode || 200, {
          'Content-Type': upstreamRes.headers['content-type'] || 'audio/mpeg',
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store',
          ...(upstreamRes.headers['content-length']
            ? { 'Content-Length': upstreamRes.headers['content-length'] }
            : {}),
          ...(upstreamRes.headers['content-range']
            ? { 'Content-Range': upstreamRes.headers['content-range'] }
            : {}),
        })
        upstreamRes.pipe(res)
        req.on('close', () => upstreamReq.destroy())
      })
      .catch((error) => {
        if (!res.headersSent) {
          res.statusCode = 502
          res.end(error.message || 'proxy error')
        }
      })
  })
  .listen(MEDIA_PORT, '0.0.0.0', () => {
    console.log(`[media] proxy running on http://127.0.0.1:${MEDIA_PORT}`)
  })

// 以概念版(lite)模式启动 KuGouMusicApi
process.env.platform = 'lite'
require('kugoumusicapi').startService()
