import test from 'node:test'
import assert from 'node:assert/strict'
import {
  emptyManifest, parseManifest, serializeManifest, flattenLeaves, getPath, setPath,
  putConfigField, removeConfigField, isPinnedGitSource, sameJson,
} from '../lib/manifest.js'
import { scanLeaf, scanValue } from '../lib/scan.js'

test('manifest round trip is versioned and rejects unknown content', () => {
  const manifest = emptyManifest('0.4.0-rc.1', new Date('2026-01-02T03:04:05Z'))
  manifest.plugins.push({ name: 'demo-plugin', kind: 'npm', version: '1.2.3', enabled: true })
  manifest.plugins.push({ name: 'git-plugin', kind: 'git', version: '2.0.0', source: `https://example.invalid/a.git#${'a'.repeat(40)}`, enabled: false })
  putConfigField(manifest, 'demo-row', 'demo-plugin', ['greeting'], 'hello')
  const parsed = parseManifest(serializeManifest(manifest))
  assert.equal(parsed.configs[0].values[0].value, 'hello')
  assert.throws(() => parseManifest('{"format":1}'), /不是 DSH 插件同步清单|格式/)
  const bad = structuredClone(manifest)
  bad.plugins[0].name = '../../local'
  assert.throws(() => parseManifest(JSON.stringify(bad)), /包名/)
  const badPath = structuredClone(manifest)
  badPath.configs[0].values[0].path = ['__proto__']
  assert.throws(() => parseManifest(JSON.stringify(badPath)), /键/)
})

test('Git sources require a full commit and no embedded credentials', () => {
  assert.equal(isPinnedGitSource(`https://github.com/me/plugin.git#${'a'.repeat(40)}`), true)
  assert.equal(isPinnedGitSource(`github:me/plugin#${'b'.repeat(40)}`), true)
  assert.equal(isPinnedGitSource('https://github.com/me/plugin.git#main'), false)
  assert.equal(isPinnedGitSource(`https://user:token@example.invalid/p.git#${'a'.repeat(40)}`), false)
  assert.equal(isPinnedGitSource(`git+ssh://git@example.invalid/p.git#${'a'.repeat(40)}`), false)
  assert.equal(isPinnedGitSource(`https://example.invalid/p.git#${'a'.repeat(39)}`), false)
})

test('configuration helpers select and remove leaves without touching siblings', () => {
  const value = { model: 'x', nested: { a: true, b: false }, list: [{ x: 1 }] }
  assert.deepEqual(flattenLeaves(value).map(item => item.path), [['model'], ['nested', 'a'], ['nested', 'b'], ['list']])
  const manifest = emptyManifest('0.4.0-rc.1')
  putConfigField(manifest, 'row', 'plugin', ['nested', 'a'], false)
  putConfigField(manifest, 'row', 'plugin', ['list'], [2])
  assert.equal(getPath(manifest.configs[0].values[0], ['path']).found, true)
  assert.equal(removeConfigField(manifest, 'row', ['nested', 'a']), true)
  assert.equal(manifest.configs[0].values.length, 1)
  removeConfigField(manifest, 'row', ['list'])
  assert.equal(manifest.configs.length, 0)
  const copy = {}
  setPath(copy, ['nested', 'answer'], 42)
  assert.equal(getPath(copy, ['nested', 'answer']).value, 42)
  assert.equal(sameJson(copy, { nested: { answer: 42 } }), true)
  assert.throws(() => setPath(copy, ['__proto__', 'polluted'], true), /不受支持/)
})

test('secret scanner blocks literal credentials and warns about local paths', () => {
  const token = 'gh' + 'p_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'
  assert.ok(scanLeaf(['apiKey'], token).dangerous.length > 0)
  assert.ok(scanLeaf(['apiKey'], '${MY_API_KEY}').dangerous.length === 0)
  assert.ok(scanLeaf(['endpoint'], 'https://user:pass@example.invalid/repo').dangerous.length > 0)
  assert.ok(scanLeaf(['executable'], 'C:\\Users\\someone\\tool.exe').warnings.length > 0)
  const nested = scanValue({ token: '-----BEGIN PRIVATE KEY-----', path: '/home/me/a' })
  assert.equal(nested.dangerous.length, 1)
  assert.equal(nested.warnings.length, 1)
})
