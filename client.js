window.__ModuleLoader__.load({
  id: 'dsh-plugin-sync',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useRef, useState } = React

    const CSS = `
.dsh-ps{--ps-gap:12px;color:var(--dsw-alias-label-primary);max-width:960px;width:100%;font-size:14px;line-height:1.5;padding-bottom:28px}
.dsh-ps *{box-sizing:border-box}
.dsh-ps h2{font-size:21px;line-height:1.3;margin:0 0 4px;font-weight:650}
.dsh-ps h3{font-size:15px;margin:0;font-weight:600}
.dsh-ps p{margin:0}
.dsh-ps code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px;overflow-wrap:anywhere}
.dsh-ps-sub{color:var(--dsw-alias-label-secondary);font-size:13px;margin-top:4px}
.dsh-ps-card{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:10px;padding:16px;margin-top:14px}
.dsh-ps-connect{margin-top:16px}
.dsh-ps-form{display:grid;gap:12px;margin-top:14px}
.dsh-ps-label{display:grid;gap:6px;font-size:13px;color:var(--dsw-alias-label-primary)}
.dsh-ps-label small{color:var(--dsw-alias-label-secondary);font-weight:400}
.dsh-ps-input{width:100%;min-height:36px;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);padding:7px 10px;font:inherit;outline:none}
.dsh-ps-input:focus-visible,.dsh-ps-btn:focus-visible,.dsh-ps-tab:focus-visible,.dsh-ps-check:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsh-ps-btn{appearance:none;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);min-height:34px;padding:6px 12px;font:inherit;font-weight:550;cursor:pointer;white-space:nowrap}
.dsh-ps-btn:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary)}
.dsh-ps-btn:disabled{opacity:.45;cursor:not-allowed}
.dsh-ps-primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.dsh-ps-danger{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.dsh-ps-link{border:0;background:transparent;color:var(--dsw-alias-label-secondary);padding:4px;text-decoration:underline;cursor:pointer;font:inherit}
.dsh-ps-row-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.dsh-ps-spacer{flex:1}
.dsh-ps-tabs{display:flex;gap:4px;border-bottom:1px solid var(--dsw-alias-border-l1);margin-top:16px}
.dsh-ps-tab{appearance:none;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary);padding:9px 12px;font:inherit;cursor:pointer;margin-bottom:-1px}
.dsh-ps-tab[aria-selected="true"]{color:var(--dsw-alias-label-primary);border-bottom-color:var(--dsw-alias-brand-primary);font-weight:600}
.dsh-ps-banner{border-radius:8px;padding:10px 12px;margin-top:12px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);white-space:pre-wrap}
.dsh-ps-banner[data-kind="error"]{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.dsh-ps-banner[data-kind="success"]{border-color:var(--dsw-alias-state-success-primary)}
.dsh-ps-banner[data-kind="warn"]{border-color:var(--dsw-alias-state-warn-primary)}
.dsh-ps-head{display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap}
.dsh-ps-meta{color:var(--dsw-alias-label-secondary);font-size:12px;margin-top:5px;overflow-wrap:anywhere}
.dsh-ps-section{margin-top:18px}
.dsh-ps-section-head{display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap}
.dsh-ps-count{color:var(--dsw-alias-label-secondary);font-size:12px;font-weight:400}
.dsh-ps-list{display:grid;gap:8px}
.dsh-ps-row{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:10px 12px;background:var(--dsw-alias-bg-layer-1)}
.dsh-ps-row.is-muted{opacity:.65}
.dsh-ps-check{width:16px;height:16px;margin:3px 0 0;accent-color:var(--dsw-alias-brand-primary);flex:0 0 auto}
.dsh-ps-main{flex:1;min-width:0}
.dsh-ps-title{display:flex;align-items:center;gap:8px;flex-wrap:wrap;overflow-wrap:anywhere}
.dsh-ps-name{font-weight:600;overflow-wrap:anywhere}
.dsh-ps-tag{display:inline-flex;align-items:center;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;padding:1px 7px;font-size:11px;color:var(--dsw-alias-label-secondary);font-weight:500;white-space:nowrap}
.dsh-ps-tag[data-kind="good"]{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.dsh-ps-tag[data-kind="warn"]{color:var(--dsw-alias-state-warn-primary);border-color:var(--dsw-alias-state-warn-primary)}
.dsh-ps-tag[data-kind="error"]{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.dsh-ps-detail{color:var(--dsw-alias-label-secondary);font-size:12px;margin-top:3px;overflow-wrap:anywhere}
.dsh-ps-block{color:var(--dsw-alias-state-error-primary);font-size:12px;margin-top:4px}
.dsh-ps-warning{color:var(--dsw-alias-state-warn-primary);font-size:12px;margin-top:4px}
.dsh-ps-empty{border:1px dashed var(--dsw-alias-border-l2);border-radius:8px;padding:18px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:13px}
.dsh-ps-toolbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:16px;padding-top:14px;border-top:1px solid var(--dsw-alias-border-l1)}
.dsh-ps-progress{height:3px;border-radius:2px;margin-top:12px;overflow:hidden;background:var(--dsw-alias-bg-layer-2)}
.dsh-ps-progress:after{content:"";display:block;height:100%;width:35%;background:var(--dsw-alias-brand-primary);animation:dsh-ps-slide 1.2s ease-in-out infinite}
@keyframes dsh-ps-slide{0%{transform:translateX(-110%)}100%{transform:translateX(310%)}}
@media (prefers-reduced-motion:reduce){.dsh-ps-progress:after{animation:none;width:100%;opacity:.5}}
.dsh-ps-overlay{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:24px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 28%,transparent)}
.dsh-ps-dialog{width:min(620px,100%);max-height:min(720px,90vh);display:flex;flex-direction:column;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);border-radius:12px;box-shadow:0 18px 60px color-mix(in srgb,var(--dsw-alias-label-primary) 24%,transparent)}
.dsh-ps-dialog-head{padding:16px 18px 10px}
.dsh-ps-dialog-body{padding:0 18px 12px;overflow:auto}
.dsh-ps-dialog-foot{display:flex;gap:8px;justify-content:flex-end;padding:12px 18px 16px;border-top:1px solid var(--dsw-alias-border-l1);flex-wrap:wrap}
.dsh-ps-changes{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:8px}
.dsh-ps-changes li{border:1px solid var(--dsw-alias-border-l1);border-radius:7px;padding:8px 10px;background:var(--dsw-alias-bg-layer-1);overflow-wrap:anywhere}
.dsh-ps-change-label{font-weight:600;margin-right:6px}
.dsh-ps-kv{color:var(--dsw-alias-label-secondary);font-size:12px}
.dsh-ps-result-ok{color:var(--dsw-alias-state-success-primary)}
.dsh-ps-result-fail{color:var(--dsw-alias-state-error-primary)}
.dsh-ps-inline{display:flex;align-items:flex-start;gap:8px;margin-top:10px}
.dsh-ps-hidden-input{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
`

    const TEXT = {
      en: {
        title: 'Plugin sync', subtitle: 'Choose which plugins and shared settings follow you through a private Git repository.',
        gitTab: 'Git manifest', localTab: 'This computer',
        connectTitle: 'Connect the private repository', connectDesc: 'Create an empty private repository on your Git host, then enter its HTTPS address and a token limited to that repository. The token stays in DSH credentials and is never written to the repository.',
        repoLabel: 'Private repository HTTPS address', repoPlaceholder: 'https://github.com/you/dsh-sync-data',
        tokenLabel: 'Access token', tokenPlaceholder: 'Repository-scoped token; may be blank when system Git credentials already work',
        usernameLabel: 'Git username', optional: 'optional', usernamePlaceholder: 'Leave blank to choose a default for the host',
        connect: 'Connect', connecting: 'Connecting…',
        tokenNote: 'Only the repository address and non-secret connection state are kept locally. The plugin itself is installed from its public repository and is never placed in this manifest.',
        refresh: 'Refresh Git', refreshing: 'Refreshing…', disconnect: 'Disconnect',
        commit: 'Commit', fetched: 'Last refreshed',
        syncOptions: 'Select what to apply locally, preview the changes, then confirm.',
        uploadOptions: 'Only explicitly selected plugins and settings fields are uploaded. Secrets are blocked.',
        plugins: 'Plugins', settings: 'Settings fields', selectAll: 'Select all', clear: 'Clear',
        remoteEmpty: 'The Git manifest is empty. Upload something from “This computer”.',
        localEmpty: 'No portable plugins or explicitly configured settings were found.',
        apply: 'Preview sync to this computer', upload: 'Preview upload to Git', remove: 'Preview removal from Git',
        selfLabel: 'sync tool · installed and updated from the public repository',
        builtin: 'DSH built-in', npm: 'npm', git: 'Git', enabled: 'enabled', disabled: 'disabled',
        blocked: 'Blocked', warning: 'Review', blockedSecret: 'possible secret — sharing disabled', localOnly: 'local only',
        noPortable: 'Not portable', unsupported: 'Unsupported',
        fields: 'fields', noFields: 'No shared fields', noPluginSelection: 'Select at least one plugin or setting.',
        previewConfirm: 'Review before continuing', confirm: 'Confirm', cancel: 'Cancel',
        deleteConfirm: 'Remove from Git manifest', applyConfirm: 'Apply selected to this computer', uploadConfirm: 'Upload and push',
        versionAck: 'I understand the DSH version differs and want to continue with the current version’s checks.',
        disconnectConfirm: 'Disconnect this private repository and delete the stored token from DSH credentials?',
        noChanges: 'There is nothing new to apply for this selection.',
        changeWarning: 'Warnings', changeBlocked: 'Cannot continue', changeList: 'Planned changes',
        resultTitle: 'Operation result', success: 'Done', uploadDone: 'Uploaded and pushed to the private repository.', deleteDone: 'Selected items were removed from the Git manifest. Local installations and settings were left unchanged.',
        backup: 'Local backup', close: 'Close', working: 'Working…', configuredError: 'The saved connection is not ready. Check the details below or reconnect.',
        localUnavailable: 'Local plugin information is unavailable.', loading: 'Loading plugin sync…',
      },
      zh: {
        title: '插件同步', subtitle: '通过私有 Git 仓库选择要带到其他电脑的插件和共享设置。',
        gitTab: 'Git 清单', localTab: '本机',
        connectTitle: '连接私有仓库', connectDesc: '先在 Git 托管平台创建一个空的私有仓库，再填入它的 HTTPS 地址和仅限该仓库的访问令牌。令牌保存在 DSH 凭据库中，不会写进仓库。',
        repoLabel: '私有仓库 HTTPS 地址', repoPlaceholder: 'https://github.com/you/dsh-sync-data',
        tokenLabel: '访问令牌', tokenPlaceholder: '仅限该仓库的读写令牌；已有系统 Git 凭据时可留空',
        usernameLabel: 'Git 用户名', optional: '可选', usernamePlaceholder: '留空则按托管平台使用默认值',
        connect: '连接', connecting: '正在连接…',
        tokenNote: '本机只保存仓库地址和非机密连接状态。同步工具自身从公开仓库安装和更新，不会进入这份清单。',
        refresh: '刷新 Git', refreshing: '正在刷新…', disconnect: '断开连接',
        commit: '提交', fetched: '上次刷新',
        syncOptions: '选择要恢复到本机的项目，先预览改动，再确认执行。',
        uploadOptions: '只会上传明确勾选的插件和配置字段；疑似机密会被阻止。',
        plugins: '插件', settings: '配置字段', selectAll: '全选', clear: '清除',
        remoteEmpty: 'Git 清单还是空的，请从“本机”选择内容上传。',
        localEmpty: '没有找到可移植的插件或明确设置过的共享配置。',
        apply: '预览同步到本机', upload: '预览上传到 Git', remove: '预览从 Git 移除',
        selfLabel: '同步工具 · 由公开仓库单独安装和更新',
        builtin: 'DSH 自带', npm: 'npm', git: 'Git', enabled: '已启用', disabled: '已停用',
        blocked: '已阻止', warning: '需留意', blockedSecret: '疑似机密，禁止共享', localOnly: '仅本机',
        noPortable: '不可移植', unsupported: '不支持',
        fields: '个字段', noFields: '没有共享字段', noPluginSelection: '请至少选择一个插件或配置字段。',
        previewConfirm: '继续前确认', confirm: '确认', cancel: '取消',
        deleteConfirm: '确认从 Git 移除', applyConfirm: '确认同步到本机', uploadConfirm: '确认上传并推送',
        versionAck: '我了解 DSH 版本不同，并接受继续执行当前版本的检查。',
        disconnectConfirm: '断开这个私有仓库，并从 DSH 凭据库删除保存的令牌？',
        noChanges: '所选内容没有新的改动。',
        changeWarning: '提醒', changeBlocked: '无法继续', changeList: '将执行的更改',
        resultTitle: '操作结果', success: '完成', uploadDone: '已上传并推送到私有仓库。', deleteDone: '已从 Git 清单移除所选项目；本机安装和设置没有被改动。',
        backup: '本机备份', close: '关闭', working: '处理中…', configuredError: '已保存的连接尚不可用，请检查下方信息或重新连接。',
        localUnavailable: '暂时无法读取本机插件信息。', loading: '正在读取插件同步信息…',
      },
    }

    // DSH diagnostics and Git failures are returned as Chinese text in 0.1.0.
    // Keep the page Chinese as well so a non-Chinese DSH locale never produces a
    // mixed-language confirmation or failure dialog. Plugin-list metadata still
    // has an English locale for discovery.
    function useTranslator() {
      return key => TEXT.zh[key] ?? TEXT.en[key] ?? key
    }

    function errorText(error) {
      const value = error?.message ?? error
      const text = typeof value === 'string' ? value : JSON.stringify(value)
      return text.replace(/^Error:\s*/i, '').slice(0, 1800)
    }

    function fieldKey(rowId, path) {
      return rowId + '\u0000' + JSON.stringify(path)
    }

    function parseFieldKey(key) {
      const index = key.indexOf('\u0000')
      return { rowId: key.slice(0, index), path: JSON.parse(key.slice(index + 1)) }
    }

    function buildSelection(plugins, fields) {
      const configs = new Map()
      for (const key of fields) {
        const { rowId, path } = parseFieldKey(key)
        if (!configs.has(rowId)) configs.set(rowId, [])
        configs.get(rowId).push(path)
      }
      return {
        plugins: [...plugins],
        configs: [...configs].map(([rowId, paths]) => ({ rowId, paths })),
      }
    }

    function toggleIn(list, key) {
      return list.includes(key) ? list.filter(item => item !== key) : [...list, key]
    }

    function shortCommit(commit) {
      return typeof commit === 'string' ? commit.slice(0, 8) : '—'
    }

    function formatTime(value) {
      if (!value) return '—'
      const date = new Date(value)
      return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
    }

    function CheckRow({ checked, disabled, onChange, children }) {
      return h('label', { className: 'dsh-ps-row' + (disabled ? ' is-muted' : '') },
        h('input', {
          className: 'dsh-ps-check', type: 'checkbox', checked, disabled,
          onChange: event => onChange(event.target.checked),
        }),
        h('div', { className: 'dsh-ps-main' }, children),
      )
    }

    function Tag({ kind, children }) {
      return h('span', { className: 'dsh-ps-tag', 'data-kind': kind }, children)
    }

    function Dialog({ dialog, setDialog, busy, error, t, onConfirm, onClose }) {
      const confirmRef = useRef(null)
      const cancelRef = useRef(null)
      const dialogRef = useRef(null)
      const previousFocus = useRef(null)
      useEffect(() => {
        previousFocus.current = document.activeElement
        if (cancelRef.current) cancelRef.current.focus()
        return () => {
          if (previousFocus.current && typeof previousFocus.current.focus === 'function') previousFocus.current.focus()
        }
      }, [])
      useEffect(() => {
        const onKey = event => {
          if (event.key === 'Escape' && !busy) {
            onClose()
            return
          }
          if (event.key !== 'Tab' || !dialogRef.current) return
          const focusable = [...dialogRef.current.querySelectorAll('button:not(:disabled),input:not(:disabled)')]
          if (focusable.length === 0) return
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          if (event.shiftKey && (document.activeElement === first || !dialogRef.current.contains(document.activeElement))) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && (document.activeElement === last || !dialogRef.current.contains(document.activeElement))) {
            event.preventDefault()
            first.focus()
          }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [busy, onClose])
      if (dialog.type === 'disconnect') {
        return h('div', { className: 'dsh-ps-overlay', role: 'presentation' },
          h('div', { ref: dialogRef, className: 'dsh-ps-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('disconnect') },
            h('div', { className: 'dsh-ps-dialog-head' }, h('h2', null, t('disconnect'))),
            h('div', { className: 'dsh-ps-dialog-body' },
              h('p', null, t('disconnectConfirm')),
              error && h('div', { className: 'dsh-ps-banner', 'data-kind': 'error', role: 'alert' }, error),
            ),
            h('div', { className: 'dsh-ps-dialog-foot' },
              h('button', { ref: cancelRef, type: 'button', className: 'dsh-ps-btn', disabled: busy, onClick: onClose }, t('cancel')),
              h('button', { ref: confirmRef, type: 'button', className: 'dsh-ps-btn dsh-ps-danger', disabled: busy, onClick: onConfirm }, t('confirm')),
            ),
          ),
        )
      }
      const preview = dialog.preview
      const versionBlocker = preview.blockers.filter(item => item.label === 'DSH 版本不同')
      const otherBlockers = preview.blockers.filter(item => item.label !== 'DSH 版本不同')
      const allow = otherBlockers.length === 0 && preview.changes.length > 0
        && (!preview.requiresVersionChange || dialog.confirmVersion || dialog.type === 'delete')
      const confirmLabel = dialog.type === 'upload' ? t('uploadConfirm') : dialog.type === 'apply' ? t('applyConfirm') : t('deleteConfirm')
      return h('div', {
        className: 'dsh-ps-overlay', role: 'presentation',
        onMouseDown: event => { if (event.target === event.currentTarget && !busy) onClose() },
      },
      h('div', { ref: dialogRef, className: 'dsh-ps-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': preview.title },
        h('div', { className: 'dsh-ps-dialog-head' },
          h('h2', null, preview.title),
          h('p', { className: 'dsh-ps-sub' }, preview.expectedRemoteCommit ? `${t('commit')} ${shortCommit(preview.expectedRemoteCommit)}` : ''),
        ),
        h('div', { className: 'dsh-ps-dialog-body' },
          error && h('div', { className: 'dsh-ps-banner', 'data-kind': 'error', role: 'alert' }, error),
          otherBlockers.length > 0 && h('div', { className: 'dsh-ps-banner', 'data-kind': 'error', role: 'alert' },
            h('strong', null, t('changeBlocked')),
            h('ul', { className: 'dsh-ps-changes' }, otherBlockers.map((item, index) => h('li', { key: index },
              h('span', { className: 'dsh-ps-change-label' }, item.label), h('span', null, item.reason),
            ))),
          ),
          preview.changes.length > 0 && h('div', { className: 'dsh-ps-section' },
            h('h3', null, `${t('changeList')} (${preview.changes.length})`),
            h('ul', { className: 'dsh-ps-changes' }, preview.changes.map((change, index) => h('li', { key: index },
              h('span', { className: 'dsh-ps-change-label' }, change.label),
              h('span', { className: 'dsh-ps-kv' }, change.detail),
            ))),
          ),
          preview.changes.length === 0 && otherBlockers.length === 0 && h('div', { className: 'dsh-ps-banner' }, t('noChanges')),
          preview.warnings.length > 0 && h('div', { className: 'dsh-ps-banner', 'data-kind': 'warn' },
            h('strong', null, t('changeWarning')),
            h('ul', { className: 'dsh-ps-changes' }, preview.warnings.map((item, index) => h('li', { key: index },
              h('span', { className: 'dsh-ps-change-label' }, item.label), h('span', null, item.reason),
            ))),
          ),
          preview.requiresVersionChange && dialog.type !== 'delete' && h('label', { className: 'dsh-ps-inline' },
            h('input', {
              className: 'dsh-ps-check', type: 'checkbox', checked: dialog.confirmVersion,
              onChange: event => setDialog({ ...dialog, confirmVersion: event.target.checked }),
            }),
            h('span', { className: 'dsh-ps-warning' }, t('versionAck'),
              versionBlocker.length > 0 && h('span', { className: 'dsh-ps-detail' }, versionBlocker.map(item => item.reason).join(' ')),
            ),
          ),
        ),
        h('div', { className: 'dsh-ps-dialog-foot' },
          h('button', { ref: cancelRef, type: 'button', className: 'dsh-ps-btn', disabled: busy, onClick: onClose }, t('cancel')),
          h('button', {
            ref: confirmRef, type: 'button', className: 'dsh-ps-btn ' + (dialog.type === 'delete' ? 'dsh-ps-danger' : 'dsh-ps-primary'),
            disabled: busy || !allow, onClick: onConfirm,
          }, busy ? t('working') : confirmLabel),
        ),
      ))
    }

    function Panel({ ctx }) {
      const t = useTranslator(ctx)
      async function rpc(method, args) {
        const result = await ctx.connection.rpc.call('/plugin-sync', method, args ?? {}, new AbortController().signal)
        if (!result?.ok) throw new Error(result?.error?.message || '同步服务请求失败')
        return result.value
      }
      const [status, setStatus] = useState(null)
      const [tab, setTab] = useState('remote')
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [dialog, setDialog] = useState(null)
      const [results, setResults] = useState(null)
      const [url, setUrl] = useState('')
      const [token, setToken] = useState('')
      const [username, setUsername] = useState('')
      const [remotePlugins, setRemotePlugins] = useState([])
      const [remoteFields, setRemoteFields] = useState([])
      const [localPlugins, setLocalPlugins] = useState([])
      const [localFields, setLocalFields] = useState([])
      const closeDialog = () => {
        setDialog(null)
        setError('')
      }

      const remotePluginKeys = useMemo(() => (status?.remote.plugins ?? []).map(item => item.name), [status])
      const remoteFieldKeys = useMemo(() => {
        const values = []
        for (const config of status?.remote.configs ?? []) {
          for (const field of config.fields) if (field.dangerous.length === 0) values.push(fieldKey(config.rowId, field.path))
        }
        return values
      }, [status])
      const localPluginKeys = useMemo(() => (status?.local.plugins ?? []).filter(item => item.portable).map(item => item.name), [status])
      const localFieldKeys = useMemo(() => {
        const values = []
        for (const config of status?.local.configs ?? []) {
          for (const field of config.fields) if (field.dangerous.length === 0) values.push(fieldKey(config.rowId, field.path))
        }
        return values
      }, [status])

      async function load() {
        setBusy('status')
        setError('')
        try {
          const next = await rpc('status', {})
          setStatus(next)
          if (next.repoUrl && !url) setUrl(next.repoUrl)
        } catch (cause) {
          setError(errorText(cause))
        } finally {
          setBusy('')
        }
      }

      useEffect(() => { load() }, [])
      useEffect(() => {
        setRemotePlugins(previous => {
          const next = previous.filter(key => remotePluginKeys.includes(key))
          return next.length === previous.length ? previous : next
        })
        setRemoteFields(previous => {
          const next = previous.filter(key => remoteFieldKeys.includes(key))
          return next.length === previous.length ? previous : next
        })
        setLocalPlugins(previous => {
          const next = previous.filter(key => localPluginKeys.includes(key))
          return next.length === previous.length ? previous : next
        })
        setLocalFields(previous => {
          const next = previous.filter(key => localFieldKeys.includes(key))
          return next.length === previous.length ? previous : next
        })
      }, [status])

      async function connect(event) {
        event?.preventDefault()
        setBusy('configure')
        setError('')
        setNotice('')
        try {
          const next = await rpc('configure', { url, token, username })
          setToken('')
          setStatus(next)
          setTab('remote')
          setNotice(t('success'))
        } catch (cause) {
          setError(errorText(cause))
        } finally {
          setBusy('')
        }
      }

      async function refresh() {
        setBusy('refresh')
        setError('')
        setNotice('')
        try {
          const next = await rpc('refresh', {})
          setStatus(next)
          setNotice(t('success'))
        } catch (cause) {
          setError(errorText(cause))
        } finally {
          setBusy('')
        }
      }

      async function openPreview(type) {
        const isRemote = type === 'apply' || type === 'delete'
        const selection = buildSelection(isRemote ? remotePlugins : localPlugins, isRemote ? remoteFields : localFields)
        if (selection.plugins.length === 0 && selection.configs.length === 0) {
          setError(t('noPluginSelection'))
          return
        }
        const method = type === 'apply' ? 'previewApply' : type === 'upload' ? 'previewUpload' : 'previewDelete'
        setBusy(type)
        setError('')
        setNotice('')
        try {
          const preview = await rpc(method, {
            selection, expectedCommit: status.commit, allowVersionChange: false,
          })
          setDialog({ type, preview, selection, confirmVersion: false })
        } catch (cause) {
          setError(errorText(cause))
        } finally {
          setBusy('')
        }
      }

      async function confirmDialog() {
        if (!dialog) return
        setBusy('confirm')
        setError('')
        try {
          if (dialog.type === 'disconnect') {
            const next = await rpc('disconnect', { deleteToken: true })
            setStatus(next)
            setDialog(null)
            setToken('')
            setUrl('')
            setNotice(t('success'))
            return
          }
          let result
          if (dialog.type === 'apply') {
            result = await rpc('apply', {
              selection: dialog.selection, expectedCommit: dialog.preview.expectedRemoteCommit,
              allowVersionChange: dialog.confirmVersion,
            })
            const next = await rpc('status', {})
            setStatus(next)
            setResults(result)
          } else if (dialog.type === 'upload') {
            result = await rpc('upload', {
              selection: dialog.selection, expectedCommit: dialog.preview.expectedRemoteCommit,
              allowVersionChange: dialog.confirmVersion,
            })
            setStatus(result.status)
            setNotice(t('uploadDone'))
            setLocalPlugins([])
            setLocalFields([])
            setResults(null)
          } else {
            result = await rpc('deleteRemote', {
              selection: dialog.selection, expectedCommit: dialog.preview.expectedRemoteCommit,
            })
            setStatus(result.status)
            setNotice(t('deleteDone'))
            setRemotePlugins([])
            setRemoteFields([])
            setResults(null)
          }
          setDialog(null)
        } catch (cause) {
          setError(errorText(cause))
        } finally {
          setBusy('')
        }
      }

      if (!status) {
        return h('section', { className: 'dsh-ps' }, h('style', null, CSS),
          h('h2', null, t('title')),
          busy && h('div', { className: 'dsh-ps-progress', role: 'progressbar', 'aria-label': t('loading') }),
          error && h('div', { className: 'dsh-ps-banner', 'data-kind': 'error', role: 'alert' }, error),
          !error && h('p', { className: 'dsh-ps-sub' }, t('loading')),
        )
      }

      const connected = Boolean(status.connected)
      const operationBusy = Boolean(busy)
      const remotePluginAll = remotePluginKeys.length > 0 && remotePlugins.length === remotePluginKeys.length
      const remoteFieldAll = remoteFieldKeys.length > 0 && remoteFields.length === remoteFieldKeys.length
      const localPluginAll = localPluginKeys.length > 0 && localPlugins.length === localPluginKeys.length
      const localFieldAll = localFieldKeys.length > 0 && localFields.length === localFieldKeys.length
      const selectionCount = tab === 'remote' ? remotePlugins.length + remoteFields.length : localPlugins.length + localFields.length
      const localSelf = status.local.self
      const localPluginsSorted = [...status.local.plugins]

      function handleTabKey(event, current) {
        let next = null
        if (event.key === 'ArrowRight') next = current === 'remote' ? 'local' : 'remote'
        else if (event.key === 'ArrowLeft') next = current === 'remote' ? 'local' : 'remote'
        else if (event.key === 'Home') next = 'remote'
        else if (event.key === 'End') next = 'local'
        if (!next) return
        event.preventDefault()
        setTab(next)
        requestAnimationFrame(() => document.getElementById(`dsh-ps-tab-${next}`)?.focus())
      }

      function selectionHeader(all, selected, setSelected, keysPlaylist, label) {
        return h('div', { className: 'dsh-ps-row-actions' },
          h('button', { type: 'button', className: 'dsh-ps-link', 'aria-label': `${all ? t('clear') : t('selectAll')}${label}`, disabled: operationBusy || keysPlaylist.length === 0, onClick: () => setSelected(all ? [] : [...keysPlaylist]) },
            all ? t('clear') : t('selectAll')),
        )
      }

      function renderPlugins(list, selected, setSelected, isRemote) {
        if (list.length === 0) return h('div', { className: 'dsh-ps-empty' }, isRemote ? t('remoteEmpty') : t('localEmpty'))
        return h('div', { className: 'dsh-ps-list' }, list.map(plugin => {
          const key = plugin.name
          const syncable = isRemote || plugin.portable
          const blocked = !isRemote && !plugin.portable
          return h(CheckRow, {
            key, checked: selected.includes(key), disabled: operationBusy || !syncable,
            onChange: () => setSelected(toggleIn(selected, key)),
          },
          h('div', { className: 'dsh-ps-title' },
            h('span', { className: 'dsh-ps-name' }, key),
            h(Tag, null, plugin.kind === 'builtin' ? t('builtin') : plugin.kind === 'git' ? t('git') : t('npm')),
            plugin.version && h(Tag, null, plugin.version),
            h(Tag, { kind: plugin.enabled ? 'good' : undefined }, plugin.enabled ? t('enabled') : t('disabled')),
            blocked && h(Tag, { kind: 'warn' }, t('noPortable')),
          ),
          plugin.source && h('div', { className: 'dsh-ps-detail' }, h('code', null, plugin.source)),
          blocked && h('div', { className: 'dsh-ps-warning' }, plugin.reason),
          )
        }))
      }

      function renderConfigs(configs, selected, setSelected, isRemote) {
        const visible = configs.filter(config => config.fields.length > 0)
        if (visible.length === 0) return h('div', { className: 'dsh-ps-empty' }, t('noFields'))
        return h('div', { className: 'dsh-ps-list' }, visible.map(config => h('div', { key: config.rowId, className: 'dsh-ps-row' },
          h('div', { className: 'dsh-ps-main' },
            h('div', { className: 'dsh-ps-title' },
              h('span', { className: 'dsh-ps-name' }, config.rowId),
              h(Tag, null, config.name),
              h('span', { className: 'dsh-ps-count' }, `${config.fields.length} ${t('fields')}`),
            ),
            h('div', { className: 'dsh-ps-list', style: { marginTop: '8px' } }, config.fields.map(field => {
              const key = fieldKey(config.rowId, field.path)
              const blocked = field.dangerous.length > 0
              return h(CheckRow, {
                key, checked: selected.includes(key), disabled: operationBusy || blocked,
                onChange: () => setSelected(toggleIn(selected, key)),
              },
              h('div', { className: 'dsh-ps-title' },
                h('code', { className: 'dsh-ps-name' }, field.pathLabel),
                blocked && h(Tag, { kind: 'error' }, t('blocked')),
                !blocked && field.warnings.length > 0 && h(Tag, { kind: 'warn' }, t('warning')),
              ),
              blocked ? h('div', { className: 'dsh-ps-block' }, `${t('blockedSecret')}：${field.dangerous.join('；')}`)
                : h('div', { className: 'dsh-ps-detail' }, h('code', null, field.preview)),
              field.warnings.map((reason, index) => h('div', { key: index, className: 'dsh-ps-warning' }, reason)),
              )
            })),
          ),
        )))
      }

      return h('section', { className: 'dsh-ps' },
        h('style', null, CSS),
        h('h2', null, t('title')),
        h('p', { className: 'dsh-ps-sub' }, t('subtitle')),
        busy && h('div', { className: 'dsh-ps-progress', role: 'progressbar', 'aria-label': t('connecting') }),
        error && h('div', { className: 'dsh-ps-banner', 'data-kind': 'error', role: 'alert' }, error),
        notice && h('div', { className: 'dsh-ps-banner', 'data-kind': 'success', role: 'status' }, notice),
        !connected && status.configured && h('div', { className: 'dsh-ps-banner', 'data-kind': 'warn', role: 'status' }, t('configuredError') + (status.error ? `\n${status.error}` : '')),

        connected && h('div', { className: 'dsh-ps-card' },
          h('div', { className: 'dsh-ps-head' },
            h('div', { className: 'dsh-ps-main' },
              h('div', { className: 'dsh-ps-title' }, h('h3', null, status.repoUrl), h(Tag, { kind: 'good' }, t('enabled'))),
              h('div', { className: 'dsh-ps-meta' }, `${t('commit')} ${shortCommit(status.commit)} · ${t('fetched')} ${formatTime(status.lastFetchedAt)} · ${status.branch}`),
            ),
            h('div', { className: 'dsh-ps-row-actions' },
              h('button', { type: 'button', className: 'dsh-ps-btn', disabled: operationBusy, onClick: refresh }, busy === 'refresh' ? t('refreshing') : t('refresh')),
              h('button', { type: 'button', className: 'dsh-ps-btn', disabled: operationBusy, onClick: () => { setError(''); setDialog({ type: 'disconnect' }) } }, t('disconnect')),
            ),
          ),
          status.manifest && status.manifest.dshVersion !== status.dshVersion && h('div', { className: 'dsh-ps-warning' }, `${t('warning')}: DSH ${status.manifest.dshVersion} → ${status.dshVersion}`),
          status.error && h('div', { className: 'dsh-ps-block' }, status.error),
        ),

        !connected && h('div', { className: 'dsh-ps-card dsh-ps-connect' },
          h('h3', null, t('connectTitle')),
          h('p', { className: 'dsh-ps-sub' }, t('connectDesc')),
          h('form', { className: 'dsh-ps-form', onSubmit: connect },
            h('label', { className: 'dsh-ps-label' }, t('repoLabel'),
              h('input', { className: 'dsh-ps-input', type: 'url', required: true, value: url, placeholder: t('repoPlaceholder'), autoComplete: 'off', spellCheck: false, disabled: operationBusy, onChange: event => setUrl(event.target.value) }),
            ),
            h('label', { className: 'dsh-ps-label' }, t('tokenLabel'),
              h('input', { className: 'dsh-ps-input', type: 'password', value: token, placeholder: t('tokenPlaceholder'), autoComplete: 'new-password', spellCheck: false, disabled: operationBusy, onChange: event => setToken(event.target.value) }),
            ),
            h('label', { className: 'dsh-ps-label' }, t('usernameLabel'), ' ', h('small', null, t('optional')),
              h('input', { className: 'dsh-ps-input', type: 'text', value: username, placeholder: t('usernamePlaceholder'), autoComplete: 'username', spellCheck: false, disabled: operationBusy, onChange: event => setUsername(event.target.value) }),
            ),
            h('div', { className: 'dsh-ps-row-actions' },
              h('button', { type: 'submit', className: 'dsh-ps-btn dsh-ps-primary', disabled: operationBusy }, busy === 'configure' ? t('connecting') : t('connect')),
            ),
            h('p', { className: 'dsh-ps-meta' }, t('tokenNote')),
          ),
        ),

        h('div', { className: 'dsh-ps-tabs', role: 'tablist', 'aria-label': t('title') },
          h('button', { type: 'button', role: 'tab', id: 'dsh-ps-tab-remote', 'aria-controls': 'dsh-ps-panel-remote', tabIndex: tab === 'remote' ? 0 : -1, className: 'dsh-ps-tab', 'aria-selected': tab === 'remote', onClick: () => setTab('remote'), onKeyDown: event => handleTabKey(event, 'remote') }, t('gitTab')),
          h('button', { type: 'button', role: 'tab', id: 'dsh-ps-tab-local', 'aria-controls': 'dsh-ps-panel-local', tabIndex: tab === 'local' ? 0 : -1, className: 'dsh-ps-tab', 'aria-selected': tab === 'local', onClick: () => setTab('local'), onKeyDown: event => handleTabKey(event, 'local') }, t('localTab')),
        ),

        tab === 'remote' && h('div', { role: 'tabpanel', id: 'dsh-ps-panel-remote', 'aria-labelledby': 'dsh-ps-tab-remote', tabIndex: 0, className: 'dsh-ps-card' },
          h('p', { className: 'dsh-ps-sub' }, t('syncOptions')),
          !connected ? h('div', { className: 'dsh-ps-empty', style: { marginTop: '14px' } }, t('connectTitle'))
            : h('div', null,
              h('div', { className: 'dsh-ps-section' },
                h('div', { className: 'dsh-ps-section-head' },
                  h('h3', null, t('plugins')), h('span', { className: 'dsh-ps-count' }, String(status.remote.plugins.length)),
                  h('span', { className: 'dsh-ps-spacer' }),
                  selectionHeader(remotePluginAll, remotePlugins, setRemotePlugins, remotePluginKeys, t('plugins')),
                ),
                renderPlugins(status.remote.plugins, remotePlugins, setRemotePlugins, true),
              ),
              h('div', { className: 'dsh-ps-section' },
                h('div', { className: 'dsh-ps-section-head' },
                  h('h3', null, t('settings')), h('span', { className: 'dsh-ps-count' }, String(status.remote.configs.reduce((n, item) => n + item.fields.length, 0))),
                  h('span', { className: 'dsh-ps-spacer' }),
                  selectionHeader(remoteFieldAll, remoteFields, setRemoteFields, remoteFieldKeys, t('settings')),
                ),
                renderConfigs(status.remote.configs, remoteFields, setRemoteFields, true),
              ),
              h('div', { className: 'dsh-ps-toolbar' },
                h('button', { type: 'button', className: 'dsh-ps-btn dsh-ps-primary', disabled: operationBusy || selectionCount === 0, onClick: () => openPreview('apply') }, t('apply')),
                h('button', { type: 'button', className: 'dsh-ps-btn dsh-ps-danger', disabled: operationBusy || selectionCount === 0, onClick: () => openPreview('delete') }, t('remove')),
              ),
            ),
        ),

        tab === 'local' && h('div', { role: 'tabpanel', id: 'dsh-ps-panel-local', 'aria-labelledby': 'dsh-ps-tab-local', tabIndex: 0, className: 'dsh-ps-card' },
          h('p', { className: 'dsh-ps-sub' }, t('uploadOptions')),
          status.localError && h('div', { className: 'dsh-ps-banner', 'data-kind': 'error', role: 'alert' }, `${t('localUnavailable')}\n${status.localError}`),
          localSelf && h('div', { className: 'dsh-ps-section' },
            h('div', { className: 'dsh-ps-row' },
              h('div', { className: 'dsh-ps-main' },
                h('div', { className: 'dsh-ps-title' }, h('span', { className: 'dsh-ps-name' }, localSelf.name), localSelf.version && h(Tag, null, localSelf.version), h(Tag, { kind: localSelf.enabled ? 'good' : undefined }, localSelf.enabled ? t('enabled') : t('disabled'))),
                h('div', { className: 'dsh-ps-detail' }, t('selfLabel')),
              ),
            ),
          ),
          h('div', { className: 'dsh-ps-section' },
            h('div', { className: 'dsh-ps-section-head' },
              h('h3', null, t('plugins')), h('span', { className: 'dsh-ps-count' }, String(localPluginsSorted.length)),
              h('span', { className: 'dsh-ps-spacer' }),
              selectionHeader(localPluginAll, localPlugins, setLocalPlugins, localPluginKeys, t('plugins')),
            ),
            renderPlugins(localPluginsSorted, localPlugins, setLocalPlugins, false),
          ),
          h('div', { className: 'dsh-ps-section' },
            h('div', { className: 'dsh-ps-section-head' },
              h('h3', null, t('settings')), h('span', { className: 'dsh-ps-count' }, String(status.local.configs.reduce((n, item) => n + item.fields.length, 0))),
              h('span', { className: 'dsh-ps-spacer' }),
              selectionHeader(localFieldAll, localFields, setLocalFields, localFieldKeys, t('settings')),
            ),
            renderConfigs(status.local.configs, localFields, setLocalFields, false),
          ),
          h('div', { className: 'dsh-ps-toolbar' },
            h('button', { type: 'button', className: 'dsh-ps-btn dsh-ps-primary', disabled: operationBusy || !connected || (localPlugins.length + localFields.length) === 0, onClick: () => openPreview('upload') }, t('upload')),
          ),
          !connected && h('div', { className: 'dsh-ps-warning' }, t('connectTitle')),
        ),

        results && h('div', { className: 'dsh-ps-card', role: 'status', 'aria-live': 'polite' },
          h('div', { className: 'dsh-ps-section-head' },
            h('h3', null, t('resultTitle')),
            h('span', { className: 'dsh-ps-spacer' }),
            h('button', { type: 'button', className: 'dsh-ps-link', onClick: () => setResults(null) }, t('close')),
          ),
          results.backup && h('p', { className: 'dsh-ps-meta' }, `${t('backup')}: ${results.backup}`),
          h('ul', { className: 'dsh-ps-changes' }, results.results.map((result, index) => h('li', { key: index },
            h('span', { className: result.ok ? 'dsh-ps-result-ok' : 'dsh-ps-result-fail', style: { fontWeight: 600 } }, (result.ok ? '✓ ' : '✕ ') + result.title + ' — '),
            h('span', null, result.detail),
          ))),
        ),

        dialog && h(Dialog, { dialog, setDialog, busy: operationBusy, error, t, onConfirm: confirmDialog, onClose: closeDialog }),
      )
    }

    class PageBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }
      static getDerivedStateFromError(error) {
        return { error }
      }
      render() {
        if (this.state.error) {
          const detail = String(this.state.error?.stack ?? this.state.error)
          return h('section', { className: 'dsh-ps' },
            h('style', null, CSS),
            h('h2', null, '插件同步'),
            h('div', { className: 'dsh-ps-banner', 'data-kind': 'error', role: 'alert' }, '设置页渲染失败：' + detail),
          )
        }
        return h(Panel, { ctx: this.props.ctx })
      }
    }

    return {
      inject: ['slots', 'connection'],
      apply(ctx) {
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'dsh-plugin-sync',
          order: 40,
          label: () => useTranslator()('title'),
        }, () => h(PageBoundary, { ctx })))
      },
    }
  },
})
