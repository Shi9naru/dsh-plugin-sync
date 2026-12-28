import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, rm, mkdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SyncEngine, CREDENTIAL_KEY } from '../lib/engine.js'

const git = process.platform === 'win32' && process.env.ProgramFiles
  ? join(process.env.ProgramFiles, 'Git', 'cmd', 'git.exe')
  : 'git'

class Credentials {
  constructor() { this.records = new Map() }
  async readRecord(key) { return this.records.get(key) }
  async modifyRecord(key, mutate) {
    const next = await mutate(this.records.get(key))
    if (next !== undefined) this.records.set(key, next)
    return next
  }
  async deleteRecord(key) { this.records.delete(key) }
}

class PluginManager {
  constructor(bundles) { this.bundles = bundles; this.calls = [] }
  async listBundles() { return this.bundles.map(bundle => ({ ...bundle })) }
  async installBundle(spec, options = {}) {
    this.calls.push({ action: 'install', spec, options })
    const at = spec.lastIndexOf('@')
    const name = spec.startsWith('@') && at > 0 && spec.indexOf('@', 1) === at ? spec.slice(0, at) : spec.split('@')[0]
    const existing = this.bundles.find(bundle => bundle.name === name)
    const version = options.expected?.version ?? spec.match(/@(\d[^\s]*)$/)?.[1] ?? '1.0.0'
    const installed = {
      name, version, enabled: options.enabled !== false, availability: 'profile', installed: true,
      removable: true, optional: false, official: false, rows: [], overrides: [],
      source: spec.includes('://') || spec.startsWith('github:') ? spec : `${name}@${version}`,
    }
    if (existing) Object.assign(existing, installed)
    else this.bundles.push(installed)
    return { changed: true, application: 'applied', stage: 'install', target: name, bundle: name, version }
  }
  async removeBundle(name) {
    this.calls.push({ action: 'remove', name })
    this.bundles = this.bundles.filter(bundle => bundle.name !== name)
    return { changed: true, application: 'applied', stage: 'remove', target: name }
  }
  async setBundleEnabled(name, enabled) {
    this.calls.push({ action: 'enable', name, enabled })
    const bundle = this.bundles.find(item => item.name === name)
    if (!bundle) return { changed: false, application: 'failed', stage: 'enable', target: name, error: { code: 'unknown-plugin' } }
    bundle.enabled = enabled
    return { changed: true, application: 'applied', stage: 'enable', target: name, enabled }
  }
}

class ConfigEditor {
  constructor(rows) {
    this.rows = rows
    this.home = { layer: 'home' }
    this.profile = { layer: 'profile' }
    for (const row of rows) {
      if (row.layer === 'home') row.layer = this.home
      else if (row.layer === undefined) row.layer = this.profile
    }
  }
  configuration() { return this.rows }
  load() { return { home: this.home } }
  target(entry) { return { layer: this.rows.find(row => row.entry === entry)?.layer ?? this.profile } }
  async edit(entry, change) {
    const row = this.rows.find(item => item.entry === entry)
    if (!row) throw new Error('entry missing')
    if (row.layer === this.home) throw new Error('home layer is not editable by this profile')
    const current = structuredClone(row.entry.options.config ?? {})
    const next = change(current, structuredClone(row.inherited))
    row.entry.options.config = next
    row.override = structuredClone(next)
  }
}

function row(id, name, override, inherited = {}, layer) {
  const entry = { options: { id, name, config: { ...inherited, ...override } } }
  return { entry, override, inherited, layer }
}

