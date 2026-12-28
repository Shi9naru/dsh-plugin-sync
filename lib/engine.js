/** Synchronization operations independent of the HTTP/UI transport. */
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { GitRepository, SyncGitError } from './git.js'
import {
  cloneJson, emptyManifest, findConfig, findConfigField, flattenLeaves, getPath, isPinnedGitSource,
  isPlainObject, parseManifest, pluginInstallSpec, putConfigField, removeConfigField, sameJson,
  serializeManifest, setPath, shortValue,
} from './manifest.js'
import { scanLeaf, scanValue } from './scan.js'

export const CREDENTIAL_KEY = 'dsh-plugin-sync/repo-token'
export const SELF_NAME = 'dsh-plugin-sync'
const STATE_FILE = 'state.json'
const DEFAULT_BRANCH = 'main'
const LOCAL_SOURCE = /^(?:file:|link:|portal:|workspace:|[A-Za-z]:[\\/]|\\\\|\.{1,2}[\\/]|~[\\/])/i
const GIT_HINT = /^(?:git\+|git@|ssh:|github:|gitlab:|bitbucket:)|(?:\.git(?:#.*)?$)/i

function nowIso() { return new Date().toISOString() }

function safeMessage(error) {
  const text = error instanceof Error ? error.message : String(error)
  return text.length > 1200 ? `${text.slice(0, 1197)}…` : text
}

function validRemoteUrl(value, allowLocalRemote = false) {
  if (allowLocalRemote && typeof value === 'string' && (/^[A-Za-z]:[\\/]/.test(value) || value.startsWith('file://'))) {
    return value.replace(/\/+$/, '')
  }
  if (typeof value !== 'string' || value.length < 8 || value.length > 2048 || /[\u0000-\u001f\s]/.test(value)) {
    throw new Error('请输入有效的私有仓库 HTTPS 地址')
  }
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error('私有仓库地址格式不正确')
  }
  if (url.protocol !== 'https:') throw new Error('第一版只接受 HTTPS 私有仓库地址')
  if (url.username || url.password) throw new Error('不要把用户名或令牌写进仓库地址，请在令牌栏单独提供')
  if (url.search || url.hash) throw new Error('仓库地址不能带查询参数或片段')
  return value.replace(/\/+$/, '')
}

function sourceInfo(bundle) {
  const source = typeof bundle.source === 'string' ? bundle.source : ''
  if (!source) return { portable: false, reason: '缺少可移植的安装来源' }
  if (LOCAL_SOURCE.test(source)) return { portable: false, reason: '本地路径或工作区插件无法在另一台电脑还原' }
  if (isPinnedGitSource(source)) return { portable: true, kind: 'git', source }
  if (GIT_HINT.test(source)) return { portable: false, reason: 'Git 插件必须固定到完整的 40 位提交' }
  if (/^https?:\/\//i.test(source) || source.endsWith('.tgz') || source.endsWith('.tar.gz')) {
    return { portable: false, reason: '暂只支持公开 npm 精确版本或固定提交的 Git 插件' }
  }
  if (!bundle.version) return { portable: false, reason: '插件没有可记录的版本号' }
  if (source !== bundle.name && !source.startsWith(`${bundle.name}@`)) {
    return { portable: false, reason: '暂不支持包别名或未验证的注册表来源' }
  }
  return { portable: true, kind: 'npm', spec: `${bundle.name}@${bundle.version}` }
}

function asPluginEntry(bundle, info) {
  const entry = {
    name: bundle.name,
    kind: info.kind,
    version: bundle.version,
    enabled: Boolean(bundle.enabled),
  }
  if (info.kind === 'git') entry.source = info.source
  return entry
}

function normalizeSelection(raw, { allowPlugins = true } = {}) {
  if (!isPlainObject(raw)) throw new Error('选择内容无效')
  const plugins = Array.isArray(raw.plugins) ? raw.plugins : []
  const configs = Array.isArray(raw.configs) ? raw.configs : []
  if (!allowPlugins && plugins.length > 0) throw new Error('此操作不接受插件选择')
  if (plugins.length > 500 || configs.length > 2000) throw new Error('选择内容过多')
  const pluginNames = []
  const seen = new Set()
  for (const name of plugins) {
    if (typeof name !== 'string' || name.length > 214 || seen.has(name)) throw new Error('插件选择无效或重复')
    seen.add(name)
    pluginNames.push(name)
  }
  const normalizedConfigs = []
  const seenRows = new Set()
  for (const config of configs) {
    if (!isPlainObject(config) || typeof config.rowId !== 'string' || !Array.isArray(config.paths) || config.paths.length === 0) {
      throw new Error('配置选择无效')
    }
    if (seenRows.has(config.rowId)) throw new Error('同一个配置行被重复选择')
    seenRows.add(config.rowId)
    const paths = []
    const seenPaths = new Set()
    for (const path of config.paths) {
      if (!Array.isArray(path) || path.length === 0 || path.some(part => typeof part !== 'string' || !part || part.length > 200)) {
        throw new Error('配置字段路径无效')
      }
      const key = JSON.stringify(path)
      if (seenPaths.has(key)) continue
      seenPaths.add(key)
      paths.push([...path])
    }
    if (paths.length > 0) normalizedConfigs.push({ rowId: config.rowId, paths })
  }
  return { plugins: pluginNames, configs: normalizedConfigs }
}

function fieldView(field) {
  const scan = scanLeaf(field.path, field.value)
  return {
    path: field.path,
    pathLabel: field.path.join('.'),
    preview: scan.dangerous.length > 0 ? null : shortValue(field.value),
    dangerous: scan.dangerous,
    warnings: scan.warnings,
  }
}

function changesCount(changes) {
  return changes.filter(change => change.kind !== 'warning' && change.kind !== 'info').length
}

function pluginChangeLabel(kind) {
  return {
    install: '安装插件', replace: '更换插件版本', enable: '启用插件', disable: '停用插件',
    add: '新增插件', update: '更新插件',
  }[kind] ?? '插件'
}

export class SyncEngine {
  constructor(ctx, options = {}) {
    this.ctx = ctx
    this.home = options.home ?? ctx.profileContext?.home
    if (!this.home) throw new Error('无法确定 DSH 数据目录')
    this.profileName = options.profileName ?? process.env.DSH_PROFILE ?? 'desktop'
    this.dshVersion = options.dshVersion
    this.stateDir = join(this.home, 'plugin-sync')
    this.repoDir = join(this.stateDir, 'repo')
    this.stateFile = join(this.stateDir, STATE_FILE)
    this.backupDir = join(this.stateDir, 'backups')
    this.gitPath = options.gitPath
    this.allowLocalRemote = options.allowLocalRemote === true
    this.now = options.now ?? nowIso
    this.state = null
    this.stateLoaded = false
  }

  async init() {
    this.state = await this.#loadState()
    this.stateLoaded = true
  }

  async #loadState() {
    try {
      const value = JSON.parse(await readFile(this.stateFile, 'utf8'))
      if (!isPlainObject(value) || typeof value.repoUrl !== 'string' || value.branch !== DEFAULT_BRANCH) return null
      return {
        repoUrl: value.repoUrl,
        branch: DEFAULT_BRANCH,
        username: typeof value.username === 'string' ? value.username : '',
        knownRemoteCommit: typeof value.knownRemoteCommit === 'string' ? value.knownRemoteCommit : null,
        lastFetchedAt: typeof value.lastFetchedAt === 'string' ? value.lastFetchedAt : null,
        gitPath: typeof value.gitPath === 'string' ? value.gitPath : undefined,
      }
    } catch {
      return null
    }
  }

  async #writeState(state) {
    await mkdir(this.stateDir, { recursive: true })
    const target = this.stateFile
    const temp = `${target}.${randomUUID()}.tmp`
    await writeFile(temp, `${JSON.stringify(state, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
    await rename(temp, target)
    this.state = state
  }

  async #clearState() {
    await rm(this.stateFile, { force: true })
    this.state = null
  }

  async #token() {
    const credentials = this.ctx.credentials
    if (!credentials) return ''
    const record = await credentials.readRecord(CREDENTIAL_KEY)
    if (!record) return ''
    if (record.kind === 'grant' && isPlainObject(record.payload) && typeof record.payload.token === 'string') return record.payload.token
    if (record.kind === 'api-key' && typeof record.key === 'string') return record.key
    return ''
  }

  async #setToken(token) {
    const credentials = this.ctx.credentials
    if (!credentials) throw new Error('当前 DSH 没有可用的凭据服务，无法安全保存令牌')
    if (!token) {
      await credentials.deleteRecord(CREDENTIAL_KEY)
      return
    }
    await credentials.modifyRecord(CREDENTIAL_KEY, async () => ({ kind: 'grant', payload: { token } }))
  }

  #repo(token) {
    if (!this.state?.repoUrl) throw new Error('请先连接私有仓库')
    return new GitRepository({
      dir: this.repoDir,
      url: this.state.repoUrl,
      branch: this.state.branch,
      token,
      username: this.state.username,
      gitPath: this.state.gitPath ?? this.gitPath,
    })
  }

  async #fresh(expectedCommit, { allowEmpty = false } = {}) {
    const token = await this.#token()
    const repo = this.#repo(token)
    const fresh = await repo.refresh()
    if (fresh.empty) {
      if (allowEmpty) return { repo, fresh }
      throw new SyncGitError('远端清单分支不存在。为避免覆盖其他内容，已停止；请刷新或重新连接。', 'format')
    }
    if (expectedCommit && fresh.commit !== expectedCommit) {
      throw new SyncGitError('Git 清单已有更新。请先刷新，查看最新差异后再操作。', 'conflict')
    }
    if (fresh.manifest.profile !== this.profileName) {
      throw new SyncGitError(`清单属于 ${fresh.manifest.profile} profile，当前是 ${this.profileName}。`, 'format')
    }
    return { repo, fresh }
  }

  async #localBundles() {
    if (!this.ctx.pluginManager) throw new Error('当前 DSH 没有可用的插件管理服务')
    return this.ctx.pluginManager.listBundles({})
  }

  async #localPluginsInternal() {
    const bundles = await this.#localBundles()
    const plugins = []
    let self = null
    for (const bundle of bundles) {
      if (bundle.name === SELF_NAME) {
        self = {
          name: bundle.name, version: bundle.version ?? null, enabled: Boolean(bundle.enabled),
          availability: bundle.availability, kind: 'self', portable: false, reason: '同步工具自身从公开仓库单独安装和更新',
        }
        continue
      }
      if (bundle.availability === 'profile' && bundle.installed) {
        const info = sourceInfo(bundle)
        plugins.push({
          name: bundle.name,
          version: bundle.version ?? null,
          kind: info.portable ? info.kind : 'unsupported',
          source: info.source ?? bundle.source ?? null,
          enabled: Boolean(bundle.enabled),
          portable: info.portable,
          reason: info.portable ? null : info.reason,
          installSpec: info.portable ? (info.kind === 'git' ? info.source : info.spec) : null,
          removable: Boolean(bundle.removable),
        })
        continue
      }
      if (bundle.availability === 'installation' && bundle.optional) {
        plugins.push({
          name: bundle.name, version: bundle.version ?? null, kind: 'builtin', source: null,
          enabled: Boolean(bundle.enabled), portable: true, reason: null, installSpec: null, removable: false,
        })
      }
    }
    return { plugins, self }
  }

  #configTargetHome(editor, item) {
    try {
      const loaded = editor.load()
      const target = editor.target(item.entry, loaded)
      return { known: true, home: target.layer === loaded.home }
    } catch {
      return { known: false, home: true }
    }
  }

  async #localConfigInternal() {
    const editor = this.ctx.configEditor
    if (!editor) throw new Error('当前 DSH 没有可用的配置编辑服务')
    const rows = editor.configuration()
    const configs = []
    const skippedHome = []
    for (const item of rows) {
      const name = item.entry?.options?.name
      const rowId = item.entry?.options?.id
      if (typeof rowId !== 'string' || typeof name !== 'string' || !isPlainObject(item.override)) continue
      if (name === SELF_NAME) continue
      if (Object.keys(item.override).length === 0) continue
      const target = this.#configTargetHome(editor, item)
      if (!target.known || target.home) {
        if (target.known) skippedHome.push(rowId)
        continue
      }
      const fields = flattenLeaves(item.override)
      if (fields.length === 0) continue
      configs.push({ rowId, name, fields })
    }
    return { configs, skippedHome, editor }
  }

  #publicConfig(configs) {
    return configs.map(config => ({
      rowId: config.rowId,
      name: config.name,
      fields: config.fields.map(fieldView),
    }))
  }

  async refresh() {
    if (!this.state) throw new Error('请先连接私有仓库')
    const { repo, fresh } = await this.#fresh(null)
    const next = { ...this.state, knownRemoteCommit: fresh.commit, lastFetchedAt: this.now() }
    await this.#writeState(next)
    return this.status()
  }

  async configure(args) {
    if (!isPlainObject(args)) throw new Error('连接参数无效')
    const url = validRemoteUrl(args.url, this.allowLocalRemote)
    const branch = DEFAULT_BRANCH
    const username = typeof args.username === 'string' ? args.username.trim().slice(0, 200) : ''
    const tokenProvided = typeof args.token === 'string' && args.token.trim() !== ''
    if (args.token !== undefined && typeof args.token !== 'string') throw new Error('令牌格式无效')
    const previousState = this.state
    const previousToken = await this.#token().catch(() => '')
    const reset = !previousState || previousState.repoUrl !== url
    const next = {
      repoUrl: url, branch, username, knownRemoteCommit: null, lastFetchedAt: null,
      ...(previousState?.gitPath ? { gitPath: previousState.gitPath } : {}),
    }
    if (reset && existsSync(this.repoDir)) {
      const resolved = join(this.stateDir, 'repo')
      if (resolved !== this.repoDir) throw new Error('拒绝清理意外的目录')
      await rm(resolved, { recursive: true, force: true })
    }
    await this.#writeState(next)
    try {
      if (tokenProvided) await this.#setToken(args.token.trim())
      else if (reset) await this.#setToken('')
      const token = await this.#token()
      const repo = this.#repo(token)
      const fresh = await repo.refresh()
      let commit
      if (fresh.empty) {
        if (this.dshVersion !== '0.4.0-rc.1' && !this.dshVersion) throw new Error('无法读取当前 DSH 版本')
        const manifest = emptyManifest(this.dshVersion, new Date(this.now()))
        manifest.profile = this.profileName
        commit = await repo.commitAndPush(manifest, null, '初始化 DSH 插件同步清单')
      } else {
        if (fresh.manifest.profile !== this.profileName) throw new SyncGitError('该仓库的清单属于其他 profile。', 'format')
        commit = fresh.commit
      }
      const saved = { ...next, knownRemoteCommit: commit, lastFetchedAt: this.now() }
      await this.#writeState(saved)
      return this.status()
    } catch (error) {
      if (previousState) await this.#writeState(previousState).catch(() => {})
      else await this.#clearState().catch(() => {})
      await this.#setToken(previousToken).catch(() => {})
      throw new Error(safeMessage(error))
    }
  }

  async disconnect(args) {
    if (isPlainObject(args) && args.deleteToken === true) await this.#setToken('')
    await this.#clearState()
    return this.status()
  }

  async status() {
    if (!this.stateLoaded) await this.init()
    const local = { plugins: [], self: null, configs: [], skippedHome: [] }
    let localError = null
    try {
      const plugins = await this.#localPluginsInternal()
      local.plugins = plugins.plugins
      local.self = plugins.self
    } catch (error) {
      localError = safeMessage(error)
    }
    try {
      const config = await this.#localConfigInternal()
      local.configs = this.#publicConfig(config.configs)
      local.skippedHome = config.skippedHome
    } catch (error) {
      localError = local.configs.length === 0 && local.plugins.length === 0 ? safeMessage(error) : localError
    }
    const base = {
      profile: this.profileName,
      dshVersion: this.dshVersion,
      local,
      localError,
      connected: false,
      configured: Boolean(this.state?.repoUrl),
      repoUrl: this.state?.repoUrl ?? null,
      branch: this.state?.branch ?? DEFAULT_BRANCH,
      commit: null,
      lastFetchedAt: this.state?.lastFetchedAt ?? null,
      manifest: null,
      remote: { plugins: [], configs: [] },
      error: null,
    }
    if (!this.state?.repoUrl || !this.state.knownRemoteCommit) return base
    try {
      const manifest = await this.#repo('').readManifest(this.state.knownRemoteCommit)
      if (manifest.profile !== this.profileName) throw new Error('清单不属于当前 profile')
      base.connected = true
      base.commit = this.state.knownRemoteCommit
      base.manifest = {
        dshVersion: manifest.dshVersion, updatedAt: manifest.updatedAt,
      }
      base.remote.plugins = manifest.plugins.map(plugin => ({ ...plugin }))
      base.remote.configs = manifest.configs.map(config => ({
        rowId: config.rowId,
        name: config.name,
        fields: config.values.map(fieldView),
      }))
    } catch (error) {
      base.error = safeMessage(error)
    }
    return base
  }

  async #validatedRemote(expectedCommit) {
    const { repo, fresh } = await this.#fresh(expectedCommit)
    return { repo, commit: fresh.commit, manifest: fresh.manifest }
  }

  #emptyPreview(title, commit) {
    return { title, expectedRemoteCommit: commit, changes: [], blockers: [], warnings: [], requiresVersionChange: false, canProceed: false }
  }

  #versionNeeded(manifest) {
    return manifest.dshVersion !== this.dshVersion
  }

  async previewUpload(args) {
    if (!isPlainObject(args)) throw new Error('上传参数无效')
    const selection = normalizeSelection(args.selection)
    const expectedCommit = typeof args.expectedCommit === 'string' ? args.expectedCommit : null
    const { manifest, commit } = await this.#validatedRemote(expectedCommit)
    return this.#buildUploadPreview(selection, manifest, commit, args)
  }

  async #buildUploadPreview(selection, manifest, commit, args) {
    const localPlugins = await this.#localPluginsInternal()
    const localConfig = await this.#localConfigInternal()
    const next = cloneJson(manifest)
    const changes = []
    const blockers = []
    const warnings = []
    const localPluginMap = new Map(localPlugins.plugins.map(plugin => [plugin.name, plugin]))
    for (const local of localPlugins.plugins.filter(plugin => selection.plugins.includes(plugin.name))) {
      const name = local.name
      if (!local) {
        blockers.push({ label: name, reason: localPlugins.self?.name === name ? '同步工具自身不进入同步清单' : '本机没有这个可管理的插件' })
        continue
      }
      if (!local.portable) {
        blockers.push({ label: name, reason: local.reason ?? '来源不能在其他电脑还原' })
        continue
      }
      if (local.kind === 'npm' && !local.version) {
        blockers.push({ label: name, reason: '缺少精确版本号' })
        continue
      }
      const entry = asPluginEntry(local, { kind: local.kind, source: local.source })
      const existing = next.plugins.find(plugin => plugin.name === name)
      if (!existing) {
        next.plugins.push(entry)
        changes.push({ kind: 'add', label: name, detail: `${entry.kind} ${entry.version ?? ''}`.trim() })
      } else if (!sameJson(existing, entry)) {
        const old = existing
        Object.assign(existing, entry)
        changes.push({
          kind: 'update',
          label: name,
          detail: [old.version !== entry.version ? `${old.version} → ${entry.version}` : null,
            old.enabled !== entry.enabled ? `${old.enabled ? '启用' : '停用'} → ${entry.enabled ? '启用' : '停用'}` : null,
            old.source !== entry.source ? '安装来源已更新' : null].filter(Boolean).join('；') || '同步字段已更新',
        })
      }
    }
    const localConfigMap = new Map(localConfig.configs.map(config => [config.rowId, config]))
    for (const selected of selection.configs) {
      const localRow = localConfigMap.get(selected.rowId)
      if (!localRow) {
        blockers.push({ label: selected.rowId, reason: '本机没有这个可共享的显式配置行，或它由本机全局设置覆盖' })
        continue
      }
      for (const path of selected.paths) {
        const field = localRow.fields.find(item => sameJson(item.path, path))
        if (!field) {
          blockers.push({ label: `${selected.rowId}.${path.join('.')}`, reason: '本机已不存在该配置字段，请刷新后重选' })
          continue
        }
        const scan = scanLeaf(path, field.value)
        const label = `${selected.rowId}.${path.join('.')}`
        if (scan.dangerous.length > 0) {
          blockers.push({ label, reason: scan.dangerous.join('；') })
          continue
        }
        for (const reason of scan.warnings) warnings.push({ label, reason })
        const before = findConfigField(next, selected.rowId, path)
        if (!before.found) {
          putConfigField(next, selected.rowId, localRow.name, path, field.value)
          changes.push({ kind: 'add', label, detail: `新增配置 ${shortValue(field.value)}` })
        } else if (!sameJson(before.value, field.value)) {
          putConfigField(next, selected.rowId, localRow.name, path, field.value)
          changes.push({ kind: 'update', label, detail: `${shortValue(before.value)} → ${shortValue(field.value)}` })
        }
      }
    }
    const requiresVersionChange = this.#versionNeeded(manifest)
    if (requiresVersionChange) {
      warnings.push({ label: 'DSH 版本', reason: `远端记录 ${manifest.dshVersion}，本机是 ${this.dshVersion}；上传会把清单版本改为本机版本` })
    }
    if (changes.length === 0 && blockers.length === 0) warnings.push({ label: '没有更改', reason: '所选内容与 Git 清单一致，无需上传' })
    next.dshVersion = this.dshVersion
    next.updatedAt = this.now()
    const allowVersionChange = args.allowVersionChange === true
    if (requiresVersionChange && !allowVersionChange) {
      blockers.push({ label: 'DSH 版本不同', reason: '请确认把清单更新为当前 DSH 版本' })
    }
    try {
      serializeManifest(next)
    } catch (error) {
      blockers.push({ label: '清单校验', reason: safeMessage(error) })
    }
    return {
      title: '上传所选到私有 Git 仓库', expectedRemoteCommit: commit, changes, warnings, blockers,
      requiresVersionChange, canProceed: blockers.length === 0 && changes.length > 0,
    }
  }

  async upload(args) {
    if (!isPlainObject(args)) throw new Error('上传参数无效')
    const selection = normalizeSelection(args.selection)
    const expectedCommit = typeof args.expectedCommit === 'string' ? args.expectedCommit : null
    const { repo, manifest, commit } = await this.#validatedRemote(expectedCommit)
    const preview = await this.#buildUploadPreview(selection, manifest, commit, args)
    if (preview.blockers.length > 0) throw new Error(preview.blockers.map(item => `${item.label}：${item.reason}`).join('\n'))
    if (preview.changes.length === 0) throw new Error('所选内容没有产生更改')
    const next = cloneJson(manifest)
    const localPlugins = await this.#localPluginsInternal()
    for (const local of localPlugins.plugins.filter(plugin => selection.plugins.includes(plugin.name))) {
      const name = local.name
      const entry = asPluginEntry(local, { kind: local.kind, source: local.source })
      const existing = next.plugins.find(plugin => plugin.name === name)
      if (existing) Object.assign(existing, entry)
      else next.plugins.push(entry)
    }
    const localConfig = new Map((await this.#localConfigInternal()).configs.map(config => [config.rowId, config]))
    for (const selected of selection.configs) {
      const row = localConfig.get(selected.rowId)
      for (const path of selected.paths) {
        const field = row.fields.find(item => sameJson(item.path, path))
        if (!field) throw new Error('本机配置在预览后已变化，请重新预览')
        putConfigField(next, selected.rowId, row.name, path, field.value)
      }
    }
    next.dshVersion = this.dshVersion
    next.updatedAt = this.now()
    const message = `同步 ${selection.plugins.length} 个插件和 ${selection.configs.reduce((n, c) => n + c.paths.length, 0)} 个配置字段`
    const pushed = await repo.commitAndPush(next, commit, message)
    await this.#writeState({ ...this.state, knownRemoteCommit: pushed, lastFetchedAt: this.now() })
    return { commit: pushed, status: await this.status(), message: '已上传并推送到私有 Git 仓库' }
  }

  async previewApply(args) {
    if (!isPlainObject(args)) throw new Error('同步参数无效')
    const selection = normalizeSelection(args.selection)
    const expectedCommit = typeof args.expectedCommit === 'string' ? args.expectedCommit : null
    const { manifest, commit } = await this.#validatedRemote(expectedCommit)
    return this.#buildApplyPreview(selection, manifest, commit, args)
  }

  async #buildApplyPreview(selection, manifest, commit, args) {
    const local = await this.#localPluginsInternal()
    const map = new Map(local.plugins.map(plugin => [plugin.name, plugin]))
    const currentRows = new Map()
    try {
      for (const item of this.ctx.configEditor.configuration()) {
        currentRows.set(item.entry.options.id, item)
      }
    } catch { /* The apply step reports an unavailable configuration service. */ }
    const changes = []
    const blockers = []
    const warnings = []
    for (const name of selection.plugins) {
      const remote = manifest.plugins.find(plugin => plugin.name === name)
      if (!remote) {
        blockers.push({ label: name, reason: 'Git 清单中已没有这个插件，请刷新' })
        continue
      }
      const current = map.get(name)
      if (remote.kind === 'builtin') {
        if (!current || current.kind !== 'builtin') {
          blockers.push({ label: name, reason: '本机没有这个可切换的 DSH 自带可选插件' })
        } else if (current.enabled !== remote.enabled) {
          changes.push({ kind: remote.enabled ? 'enable' : 'disable', label: name, detail: `${remote.enabled ? '启用' : '停用'}（${remote.version ?? '内置'}）` })
        }
        continue
      }
      if (!remote.version) {
        blockers.push({ label: name, reason: '清单没有精确版本号' })
        continue
      }
      if (current && current.kind === 'builtin') {
        blockers.push({ label: name, reason: 'DSH 安装包已自带同名插件，不能覆盖成本地版本' })
        continue
      }
      if (current && !current.portable) {
        blockers.push({ label: name, reason: `本机同名插件来源不可移植（${current.reason ?? '未知原因'}），请先在本机处理它` })
        continue
      }
      if (!current || !current.portable) {
        changes.push({ kind: 'install', label: name, detail: `安装 ${remote.kind === 'git' ? '固定提交' : remote.version}（${remote.enabled ? '启用' : '停用'}）` })
        continue
      }
      if (remote.kind !== current.kind || (remote.kind === 'npm' && current.version !== remote.version) || (remote.kind === 'git' && current.source !== remote.source)) {
        changes.push({ kind: 'replace', label: name, detail: `${current.version ?? '未知版本'} → ${remote.version}；将先移除旧版本再安装` })
      } else if (current.enabled !== remote.enabled) {
        changes.push({ kind: remote.enabled ? 'enable' : 'disable', label: name, detail: remote.enabled ? '启用插件' : '停用插件' })
      }
    }
    for (const selected of selection.configs) {
      const remoteRow = findConfig(manifest, selected.rowId)
      if (!remoteRow) {
        blockers.push({ label: selected.rowId, reason: 'Git 清单中已没有这个配置行，请刷新' })
        continue
      }
      const currentRow = currentRows.get(selected.rowId)
      if (!currentRow) {
        if (!selection.plugins.includes(remoteRow.name)) {
          blockers.push({
            label: selected.rowId,
            reason: '本机当前没有这个配置行；请先安装并启用所属插件，等待该行生效后再同步这些字段',
          })
          continue
        }
        warnings.push({
          label: selected.rowId,
          reason: '所属插件同时被选中：将先安装或启用。若 DSH 要求重启才让配置行生效，这些字段会留到重启后重试',
        })
      }
      if (currentRow && currentRow.entry.options.name !== remoteRow.name) {
        blockers.push({ label: selected.rowId, reason: `本机配置行属于 ${currentRow.entry.options.name}，与清单 ${remoteRow.name} 不同` })
        continue
      }
      if (currentRow) {
        const target = this.#configTargetHome(this.ctx.configEditor, currentRow)
        if (!target.known) {
          blockers.push({ label: selected.rowId, reason: '无法确认该配置的写入层，已拒绝以免改动全局设置' })
          continue
        }
        if (target.home) {
          blockers.push({ label: selected.rowId, reason: '该配置行由 DSH 全局设置覆盖，不能写入共享值' })
          continue
        }
      }
      for (const path of selected.paths) {
        const field = remoteRow.values.find(item => sameJson(item.path, path))
        if (!field) {
          blockers.push({ label: `${selected.rowId}.${path.join('.')}`, reason: 'Git 清单中已没有这个字段，请刷新' })
          continue
        }
        const scan = scanLeaf(path, field.value)
        const label = `${selected.rowId}.${path.join('.')}`
        if (scan.dangerous.length > 0) blockers.push({ label, reason: scan.dangerous.join('；') })
        else {
          for (const reason of scan.warnings) warnings.push({ label, reason })
          const current = currentRow ? getPath(currentRow.entry.options.config ?? {}, path) : { found: false, value: undefined }
          if (current.found && sameJson(current.value, field.value)) continue
          changes.push({
            kind: 'config', label,
            detail: `${current.found ? shortValue(current.value) : '未设置'} → ${shortValue(field.value)}`,
          })
        }
      }
    }
    const requiresVersionChange = this.#versionNeeded(manifest)
    if (requiresVersionChange) {
      blockers.push({ label: 'DSH 版本不同', reason: `清单记录 ${manifest.dshVersion}，本机是 ${this.dshVersion}；只有明确确认后才可继续` })
    }
    const allowVersionChange = args.allowVersionChange === true
    if (requiresVersionChange && allowVersionChange) {
      blockers.splice(blockers.findIndex(item => item.label === 'DSH 版本不同'), 1)
      warnings.push({ label: 'DSH 版本不同', reason: '已确认承担版本差异风险；仍会执行当前 DSH 的配置和插件校验' })
    }
    if (changes.length === 0 && blockers.length === 0) warnings.push({ label: '没有更改', reason: '本机已经符合所选清单内容' })
    return {
      title: '同步所选到本机', expectedRemoteCommit: commit, changes, warnings, blockers,
      requiresVersionChange, canProceed: blockers.length === 0 && changes.length > 0,
    }
  }

  async apply(args) {
    if (!isPlainObject(args)) throw new Error('同步参数无效')
    const selection = normalizeSelection(args.selection)
    const expectedCommit = typeof args.expectedCommit === 'string' ? args.expectedCommit : null
    const { manifest, commit } = await this.#validatedRemote(expectedCommit)
    const preview = await this.#buildApplyPreview(selection, manifest, commit, args)
    if (preview.blockers.length > 0) throw new Error(preview.blockers.map(item => `${item.label}：${item.reason}`).join('\n'))
    if (preview.changes.length === 0) throw new Error('所选内容没有产生更改')
    const backup = await this.#backupSelection(selection, manifest)
    const results = []
    const failedPlugins = new Set()
    const restartPlugins = new Set()
    const remotePlugins = manifest.plugins.filter(plugin => selection.plugins.includes(plugin.name))
    let currentPlugins = (await this.#localPluginsInternal()).plugins
    for (const remote of remotePlugins) {
      const current = currentPlugins.find(plugin => plugin.name === remote.name)
      try {
        const result = await this.#applyPlugin(remote, current)
        if (result) {
          results.push(result)
          if (!result.ok) failedPlugins.add(remote.name)
          if (result.restartRequired) restartPlugins.add(remote.name)
        }
      } catch (error) {
        results.push({ ok: false, title: remote.name, detail: safeMessage(error) })
        failedPlugins.add(remote.name)
      }
      try { currentPlugins = (await this.#localPluginsInternal()).plugins } catch { /* The prior list remains useful for reporting. */ }
    }
    for (const selected of selection.configs) {
      const remoteRow = findConfig(manifest, selected.rowId)
      if (!remoteRow) continue
      if (failedPlugins.has(remoteRow.name)) {
        results.push({ ok: false, title: selected.rowId, detail: '跳过：所属插件未能安装、升级或启用' })
        continue
      }
      if (restartPlugins.has(remoteRow.name)) {
        results.push({ ok: false, title: selected.rowId, detail: '待重启：所属插件已保存变更，需要重启 DSH 后重新同步这些配置字段' })
        continue
      }
      try {
        const result = await this.#applyConfig(selected, remoteRow)
        results.push(result)
      } catch (error) {
        results.push({ ok: false, title: selected.rowId, detail: safeMessage(error) })
      }
    }
    return { backup: backup.name, commit, results }
  }

  async #applyPlugin(remote, current) {
    const manager = this.ctx.pluginManager
    if (!manager) throw new Error('当前 DSH 没有可用的插件管理服务')
    if (remote.kind === 'builtin') {
      if (!current || current.kind !== 'builtin') throw new Error('本机没有这个 DSH 自带可选插件')
      if (current.enabled === remote.enabled) return null
      const result = await manager.setBundleEnabled(remote.name, remote.enabled)
      this.#assertChange(result, remote.enabled ? '启用' : '停用')
      return {
        ok: true, title: remote.name, detail: `${remote.enabled ? '已启用' : '已停用'}${this.#applicationSuffix(result)}`,
        restartRequired: result.application === 'restart-required',
      }
    }
    const spec = pluginInstallSpec(remote)
    const enabled = remote.enabled
    let previous = null
    if (current && current.portable && current.kind !== 'builtin') {
      const sameSource = remote.kind === current.kind && (remote.kind === 'npm'
        ? current.version === remote.version
        : current.source === remote.source)
      if (sameSource) {
        if (current.enabled === enabled) return null
        const result = await manager.setBundleEnabled(remote.name, enabled)
        this.#assertChange(result, enabled ? '启用' : '停用')
        return {
          ok: true, title: remote.name, detail: `${enabled ? '已启用' : '已停用'}${this.#applicationSuffix(result)}`,
          restartRequired: result.application === 'restart-required',
        }
      }
      previous = current
      try {
        const removed = await manager.removeBundle(remote.name)
        this.#assertChange(removed, '移除旧版本')
      } catch (error) {
        return { ok: false, title: remote.name, detail: `无法移除旧版本：${safeMessage(error)}` }
      }
    }
    try {
      const result = await manager.installBundle(spec, {
        enabled,
        saveExact: remote.kind === 'npm',
        expected: { name: remote.name, version: remote.version },
      })
      this.#assertChange(result, '安装')
      let detail = `已安装 ${remote.version}${this.#applicationSuffix(result)}`
      if (result.version && result.version !== remote.version) detail += `；实际版本 ${result.version} 与清单不同`
      if (Array.isArray(result.pendingBuilds) && result.pendingBuilds.length > 0) {
        detail += `；需要在本机明确授权构建脚本：${result.pendingBuilds.join('、')}`
      }
      return { ok: true, title: remote.name, detail, restartRequired: result.application === 'restart-required' }
    } catch (error) {
      let rollback = ''
      if (previous?.portable) {
        try {
          const oldSpec = previous.kind === 'npm' ? `${previous.name}@${previous.version}` : previous.source
          const restored = await manager.installBundle(oldSpec, { enabled: previous.enabled, saveExact: previous.kind === 'npm' })
          rollback = restored.application === 'failed' ? '；旧版本回退也未成功' : '；已尝试恢复旧版本'
        } catch {
          rollback = '；旧版本回退失败'
        }
      }
      return { ok: false, title: remote.name, detail: `安装失败：${safeMessage(error)}${rollback}` }
    }
  }

  #assertChange(result, action) {
    if (!result) throw new Error(`${action}没有返回结果`)
    if (result.application === 'failed' || result.application === 'cancelled' || result.application === 'overridden' || result.error) {
      const error = result.error
      const detail = error ? `${error.code}${error.diagnostic ? `：${error.diagnostic}` : ''}` : result.application
      throw new Error(`${action}未完成：${detail}${result.pendingBuilds?.length ? `；待批准构建脚本：${result.pendingBuilds.join('、')}` : ''}`)
    }
  }

  #applicationSuffix(result) {
    if (result.application === 'restart-required') return '，需要重启 DSH 后才生效'
    return ''
  }

  async #applyConfig(selected, remoteRow) {
    const editor = this.ctx.configEditor
    if (!editor) throw new Error('当前 DSH 没有可用的配置编辑服务')
    const rows = editor.configuration()
    const item = rows.find(row => row.entry?.options?.id === selected.rowId)
    if (!item) throw new Error('DSH 当前没有这个可编辑的配置行，可能所属插件未安装或需要重启')
    if (item.entry.options.name !== remoteRow.name) throw new Error(`配置行的所属插件是 ${item.entry.options.name}，与清单 ${remoteRow.name} 不同`)
    const target = this.#configTargetHome(editor, item)
    if (!target.known) throw new Error('无法确认配置写入层，已拒绝以免修改全局设置')
    if (target.home) throw new Error('该配置行由 DSH 全局设置覆盖，不能用共享值改写；请先在全局设置中处理')
    const values = []
    for (const path of selected.paths) {
      const field = remoteRow.values.find(value => sameJson(value.path, path))
      if (!field) throw new Error(`Git 清单中缺少字段 ${path.join('.')}`)
      const scan = scanLeaf(path, field.value)
      if (scan.dangerous.length > 0) throw new Error(`字段 ${path.join('.')} 疑似含有机密：${scan.dangerous.join('；')}`)
      values.push(field)
    }
    let changed = false
    await editor.edit(item.entry, current => {
      const next = cloneJson(current ?? {})
      for (const field of values) {
        const existing = getPath(next, field.path)
        if (!existing.found || !sameJson(existing.value, field.value)) {
          setPath(next, field.path, field.value)
          changed = true
        }
      }
      return next
    })
    if (!changed) return { ok: true, title: selected.rowId, detail: '本机配置已经相同' }
    return { ok: true, title: selected.rowId, detail: `已写入 ${values.length} 个字段` }
  }

  async #backupSelection(selection, manifest) {
    await mkdir(this.backupDir, { recursive: true })
    const stamp = this.now().replace(/[:.]/g, '-')
    const name = `${stamp}-${randomUUID().slice(0, 8)}.json`
    const local = await this.#localPluginsInternal()
    const configs = []
    try {
      const rows = this.ctx.configEditor.configuration()
      for (const selected of selection.configs) {
        const item = rows.find(row => row.entry?.options?.id === selected.rowId)
        if (!item) continue
        const values = []
        for (const path of selected.paths) {
          const found = getPath(item.override, path)
          if (found.found) values.push({ path, value: cloneJson(found.value) })
        }
        if (values.length > 0) configs.push({ rowId: selected.rowId, name: item.entry.options.name, values })
      }
    } catch { /* Plugin state was still backed up. */ }
    const data = {
      format: 1, createdAt: this.now(), commit: this.state?.knownRemoteCommit ?? null,
      remoteDshVersion: manifest.dshVersion,
      plugins: local.plugins.filter(plugin => selection.plugins.includes(plugin.name)).map(plugin => ({
        name: plugin.name, version: plugin.version, kind: plugin.kind, source: plugin.source, enabled: plugin.enabled,
      })),
      configs,
    }
    const target = join(this.backupDir, name)
    await writeFile(target, `${JSON.stringify(data, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
    return { name, path: target }
  }

  async previewDelete(args) {
    if (!isPlainObject(args)) throw new Error('删除参数无效')
    const selection = normalizeSelection(args.selection)
    const expectedCommit = typeof args.expectedCommit === 'string' ? args.expectedCommit : null
    const { manifest, commit } = await this.#validatedRemote(expectedCommit)
    return this.#buildDeletePreview(selection, manifest, commit)
  }

  #buildDeletePreview(selection, manifest, commit) {
    const changes = []
    const blockers = []
    for (const name of selection.plugins) {
      const remote = manifest.plugins.find(plugin => plugin.name === name)
      if (!remote) blockers.push({ label: name, reason: 'Git 清单中已经没有这个插件，请刷新' })
      else changes.push({ kind: 'remove', label: name, detail: '从 Git 清单移除；不会自动卸载其他电脑上的插件' })
    }
    for (const selected of selection.configs) {
      const row = findConfig(manifest, selected.rowId)
      if (!row) {
        blockers.push({ label: selected.rowId, reason: 'Git 清单中已经没有这个配置行，请刷新' })
        continue
      }
      for (const path of selected.paths) {
        if (!row.values.some(field => sameJson(field.path, path))) {
          blockers.push({ label: `${selected.rowId}.${path.join('.')}`, reason: 'Git 清单中已经没有这个字段，请刷新' })
        } else {
          changes.push({ kind: 'remove', label: `${selected.rowId}.${path.join('.')}`, detail: '从 Git 清单移除这个共享字段；不会删除任何电脑的本机值' })
        }
      }
    }
    return {
      title: '从 Git 清单移除所选项目', expectedRemoteCommit: commit, changes, warnings: [], blockers,
      requiresVersionChange: false, canProceed: blockers.length === 0 && changes.length > 0,
    }
  }

  async deleteRemote(args) {
    if (!isPlainObject(args)) throw new Error('删除参数无效')
    const selection = normalizeSelection(args.selection)
    const expectedCommit = typeof args.expectedCommit === 'string' ? args.expectedCommit : null
    const { repo, manifest, commit } = await this.#validatedRemote(expectedCommit)
    const preview = this.#buildDeletePreview(selection, manifest, commit)
    if (preview.blockers.length > 0) throw new Error(preview.blockers.map(item => `${item.label}：${item.reason}`).join('\n'))
    if (preview.changes.length === 0) throw new Error('没有选择要删除的 Git 项目')
    const next = cloneJson(manifest)
    next.plugins = next.plugins.filter(plugin => !selection.plugins.includes(plugin.name))
    for (const selected of selection.configs) {
      for (const path of selected.paths) removeConfigField(next, selected.rowId, path)
    }
    next.updatedAt = this.now()
    const pushed = await repo.commitAndPush(next, commit, `从共享清单移除 ${preview.changes.length} 项`)
    await this.#writeState({ ...this.state, knownRemoteCommit: pushed, lastFetchedAt: this.now() })
    return { commit: pushed, status: await this.status(), message: '已从 Git 清单移除；本机和其他电脑的现有安装没有被自动卸载' }
  }
}
