import test from 'node:test'
import assert from 'node:assert/strict'
import { canCacheSong, selectEvictions } from '../src/services/offlinePolicy.js'
import { nextThemeMode, resolveTheme, themeModeLabel } from '../src/services/themeMode.js'

test('canCacheSong 需要登录且未缓存/未缓存中', () => {
  assert.equal(canCacheSong({ hasToken: true, hash: 'h', cached: false, caching: false }), true)
  assert.equal(canCacheSong({ hasToken: false, hash: 'h', cached: false, caching: false }), false)
  assert.equal(canCacheSong({ hasToken: true, hash: '', cached: false, caching: false }), false)
  assert.equal(canCacheSong({ hasToken: true, hash: 'h', cached: true, caching: false }), false)
  assert.equal(canCacheSong({ hasToken: true, hash: 'h', cached: false, caching: true }), false)
})

test('selectEvictions 优先淘汰最旧数据并保留当前歌曲', () => {
  const items = [
    { hash: 'new', size: 50 },
    { hash: 'mid', size: 50 },
    { hash: 'old', size: 50 },
  ]
  const result = selectEvictions({ items, totalSize: 150, needed: 50, maxBytes: 150, keepHash: 'new' })
  assert.deepEqual(result.evicted, ['old'])
  assert.equal(result.remainingTotal, 100)
  const allKeep = selectEvictions({ items: [{ hash: 'only', size: 100 }], totalSize: 100, needed: 100, maxBytes: 150, keepHash: 'only' })
  assert.deepEqual(allKeep.evicted, [])
})

test('主题模式循环与解析', () => {
  assert.equal(nextThemeMode('dark'), 'light')
  assert.equal(nextThemeMode('light'), 'system')
  assert.equal(nextThemeMode('system'), 'dark')
  assert.equal(resolveTheme('system', true), 'dark')
  assert.equal(resolveTheme('system', false), 'light')
  assert.equal(resolveTheme('light', true), 'light')
  assert.equal(themeModeLabel('system'), '跟随系统')
  assert.equal(themeModeLabel('unknown'), '跟随系统')
})