function machine({ withPlugin = true, version = '1.0.0', dshVersion = '0.4.0-rc.1', installed = false, withConfig = false } = {}) {
  const bundles = [
    { name: 'dsh-plugin-sync', version: '0.1.0', enabled: true, availability: 'profile', installed: true, removable: false, source: 'file:C:/workspace/dsh-plugin-sync' },
    { name: 'dsh-optional-demo', version: '0.4.0-rc.1', enabled: true, availability: 'installation', installed: false, optional: true, removable: false },
  ]
  if (withPlugin) {
    bundles.push({
      name: 'demo-plugin', version, enabled: true, availability: installed ? 'profile' : 'profile', installed: true,
      removable: true, optional: false, official: false, source: version === '1.0.0' ? 'demo-plugin@^1.0.0' : 'demo-plugin@^1.0.0',
    })
  }
  if (withPlugin) {
    bundles.push({
      name: 'local-only-plugin', version: '0.3.0', enabled: true, availability: 'profile', installed: true,
      removable: true, optional: false, official: false, source: 'file:C:/work/local-only-plugin',
    })
  }
  const rows = [
    row('demo-config', 'demo-plugin',
      withConfig || withPlugin ? { greeting: 'hello', apiKey: 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8', localOnly: 'upload-me-only-if-selected' } : {},
      { greeting: 'default', locale: 'en', localOnly: 'keep-me' }),
    row('machine-row', 'machine-only-plugin', { path: 'C:\\Users\\someone\\tool.exe' }, {}, 'home'),
    row('self-row', 'dsh-plugin-sync', { repoUrl: 'https://example.invalid/private' }, {}, undefined),
  ]
  const credentials = new Credentials()
  const pluginManager = new PluginManager(bundles)
  const configEditor = new ConfigEditor(rows)
  const home = undefined
  const ctx = { credentials, pluginManager, configEditor }
  return { ctx, credentials, pluginManager, configEditor, bundles, rows }
}

async function createEngine(machineState, home, extra = {}) {
  machineState.ctx.profileContext = { home }
  const engine = new SyncEngine(machineState.ctx, {
    home,
    profileName: 'desktop',
    dshVersion: extra.dshVersion ?? '0.4.0-rc.1',
    gitPath: git,
    allowLocalRemote: true,
  })
  await engine.init()
  return engine
}

async function initBare(root) {
  const bare = join(root, 'remote.git')
  await mkdir(bare)
  const result = spawnSync(git, ['init', '--bare', '--initial-branch=main', bare], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  return bare
}

test('selective upload pins plugins, filters config fields, and never stores the token', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-plugin-sync-engine-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const bare = await initBare(root)
  const first = machine()
  const one = await createEngine(first, join(root, 'home-one'))
  const connected = await one.configure({ url: bare, token: 'fake-token-value' })
  assert.equal(connected.connected, true)
  assert.equal(connected.remote.plugins.length, 0)
  assert.equal(connected.local.plugins.some(item => item.name === 'dsh-plugin-sync'), false)
  assert.equal(connected.local.self.name, 'dsh-plugin-sync')
  assert.equal(connected.local.configs.some(item => item.rowId === 'self-row'), false)
  assert.equal(connected.local.configs.some(item => item.rowId === 'machine-row'), false)
  assert.ok(connected.local.skippedHome.includes('machine-row'))
  const localDemo = connected.local.plugins.find(item => item.name === 'demo-plugin')
  assert.equal(localDemo.portable, true)
  const localOnly = connected.local.plugins.find(item => item.name === 'local-only-plugin')
  assert.equal(localOnly.portable, false)
  const demoConfig = connected.local.configs.find(item => item.rowId === 'demo-config')
  const secretField = demoConfig.fields.find(field => field.pathLabel === 'apiKey')
  assert.ok(secretField.dangerous.length > 0)
  assert.equal(secretField.preview, null)

  const selection = {
    plugins: ['demo-plugin', 'dsh-optional-demo'],
    configs: [{ rowId: 'demo-config', paths: [['greeting']] }],
  }
  const preview = await one.previewUpload({ selection, expectedCommit: connected.commit })
  assert.equal(preview.blockers.length, 0)
  assert.equal(preview.changes.length, 3)
  const uploaded = await one.upload({ selection, expectedCommit: connected.commit })
  assert.equal(uploaded.status.remote.plugins.length, 2)
  const remoteConfig = uploaded.status.remote.configs.find(item => item.rowId === 'demo-config')
  assert.deepEqual(remoteConfig.fields.map(field => field.pathLabel), ['greeting'])
  const repoText = await readFile(join(root, 'home-one', 'plugin-sync', 'state.json'), 'utf8')
  assert.equal(repoText.includes('fake-token-value'), false)
  const credentialRecord = await first.credentials.readRecord(CREDENTIAL_KEY)
  assert.equal(credentialRecord.payload.token, 'fake-token-value')

  const blocked = await one.previewUpload({
    selection: { plugins: ['local-only-plugin'], configs: [] }, expectedCommit: uploaded.commit,
  })
  assert.ok(blocked.blockers.some(item => item.reason.includes('本地路径')))
  const secret = await one.previewUpload({
    selection: { plugins: [], configs: [{ rowId: 'demo-config', paths: [['apiKey']] }] }, expectedCommit: uploaded.commit,
  })
  assert.ok(secret.blockers.some(item => item.reason.includes('机密') || item.reason.includes('令牌') || item.reason.includes('密钥')))
  await assert.rejects(() => one.previewUpload({ selection, expectedCommit: '0'.repeat(40) }), /已有更新/)
})

test('a second computer restores the selected plugin and only the shared field', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-plugin-sync-restore-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const bare = await initBare(root)
  const first = machine()
  const one = await createEngine(first, join(root, 'home-one'))
  const connected = await one.configure({ url: bare })
  const selection = {
    plugins: ['demo-plugin'],
    configs: [{ rowId: 'demo-config', paths: [['greeting']] }],
  }
  const uploaded = await one.upload({ selection, expectedCommit: connected.commit })

  const second = machine({ withPlugin: false, installed: false })
  const two = await createEngine(second, join(root, 'home-two'))
  const joined = await two.configure({ url: bare, token: 'new-machine-token' })
  assert.equal(joined.remote.plugins[0].name, 'demo-plugin')
  const preview = await two.previewApply({ selection, expectedCommit: joined.commit })
  assert.equal(preview.blockers.length, 0)
  assert.ok(preview.changes.some(item => item.kind === 'install'))
  assert.ok(preview.changes.some(item => item.kind === 'config'))
  const result = await two.apply({ selection, expectedCommit: joined.commit })
  assert.ok(result.results.every(item => item.ok), JSON.stringify(result.results))
  assert.equal(second.pluginManager.calls.some(call => call.action === 'install' && call.spec === 'demo-plugin@1.0.0'), true)
  const appliedRow = second.configEditor.rows.find(item => item.entry.options.id === 'demo-config')
  assert.equal(appliedRow.entry.options.config.greeting, 'hello')
  assert.equal(appliedRow.entry.options.config.locale, 'en')
  assert.equal(appliedRow.entry.options.config.localOnly, 'keep-me')
  assert.equal(second.pluginManager.calls.some(call => call.name === 'dsh-plugin-sync'), false)
  assert.equal(second.pluginManager.calls.some(call => call.name === 'demo-plugin' && call.action === 'remove'), false)
})

