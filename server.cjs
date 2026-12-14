// 上游接口对 userid 类型敏感，把 Authorization 解析出的 userid 统一转成数字
const utilPath = require.resolve('kugoumusicapi/util/index.js')
const util = require(utilPath)
const parseCookie = util.cookieToJson

require.cache[utilPath].exports = {
  ...util,
  cookieToJson: (cookie) => {
    const data = parseCookie(cookie)
    if (data.userid !== undefined) data.userid = Number(data.userid) || 0
    if (!data.uuid && data.KUGOU_API_GUID) data.uuid = data.KUGOU_API_GUID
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

// 评论发送：概念版参数会被评论服务以 20006 拒绝，改走标准版 appid/盐
const commentSendPath = require.resolve('kugoumusicapi/module/comment_music_send.js')
require(commentSendPath)
const { cryptoMd5 } = require('kugoumusicapi/util/crypto.js')
require.cache[commentSendPath].exports = async (params, useAxios) => {
  const content = `${params.content || ''}`.trim()
  if (!content) {
    return {
      status: 400,
      body: { status: 0, error_code: 400, msg: 'content 不能为空' },
      cookie: [],
      headers: {},
    }
  }
  const cookie = params.cookie || {}
  const userid = Number(params.kugouid || params.userid || cookie.userid || 0)
  const token = params.clienttoken || params.token || cookie.token || ''
  const mid = `${params.mid || cookie.KUGOU_API_MID || ''}`
  const dfid = `${params.dfid || cookie.dfid || '-'}`
  const uuid = `${params.uuid || cookie.uuid || '-'}`
  const clienttime = Number(params.clienttime || Math.floor(Date.now() / 1000))
  const specialId = `${params.special_id || params.childrenid || params.mixsongid || ''}`
  const name = `${params.name || ''}`
  const mixsongid = Number(params.mixsongid || specialId || 0)
  const data = JSON.stringify({ data: { content, album_audio_id: mixsongid } })
  const appid = 3116
  const clientver = 11440
  const salt = 'LnT6xpN3khm36zse0QzvmgTZ3waWdRSA'
  const key = cryptoMd5(`${appid}${salt}${clientver}${clienttime}${mid}${data}`)
  return useAxios({
    url: '/index.php',
    method: 'POST',
    params: {
      r: 'commentsv3/add',
      code: 'fc4be23b4e972707f36b8a828a93ba8a',
      childrenid: specialId,
      childrenname: name,
      kugouid: userid,
      ver: 6,
      clienttoken: token,
      token,
      kugouid: userid,
      userid,
      appid,
      clientver,
      mid,
      clienttime,
      key,
      uuid,
      dfid,
    },
    data,
    headers: {
      'x-router': 'm.comment.service.kugou.com',
      'Content-Type': 'application/json; charset=UTF-8',
      Cookie: `token=${token}; userid=${userid}; dfid=${dfid}; KUGOU_API_MID=${mid}`,
    },
    cookie,
    clearDefaultParams: true,
    encryptType: 'android',
  })
}

// 删除评论同样需要概念版签名
const commentDelPath = require.resolve('kugoumusicapi/module/comment_music_del.js')
require(commentDelPath)
const { buildCommentDelConfig } = require('kugoumusicapi/module/_comment')
require.cache[commentDelPath].exports = (params, useAxios) => {
  const cid = params.cid || params.comment_id
  if (!cid) {
    return {
      status: 400,
      body: { status: 0, error_code: 400, msg: 'cid 不能为空' },
      cookie: [],
      headers: {},
    }
  }
  const specialId = `${params.special_id || params.childrenid || params.mixsongid || ''}`
  const config = buildCommentDelConfig(
    { ...params, special_id: specialId, cid, mixsongid: params.mixsongid },
    'fc4be23b4e972707f36b8a828a93ba8a'
  )
  return useAxios(config)
}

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
    (url.protocol === 'https:' || url.protocol === 'http:') &&
    (url.hostname === 'kugou.com' || url.hostname.endsWith('.kugou.com'))
  )
}

function requestMedia(url, headers, depth = 0) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http
    const req = client.get(url, { headers }, (res) => {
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

// 发送验证码支持 businessid：注册用 1，登录用 5
const captchaSentPath = require.resolve('kugoumusicapi/module/captcha_sent.js')
require(captchaSentPath)
require.cache[captchaSentPath].exports = (params, useAxios) => {
  const dataMap = {
    businessid: Number(params.businessid || 5),
    mobile: `${params?.mobile}`,
    plat: Number(params.plat || 3),
  }
  return useAxios({
    baseURL: 'http://login.user.kugou.com',
    url: '/v7/send_mobile_code',
    method: 'POST',
    data: dataMap,
    encryptType: 'android',
    cookie: { mid: params?.cookie?.KUGOU_API_MID },
  })
}

// 网页注册接口没有现成模块：启动时向 module 目录写入 register_mobile.js（路由 /register/mobile）
const fs = require('node:fs')
const path = require('node:path')
const registerModuleFile = path.join(
  path.dirname(require.resolve('kugoumusicapi')),
  'module',
  'register_mobile.js'
)
const registerModuleSource = String.raw`const https = require('node:https')
const crypto = require('node:crypto')

const bad = (msg) => ({
  status: 400,
  body: { status: 0, errorCode: 400, errorMsg: msg },
  cookie: [],
  headers: {},
})

module.exports = (params) => {
  const mobile = (params.mobile || '').trim()
  const code = (params.code || '').trim()
  const password = (params.password || '').trim()
  const cookie = params.cookie || {}

  if (!/^1[0-9]{10}$/.test(mobile)) return bad('手机号格式不正确')
  if (!code) return bad('验证码不能为空')
  if (password.length < 6 || password.length > 20) return bad('密码需要 6-20 位')

  const query = {
    regtype: 'mobile',
    appid: '1005',
    code,
    expire_day: '1',
    mobile,
    sex: '1',
    password: crypto.createHash('md5').update(password).digest('hex'),
    nickname: mobile,
    callback: 'cb',
    mid: cookie.KUGOU_API_MID || '',
    plat: '4',
    dfid: cookie.dfid || '',
  }
  const qs = Object.keys(query)
    .map((key) => key + '=' + encodeURIComponent(query[key]))
    .join('&')

  return new Promise((resolve) => {
    https
      .get(
        'https://login-user.kugou.com/v2/reg?' + qs,
        {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
            Referer: 'https://www.kugou.com/newuc/user/reg?ref=search',
          },
        },
        (res) => {
          let text = ''
          res.on('data', (chunk) => (text += chunk))
          res.on('end', () => {
            let data
            const matched = text.match(/^[A-Za-z0-9_$]+\(([\s\S]*)\)\s*;?$/)
            try {
              data = JSON.parse(matched ? matched[1] : text)
            } catch {
              data = { status: 0, errorCode: -1, errorMsg: text.slice(0, 120) || '注册失败' }
            }
            resolve({ status: 200, body: data, cookie: [], headers: {} })
          })
        }
      )
      .on('error', (error) => {
        resolve({
          status: 502,
          body: { status: 0, errorCode: -1, errorMsg: error.message || '注册请求失败' },
          cookie: [],
          headers: {},
        })
      })
  })
}
`
try {
  fs.writeFileSync(registerModuleFile, registerModuleSource, 'utf8')
} catch {
  // 写入失败不影响其他接口
}

// 以概念版(lite)模式启动 KuGouMusicApi
process.env.platform = 'lite'
require('kugoumusicapi').startService()
