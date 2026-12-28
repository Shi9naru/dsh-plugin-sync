/** A narrow Git driver for the one-file private sync manifest. */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { MANIFEST_FILE, parseManifest, serializeManifest } from './manifest.js'

export class SyncGitError extends Error {
  constructor(message, kind = 'git') {
    super(message)
    this.name = 'SyncGitError'
    this.kind = kind
  }
}

function candidateGit(gitPath) {
  const values = []
  if (gitPath) values.push(gitPath)
  if (process.env.DSH_PLUGIN_SYNC_GIT) values.push(process.env.DSH_PLUGIN_SYNC_GIT)
  if (process.platform === 'win32') {
    if (process.env.ProgramFiles) values.push(join(process.env.ProgramFiles, 'Git', 'cmd', 'git.exe'))
    if (process.env['ProgramFiles(x86)']) values.push(join(process.env['ProgramFiles(x86)'], 'Git', 'cmd', 'git.exe'))
    if (process.env.LOCALAPPDATA) values.push(join(process.env.LOCALAPPDATA, 'Programs', 'Git', 'cmd', 'git.exe'))
  }
  values.push('git')
  return [...new Set(values)]
}

export function resolveGitExecutable(gitPath) {
  for (const candidate of candidateGit(gitPath)) {
    if (candidate === 'git' || existsSync(candidate)) return candidate
  }
  return 'git'
}

function defaultUsername(url) {
  let host = ''
  try {
    host = new URL(url.replace(/^git\+/, '')).hostname.toLowerCase()
  } catch {
    // A GitHub shortcut has no URL authority.
  }
  if (host.endsWith('gitlab.com')) return 'oauth2'
  if (host.endsWith('github.com')) return 'x-access-token'
  return 'x-access-token'
}

