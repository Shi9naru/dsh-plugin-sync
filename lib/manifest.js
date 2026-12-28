/** Versioned private-repository manifest and shared configuration field helpers. */

export const MANIFEST_FILE = 'plugin-sync.json'
export const MANIFEST_KIND = 'dsh-plugin-sync'
export const MANIFEST_FORMAT = 1
export const MAX_MANIFEST_BYTES = 512 * 1024
export const MAX_PLUGINS = 300
export const MAX_CONFIGS = 1000
export const MAX_FIELDS = 10000

const MAX_TEXT = 4096
const NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i
const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+_-]{0,99}$/
const COMMIT = /^[0-9a-fA-F]{40}$/
const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor'])

export function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

export function cloneJson(value) {
  return JSON.parse(JSON.stringify(value))
}

export function isPinnedGitSource(source) {
  if (typeof source !== 'string' || source.length > MAX_TEXT || /[\u0000-\u001f]/.test(source)) return false
  if (/^[a-z][a-z0-9+.-]*:\/\/[^/@\s]+@/i.test(source)) return false
  const plain = /^(?:git\+)?https:\/\/[^\s#]+#([0-9a-f]{40})(?:&path:[^\s#]+)?$/i.exec(source)
  if (plain) return COMMIT.test(plain[1])
  const shortcut = /^(?:github|gitlab|bitbucket):[^\s#]+#([0-9a-f]{40})(?:&path:[^\s#]+)?$/i.exec(source)
  return Boolean(shortcut && COMMIT.test(shortcut[1]))
}

export function pluginInstallSpec(plugin) {
  if (plugin.kind === 'npm') return `${plugin.name}@${plugin.version}`
  if (plugin.kind === 'git') return plugin.source
  return null
}

function assertString(value, label, max = MAX_TEXT, allowEmpty = false) {
  if (typeof value !== 'string' || value.length > max || /[\u0000-\u001f]/.test(value)) {
    throw new Error(`${label} 必须是有效文本`)
  }
  if (!allowEmpty && value.trim() === '') throw new Error(`${label} 不能为空`)
  return value
}

function assertPath(path, label) {
  if (!Array.isArray(path) || path.length === 0 || path.length > 12) throw new Error(`${label} 的字段路径无效`)
  for (const part of path) {
    assertString(part, `${label} 的字段路径`)
    if (UNSAFE_KEYS.has(part)) throw new Error(`${label} 的字段路径包含不支持的键`)
    if (part.length > 200) throw new Error(`${label} 的字段路径过长`)
  }
  return [...path]
}

function assertJsonValue(value, label, depth = 0) {
  if (depth > 40) throw new Error(`${label} 嵌套过深`)
  if (value === null || typeof value === 'boolean' || typeof value === 'number') {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`${label} 含有无效数字`)
    return
  }
  if (typeof value === 'string') {
    if (value.length > 200_000) throw new Error(`${label} 文本过长`)
    return
  }
  if (Array.isArray(value)) {
    if (value.length > 2000) throw new Error(`${label} 列表过长`)
    for (const item of value) assertJsonValue(item, label, depth + 1)
    return
  }
  if (!isPlainObject(value)) throw new Error(`${label} 不是可保存的 JSON 值`)
  const entries = Object.entries(value)
  if (entries.length > 2000) throw new Error(`${label} 对象过大`)
  for (const [key, item] of entries) {
    if (UNSAFE_KEYS.has(key)) throw new Error(`${label} 含有不支持的键`)
    assertJsonValue(item, label, depth + 1)
  }
}

export function emptyManifest(dshVersion, now = new Date()) {
  return {
    format: MANIFEST_FORMAT,
    kind: MANIFEST_KIND,
    profile: 'desktop',
    dshVersion: assertString(dshVersion, 'DSH 版本', 100),
    updatedAt: now.toISOString(),
    plugins: [],
    configs: [],
  }
}

function validatePlugin(value, index, seen) {
  const label = `plugins[${index}]`
  if (!isPlainObject(value)) throw new Error(`${label} 必须是对象`)
  const allowed = new Set(['name', 'kind', 'version', 'source', 'enabled'])
  for (const key of Object.keys(value)) if (!allowed.has(key)) throw new Error(`${label} 含有未知字段 ${key}`)
  if (typeof value.name !== 'string' || value.name.length > 214 || !NAME.test(value.name)) {
    throw new Error(`${label}.name 不是有效的插件包名`)
  }
  if (seen.has(value.name)) throw new Error(`插件 ${value.name} 在清单中重复`)
  seen.add(value.name)
  if (!['npm', 'git', 'builtin'].includes(value.kind)) throw new Error(`${label}.kind 不受支持`)
  if (value.kind === 'builtin') {
    if (value.source !== undefined) throw new Error(`${label}.source 不能用于内置插件`)
  } else {
    if (typeof value.version !== 'string' || !VERSION.test(value.version)) throw new Error(`${label}.version 无效`)
  }
  if (value.version !== undefined && (typeof value.version !== 'string' || !VERSION.test(value.version))) {
    throw new Error(`${label}.version 无效`)
  }
  if (value.kind === 'git') {
    if (!isPinnedGitSource(value.source)) throw new Error(`${label}.source 必须固定到公开 Git 仓库的完整提交`)
  } else if (value.source !== undefined) {
    throw new Error(`${label}.source 只能用于 Git 插件`)
  }
  if (typeof value.enabled !== 'boolean') throw new Error(`${label}.enabled 必须是布尔值`)
}

function validateConfig(value, index, seenRows) {
  const label = `configs[${index}]`
  if (!isPlainObject(value)) throw new Error(`${label} 必须是对象`)
  const allowed = new Set(['rowId', 'name', 'values'])
  for (const key of Object.keys(value)) if (!allowed.has(key)) throw new Error(`${label} 含有未知字段 ${key}`)
  assertString(value.rowId, `${label}.rowId`, 300)
  assertString(value.name, `${label}.name`, 300)
  const rowKey = `${value.rowId}\u0000${value.name}`
  if (seenRows.has(rowKey)) throw new Error(`配置行 ${value.rowId} 在清单中重复`)
  seenRows.add(rowKey)
  if (!Array.isArray(value.values) || value.values.length === 0) throw new Error(`${label}.values 不能为空`)
  const seenPaths = new Set()
  for (const [fieldIndex, field] of value.values.entries()) {
    const fieldLabel = `${label}.values[${fieldIndex}]`
    if (!isPlainObject(field)) throw new Error(`${fieldLabel} 必须是对象`)
    for (const key of Object.keys(field)) if (!['path', 'value'].includes(key)) throw new Error(`${fieldLabel} 含有未知字段 ${key}`)
    const path = assertPath(field.path, fieldLabel)
    const key = JSON.stringify(path)
    if (seenPaths.has(key)) throw new Error(`${label} 的字段 ${path.join('.')} 重复`)
    seenPaths.add(key)
    if (!Object.hasOwn(field, 'value')) throw new Error(`${fieldLabel} 缺少 value`)
    assertJsonValue(field.value, fieldLabel)
  }
}

export function parseManifest(text) {
  if (typeof text !== 'string') throw new Error('清单必须是文本')
  if (Buffer.byteLength(text, 'utf8') > MAX_MANIFEST_BYTES) throw new Error('清单超过允许大小')
  let value
  try {
    value = JSON.parse(text)
  } catch {
    throw new Error('Git 清单不是有效的 JSON')
  }
  if (!isPlainObject(value)) throw new Error('Git 清单根节点必须是对象')
  if (value.format !== MANIFEST_FORMAT) throw new Error('Git 清单格式版本不受支持')
  if (value.kind !== MANIFEST_KIND) throw new Error('该 Git 仓库不是 DSH 插件同步清单')
  if (value.profile !== 'desktop') throw new Error('Git 清单的 profile 不受支持')
  assertString(value.dshVersion, 'dshVersion', 100)
  assertString(value.updatedAt, 'updatedAt', 100)
  if (Number.isNaN(Date.parse(value.updatedAt))) throw new Error('Git 清单的 updatedAt 无效')
  if (!Array.isArray(value.plugins) || value.plugins.length > MAX_PLUGINS) throw new Error('Git 清单的插件列表无效或过长')
  if (!Array.isArray(value.configs) || value.configs.length > MAX_CONFIGS) throw new Error('Git 清单的配置列表无效或过长')
  const seen = new Set()
  value.plugins.forEach((plugin, index) => validatePlugin(plugin, index, seen))
  const seenRows = new Set()
  value.configs.forEach((config, index) => validateConfig(config, index, seenRows))
  const fieldCount = value.configs.reduce((total, config) => total + config.values.length, 0)
  if (fieldCount > MAX_FIELDS) throw new Error('Git 清单的配置字段过多')
  const allowed = new Set(['format', 'kind', 'profile', 'dshVersion', 'updatedAt', 'plugins', 'configs'])
  for (const key of Object.keys(value)) if (!allowed.has(key)) throw new Error(`Git 清单含有未知字段 ${key}`)
  return value
}

export function serializeManifest(manifest) {
  const text = `${JSON.stringify(manifest, null, 2)}\n`
  if (Buffer.byteLength(text, 'utf8') > MAX_MANIFEST_BYTES) throw new Error('合并后的清单超过允许大小')
  parseManifest(text)
  return text
}

export function getPath(value, path) {
  let current = value
  for (const part of path) {
    if (!isPlainObject(current) || !Object.hasOwn(current, part)) return { found: false, value: undefined }
    current = current[part]
  }
  return { found: true, value: current }
}

export function setPath(target, path, value) {
  let current = target
  for (let index = 0; index < path.length - 1; index += 1) {
    const part = path[index]
    if (UNSAFE_KEYS.has(part)) throw new Error('字段路径不受支持')
    if (!isPlainObject(current[part])) current[part] = {}
    current = current[part]
  }
  const last = path.at(-1)
  if (UNSAFE_KEYS.has(last)) throw new Error('字段路径不受支持')
  current[last] = cloneJson(value)
  return target
}

/** Leaf fields in a raw config object. Plain objects recurse; arrays and scalars stay atomic. */
export function flattenLeaves(value, prefix = [], output = []) {
  if (isPlainObject(value) && Object.keys(value).length > 0) {
    for (const [key, child] of Object.entries(value)) {
      if (!UNSAFE_KEYS.has(key)) flattenLeaves(child, [...prefix, key], output)
    }
    return output
  }
  output.push({ path: prefix, value: cloneJson(value) })
  return output
}

export function sameJson(left, right) {
  return JSON.stringify(left) === JSON.stringify(right)
}

export function shortValue(value) {
  let text
  try {
    text = JSON.stringify(value)
  } catch {
    text = String(value)
  }
  if (text === undefined) text = String(value)
  return text.length > 160 ? `${text.slice(0, 157)}…` : text
}

export function findConfig(manifest, rowId) {
  return manifest.configs.find(config => config.rowId === rowId)
}

export function findConfigField(manifest, rowId, path) {
  const config = findConfig(manifest, rowId)
  if (!config) return { found: false, value: undefined }
  const key = JSON.stringify(path)
  const field = config.values.find(item => JSON.stringify(item.path) === key)
  return field ? { found: true, value: field.value } : { found: false, value: undefined }
}

export function putConfigField(manifest, rowId, name, path, value) {
  let config = findConfig(manifest, rowId)
  if (!config) {
    config = { rowId, name, values: [] }
    manifest.configs.push(config)
  } else if (config.name !== name) {
    throw new Error(`配置行 ${rowId} 在清单中属于 ${config.name}，不是 ${name}`)
  }
  const key = JSON.stringify(path)
  const existing = config.values.find(item => JSON.stringify(item.path) === key)
  if (existing) existing.value = cloneJson(value)
  else config.values.push({ path: [...path], value: cloneJson(value) })
}

export function removeConfigField(manifest, rowId, path) {
  const config = findConfig(manifest, rowId)
  if (!config) return false
  const key = JSON.stringify(path)
  const before = config.values.length
  config.values = config.values.filter(item => JSON.stringify(item.path) !== key)
  const removed = config.values.length !== before
  if (config.values.length === 0) manifest.configs = manifest.configs.filter(item => item !== config)
  return removed
}
