import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GitRepository } from '../lib/git.js'
import { emptyManifest } from '../lib/manifest.js'

const git = process.platform === 'win32' && process.env.ProgramFiles
  ? join(process.env.ProgramFiles, 'Git', 'cmd', 'git.exe')
  : 'git'

function initBare(root) {
  const bare = join(root, 'remote.git')
  const result = spawnSync(git, ['init', '--bare', '--initial-branch=main', bare], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  return bare
}

test('private manifest can initialize, read, and advance a repository', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-plugin-sync-git-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const bare = initBare(root)
  const repo = new GitRepository({ dir: join(root, 'work'), url: bare, gitPath: git })
  await repo.prepare()
  assert.equal((await repo.refresh()).empty, true)
  const manifest = emptyManifest('0.4.0-rc.1')
  manifest.plugins.push({ name: 'demo-plugin', kind: 'npm', version: '1.2.3', enabled: true })
  const first = await repo.commitAndPush(manifest, null, 'initialize')
  let remote = await repo.refresh()
  assert.equal(remote.commit, first)
  assert.equal(remote.manifest.plugins[0].version, '1.2.3')
  manifest.plugins[0].version = '1.3.0'
  const second = await repo.commitAndPush(manifest, first, 'update')
  remote = await repo.refresh()
  assert.equal(remote.commit, second)
  assert.equal(remote.manifest.plugins[0].version, '1.3.0')
})

test('a push based on an old commit is rejected without rewriting the remote', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-plugin-sync-conflict-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const bare = initBare(root)
  const first = new GitRepository({ dir: join(root, 'one'), url: bare, gitPath: git })
  const second = new GitRepository({ dir: join(root, 'two'), url: bare, gitPath: git })
  await first.prepare()
  const manifest = emptyManifest('0.4.0-rc.1')
  const base = await first.commitAndPush(manifest, null, 'initialize')
  await second.prepare()
  await second.refresh()
  manifest.updatedAt = new Date().toISOString()
  manifest.plugins.push({ name: 'one', kind: 'npm', version: '1.0.0', enabled: true })
  const accepted = await first.commitAndPush(manifest, base, 'first writer')
  const stale = emptyManifest('0.4.0-rc.1')
  stale.plugins.push({ name: 'two', kind: 'npm', version: '1.0.0', enabled: true })
  await assert.rejects(() => second.commitAndPush(stale, base, 'stale writer'), error => error.kind === 'conflict')
  const remote = await first.refresh()
  assert.equal(remote.commit, accepted)
  assert.deepEqual(remote.manifest.plugins.map(item => item.name), ['one'])
})

test('a non-sync repository with existing commits is refused', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-plugin-sync-format-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const bare = initBare(root)
  const seed = join(root, 'seed')
  await mkdir(seed)
  for (const args of [['init', '-b', 'main'], ['config', 'user.name', 'Test'], ['config', 'user.email', 'test@example.invalid']]) {
    assert.equal(spawnSync(git, ['-C', seed, ...args], { encoding: 'utf8' }).status, 0)
  }
  await writeFile(join(seed, 'README.md'), 'unrelated repository\n')
  assert.equal(spawnSync(git, ['-C', seed, 'add', 'README.md'], { encoding: 'utf8' }).status, 0)
  assert.equal(spawnSync(git, ['-C', seed, 'commit', '-m', 'unrelated'], { encoding: 'utf8' }).status, 0)
  assert.equal(spawnSync(git, ['-C', seed, 'remote', 'add', 'origin', bare], { encoding: 'utf8' }).status, 0)
  assert.equal(spawnSync(git, ['-C', seed, 'push', 'origin', 'main'], { encoding: 'utf8' }).status, 0)
  const repo = new GitRepository({ dir: join(root, 'work'), url: bare, gitPath: git })
  await repo.prepare()
  await assert.rejects(() => repo.refresh(), /不是 DSH 插件同步仓库/)
})

test('token askpass is passed through the environment and never through argv', async t => {
  if (process.platform !== 'win32') return t.skip('Windows askpass helper test')
  const root = await mkdtemp(join(tmpdir(), 'dsh-plugin-sync-askpass-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const bare = initBare(root)
  const token = 'test-token-not-real-123456'
  const repo = new GitRepository({ dir: join(root, 'work'), url: bare, token, username: 'demo-user', gitPath: git })
  await repo.prepare()
  const env = repo.environment(true)
  const result = spawnSync(git, ['credential', 'fill'], {
    input: 'protocol=https\nhost=example.invalid\n\n',
    encoding: 'utf8',
    env,
  })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /username=demo-user/)
  assert.match(result.stdout, new RegExp(`password=${token}`))
})