function redact(text, token) {
  let value = String(text ?? '').replace(/\x1b\[[0-9;]*m/g, '')
  if (token) value = value.split(token).join('***')
  value = value.replace(/([a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi, '$1***@')
  return value
}

function classifyGitError(code, output) {
  const text = output.toLowerCase()
  if (/non-fast-forward|fetch first|\[rejected\]|cannot lock ref|stale info/.test(text)) {
    return new SyncGitError('Git 远端已有新提交。请刷新并检查差异后再试，没有覆盖远端历史。', 'conflict')
  }
  if (/authentication failed|could not read username|terminal prompts disabled|http 401|http 403|repository not found|permission denied|access denied|returned error: 401|returned error: 403/.test(text)) {
    return new SyncGitError('无法访问私有仓库。请检查仓库地址、令牌是否过期以及是否具有该仓库的内容读写权限。', 'auth')
  }
  if (/could not resolve host|unable to access|failed to connect|timed out|timeout|network is unreachable|connection refused/.test(text)) {
    return new SyncGitError('连接 Git 远端失败。请检查网络、代理和仓库地址。', 'network')
  }
  return new SyncGitError(`Git 操作失败（退出码 ${code}）：${output.split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 360)}`, 'git')
}

export class GitRepository {
  constructor(options) {
    this.dir = options.dir
    this.url = options.url
    this.branch = options.branch ?? 'main'
    this.token = options.token ?? ''
    this.username = options.username || defaultUsername(this.url)
    this.gitPath = resolveGitExecutable(options.gitPath)
    this.timeoutMs = options.timeoutMs ?? 90_000
    this.authDir = join(dirname(this.dir), 'auth')
    this.helperCmd = join(this.authDir, 'askpass.cmd')
    this.helperJs = join(this.authDir, 'askpass.cjs')
  }

  async prepare() {
    await mkdir(this.dir, { recursive: true })
    await mkdir(this.authDir, { recursive: true })
    const js = [
      "const prompt = process.argv.slice(2).join(' ');",
      "const value = /^\\s*(?:username|user\\s*name)\\b/i.test(prompt) ? process.env.DSH_PLUGIN_SYNC_USERNAME : process.env.DSH_PLUGIN_SYNC_TOKEN;",
      "if (typeof value === 'string') process.stdout.write(value);",
      '',
    ].join('\n')
    await writeFile(this.helperJs, js, { encoding: 'utf8', mode: 0o600 })
    if (process.platform === 'win32') {
      const cmd = '@echo off\r\n"%DSH_PLUGIN_SYNC_NODE%" "%DSH_PLUGIN_SYNC_ASKPASS_JS%" %*\r\n'
      await writeFile(this.helperCmd, cmd, { encoding: 'ascii', mode: 0o600 })
    } else {
      const sh = `#!/bin/sh\n"$DSH_PLUGIN_SYNC_NODE" "$DSH_PLUGIN_SYNC_ASKPASS_JS" "$@"\n`
      await writeFile(this.helperCmd, sh, { encoding: 'utf8', mode: 0o700 })
    }
    if (!existsSync(join(this.dir, '.git'))) {
      await this.run(['init', '-b', this.branch], { auth: false })
      await this.run(['remote', 'add', 'origin', this.url], { auth: false })
    } else {
      const current = await this.run(['remote', 'get-url', 'origin'], { auth: false, allowFailure: true })
      if (current.code !== 0) await this.run(['remote', 'add', 'origin', this.url], { auth: false })
      else if (current.stdout.trim() !== this.url) await this.run(['remote', 'set-url', 'origin', this.url], { auth: false })
    }
  }

  environment(auth, extra = {}) {
    const env = {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      LC_ALL: 'C',
      GIT_OPTIONAL_LOCKS: '0',
      GCM_INTERACTIVE: 'never',
      ...extra,
    }
    if (auth && this.token) {
      env.GIT_ASKPASS = this.helperCmd
      env.GIT_ASKPASS_REQUIRE = 'force'
      env.DSH_PLUGIN_SYNC_NODE = process.execPath
      env.DSH_PLUGIN_SYNC_ASKPASS_JS = this.helperJs
      env.ELECTRON_RUN_AS_NODE = '1'
      env.DSH_PLUGIN_SYNC_USERNAME = this.username
      env.DSH_PLUGIN_SYNC_TOKEN = this.token
    }
    return env
  }

  run(args, options = {}) {
    const auth = options.auth !== false
    const prefix = auth && this.token ? ['-c', 'credential.helper='] : []
    const fullArgs = [...prefix, '-C', this.dir, ...args]
    const env = this.environment(auth, options.env)
    return new Promise((resolve, reject) => {
      let child
      try {
        child = spawn(this.gitPath, fullArgs, { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
      } catch (error) {
        reject(new SyncGitError(`无法启动 Git：${redact(error?.message ?? error, this.token)}`, 'git-missing'))
        return
      }
      let stdout = ''
      let stderr = ''
      let settled = false
      let limitReached = false
      const timer = setTimeout(() => {
        if (!settled) {
          limitReached = true
          child.kill()
        }
      }, options.timeoutMs ?? this.timeoutMs)
      child.on('error', error => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        const message = error?.code === 'ENOENT'
          ? '找不到 Git。请先安装 Git for Windows，并确认 git.exe 可用。'
          : `无法启动 Git：${redact(error?.message ?? error, this.token)}`
        reject(new SyncGitError(message, 'git-missing'))
      })
      child.stdout.on('data', chunk => { if (stdout.length < 4_000_000) stdout += chunk.toString('utf8') })
      child.stderr.on('data', chunk => { if (stderr.length < 1_000_000) stderr += chunk.toString('utf8') })
      child.on('close', code => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        const safeOut = redact(stdout, this.token).trim()
        const safeErr = redact(stderr, this.token).trim()
        if (limitReached) {
          reject(new SyncGitError('Git 操作超时，请检查网络后重试。', 'network'))
          return
        }
        if (code === 0) {
          resolve({ code, stdout: safeOut, stderr: safeErr })
          return
        }
        const failure = classifyGitError(code, safeErr || safeOut)
        if (options.allowFailure) resolve({ code, stdout: safeOut, stderr: safeErr, error: failure })
        else reject(failure)
      })
      if (options.input !== undefined) child.stdin.end(options.input)
      else child.stdin.end()
    })
  }

  async refresh() {
    await this.prepare()
    const listed = await this.run(['ls-remote', 'origin'])
    const refs = listed.stdout.split('\n').map(line => line.trim()).filter(Boolean)
    const main = refs.find(line => line.endsWith(`\trefs/heads/${this.branch}`))
    if (refs.length === 0) return { empty: true, commit: null, manifest: null }
    if (!main) {
      throw new SyncGitError(`远端仓库已有内容，但找不到 ${this.branch} 分支。请使用专门的空私有仓库或已有同步清单的仓库。`, 'format')
    }
    await this.run(['fetch', '--no-tags', 'origin', `+refs/heads/${this.branch}:refs/remotes/origin/${this.branch}`])
    const commit = main.split('\t')[0]
    const manifest = await this.readManifest(commit)
    return { empty: false, commit, manifest }
  }

  async readManifest(commit) {
    const result = await this.run(['show', `${commit}:${MANIFEST_FILE}`], { auth: false, allowFailure: true })
    if (result.code !== 0) {
      throw new SyncGitError('远端仓库不是 DSH 插件同步仓库：找不到有效的清单文件。为避免覆盖现有内容，已停止。', 'format')
    }
    try {
      return parseManifest(result.stdout)
    } catch (error) {
      throw new SyncGitError(`远端清单无效：${error.message}`, 'format')
    }
  }

  async commitAndPush(manifest, parent, message) {
    const contents = serializeManifest(manifest)
    const blob = (await this.run(['hash-object', '-w', '--stdin'], { auth: false, input: contents })).stdout
    if (!/^[0-9a-f]{40,64}$/i.test(blob)) throw new SyncGitError('Git 没有返回有效的清单对象。', 'git')
    const tree = (await this.run(['mktree'], { auth: false, input: `100644 blob ${blob}\t${MANIFEST_FILE}\n` })).stdout
    const args = ['commit-tree', tree]
    if (parent) args.push('-p', parent)
    const identity = {
      GIT_AUTHOR_NAME: 'DSH Plugin Sync',
      GIT_AUTHOR_EMAIL: 'dsh-plugin-sync@localhost',
      GIT_COMMITTER_NAME: 'DSH Plugin Sync',
      GIT_COMMITTER_EMAIL: 'dsh-plugin-sync@localhost',
    }
    const commit = (await this.run(args, { auth: false, input: `${message}\n`, env: identity })).stdout
    if (!/^[0-9a-f]{40,64}$/i.test(commit)) throw new SyncGitError('Git 没有返回有效的提交对象。', 'git')
    await this.run(['push', 'origin', `${commit}:refs/heads/${this.branch}`])
    await this.run(['update-ref', `refs/remotes/origin/${this.branch}`, commit], { auth: false })
    return commit
  }
}
