/** Host activation for the private-repository plugin and configuration sync. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SyncEngine } from './lib/engine.js'

export const inject = ['connection', 'pluginManager', 'configEditor', 'credentials', 'profileContext']

const MAX_REQUEST_BYTES = 256 * 1024
const METHODS = new Set([
  'status', 'configure', 'refresh', 'disconnect', 'previewUpload', 'upload',
  'previewApply', 'apply', 'previewDelete', 'deleteRemote',
])

function readRuntimeVersion() {
  try {
    const dir = process.env.DSH_INSTALL_DIR
    if (dir) return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version
  } catch { /* The packaging metadata remains available without this hint. */ }
  return process.env.DSH_VERSION || 'unknown'
}

export function apply(ctx) {
  const engine = new SyncEngine(ctx, {
    dshVersion: ctx.profileContext?.runtimeVersion || readRuntimeVersion(),
    profileName: ctx.profileContext?.name || process.env.DSH_PROFILE || 'desktop',
  })
  let tail = Promise.resolve()
  const serialized = action => {
    const run = tail.then(action, action)
    tail = run.catch(() => {})
    return run
  }

  // A dedicated authenticated RPC channel avoids numerical Remote code
  // generation for this plain-JavaScript plugin. Only the local owner Peer may
  // invoke it; Host-side serialization also protects work from separate windows.
  const failure = (code, message) => ({ ok: false, error: { code, message, details: {} } })
  const handler = async (endpoint, payload, _signal, peer) => {
    if (peer?.principal?.kind !== 'owner') return failure('plugin-sync/forbidden', '只有本机所有者可以操作插件同步')
    if (!METHODS.has(endpoint)) return failure('plugin-sync/invalid-operation', '不支持的同步操作')
    const args = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {}
    let size
    try { size = Buffer.byteLength(JSON.stringify(args), 'utf8') } catch { size = Infinity }
    if (size > MAX_REQUEST_BYTES) return failure('plugin-sync/request-too-large', '请求内容过大')
    try {
      const value = await serialized(async () => {
        await engine.init()
        return engine[endpoint](args)
      })
      return { ok: true, value }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return failure('plugin-sync/failed', message)
    }
  }
  ctx.connection.rpc.handle('/plugin-sync', handler)
}