test('remote deletion changes the manifest only and stale writers are refused', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-plugin-sync-delete-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const bare = await initBare(root)
  const first = machine()
  const one = await createEngine(first, join(root, 'home-one'))
  const connected = await one.configure({ url: bare })
  const uploaded = await one.upload({
    selection: { plugins: ['demo-plugin'], configs: [{ rowId: 'demo-config', paths: [['greeting']] }] },
    expectedCommit: connected.commit,
  })
  const selection = { plugins: ['demo-plugin'], configs: [{ rowId: 'demo-config', paths: [['greeting']] }] }
  const preview = await one.previewDelete({ selection, expectedCommit: uploaded.commit })
  assert.equal(preview.changes.length, 2)
  const deleted = await one.deleteRemote({ selection, expectedCommit: uploaded.commit })
  assert.equal(deleted.status.remote.plugins.length, 0)
  assert.equal(deleted.status.remote.configs.length, 0)
  assert.equal(first.pluginManager.calls.some(call => call.action === 'remove'), false)
  await assert.rejects(() => one.deleteRemote({ selection, expectedCommit: uploaded.commit }), /已有更新/)
})

test('version mismatch is blocked until explicitly acknowledged', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-plugin-sync-version-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const bare = await initBare(root)
  const one = await createEngine(machine(), join(root, 'home-one'))
  const connected = await one.configure({ url: bare })
  const uploaded = await one.upload({
    selection: { plugins: ['demo-plugin'], configs: [] }, expectedCommit: connected.commit,
  })
  const newer = await createEngine(machine({ withPlugin: false }), join(root, 'home-new'), { dshVersion: '0.5.0' })
  const joined = await newer.configure({ url: bare })
  assert.equal(joined.manifest.dshVersion, '0.4.0-rc.1')
  const selection = { plugins: ['demo-plugin'], configs: [] }
  const blocked = await newer.previewApply({ selection, expectedCommit: uploaded.commit, allowVersionChange: false })
  assert.ok(blocked.blockers.some(item => item.label === 'DSH 版本不同'))
  const accepted = await newer.previewApply({ selection, expectedCommit: uploaded.commit, allowVersionChange: true })
  assert.equal(accepted.blockers.some(item => item.label === 'DSH 版本不同'), false)
  assert.ok(accepted.warnings.some(item => item.label === 'DSH 版本不同'))
})

test('a missing or globally overridden config row is never promised as a safe write', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-plugin-sync-preview-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const bare = await initBare(root)
  const one = await createEngine(machine(), join(root, 'home-one'))
  const connected = await one.configure({ url: bare })
  const uploaded = await one.upload({
    selection: { plugins: ['demo-plugin'], configs: [{ rowId: 'demo-config', paths: [['greeting']] }] },
    expectedCommit: connected.commit,
  })

  const fresh = machine({ withPlugin: false })
  fresh.configEditor.rows = fresh.configEditor.rows.filter(item => item.entry.options.id !== 'demo-config')
  const two = await createEngine(fresh, join(root, 'home-two'))
  const joined = await two.configure({ url: bare })
  const fieldsOnly = await two.previewApply({
    selection: { plugins: [], configs: [{ rowId: 'demo-config', paths: [['greeting']] }] },
    expectedCommit: joined.commit,
  })
  assert.ok(fieldsOnly.blockers.some(item => item.label === 'demo-config' && item.reason.includes('当前没有这个配置行')))
  const together = await two.previewApply({
    selection: { plugins: ['demo-plugin'], configs: [{ rowId: 'demo-config', paths: [['greeting']] }] },
    expectedCommit: joined.commit,
  })
  assert.equal(together.blockers.length, 0)
  assert.ok(together.warnings.some(item => item.label === 'demo-config' && item.reason.includes('重启')))

  const overridden = machine({ withPlugin: true })
  overridden.configEditor.rows.find(item => item.entry.options.id === 'demo-config').layer = overridden.configEditor.home
  const three = await createEngine(overridden, join(root, 'home-three'))
  const third = await three.configure({ url: bare })
  const blocked = await three.previewApply({
    selection: { plugins: [], configs: [{ rowId: 'demo-config', paths: [['greeting']] }] },
    expectedCommit: third.commit,
  })
  assert.ok(blocked.blockers.some(item => item.reason.includes('全局设置覆盖')))
})

test('identical local state produces no apply plan', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-plugin-sync-noop-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const bare = await initBare(root)
  const one = await createEngine(machine(), join(root, 'home-one'))
  const connected = await one.configure({ url: bare })
  const uploaded = await one.upload({
    selection: { plugins: ['demo-plugin'], configs: [{ rowId: 'demo-config', paths: [['greeting']] }] },
    expectedCommit: connected.commit,
  })
  const second = machine({ withConfig: true, installed: true })
  const two = await createEngine(second, join(root, 'home-two'))
  const joined = await two.configure({ url: bare })
  const selection = { plugins: ['demo-plugin'], configs: [{ rowId: 'demo-config', paths: [['greeting']] }] }
  const again = await two.previewApply({ selection, expectedCommit: joined.commit })
  assert.equal(again.changes.length, 0)
  assert.equal(again.canProceed, false)
  assert.ok(again.warnings.some(item => item.label === '没有更改'))
  await assert.rejects(() => two.apply({ selection, expectedCommit: uploaded.commit }), /没有产生更改/)
})

test('disconnect can remove the stored token', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-plugin-sync-disconnect-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const bare = await initBare(root)
  const state = machine()
  const engine = await createEngine(state, join(root, 'home-one'))
  await engine.configure({ url: bare, token: 'temporary-fake-token' })
  assert.ok(await state.credentials.readRecord(CREDENTIAL_KEY))
  const status = await engine.disconnect({ deleteToken: true })
  assert.equal(status.connected, false)
  assert.equal(await state.credentials.readRecord(CREDENTIAL_KEY), undefined)
})
