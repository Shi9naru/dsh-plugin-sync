/** Conservative checks for values that must not be copied into a synced Git repository. */

const SENSITIVE_NAMES = /(?:^|[._-])(?:api[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|client[_-]?secret|password|passwd|secret|authorization)(?:$|[._-])/i
const REFERENCE = /^(?:\$\{?[A-Za-z_][A-Za-z0-9_]*\}?|env:[A-Za-z_][A-Za-z0-9_]*|ref:[^\s]+|credential:[^\s]+|<[^>]+>|\*+|)$/i

const SECRET_PATTERNS = [
  ['私钥', /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/],
  ['API 令牌', /(?<![A-Za-z0-9])(?:sk-(?:ant-|proj-|live-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|glpat-[A-Za-z0-9_-]{16,}|xox[baprs]-[A-Za-z0-9-]{16,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,})/],
  ['Bearer 令牌', /\bBearer\s+(?!\$\{|\$env:)[A-Za-z0-9._~+/=-]{16,}/i],
  ['JWT', /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/],
  ['URL 内嵌凭据', /\b(?:https?|git\+https?):\/\/[^/\s:@]+:[^/\s@]+@/i],
  ['URL 查询参数中的凭据', /[?&](?:access_token|token|api[_-]?key|apikey|password|secret)=[^&\s]{8,}/i],
]

const LOCAL_PATH = /^(?:[A-Za-z]:[\\/]|\\\\|\/Users\/|\/home\/|~[\\/])/

/**
 * Inspect one leaf value. `dangerous` blocks upload; `warnings` need an explicit choice.
 * This is a guard rail, not proof that a value is safe to share.
 */
export function scanLeaf(path, value) {
  const dangerous = []
  const warnings = []
  const fieldName = path.at(-1) ?? ''
  if (typeof value !== 'string') {
    if (value === undefined || typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') {
      dangerous.push('值不是可保存的 JSON 数据')
    }
    return { dangerous, warnings }
  }
  for (const [label, pattern] of SECRET_PATTERNS) {
    if (pattern.test(value)) dangerous.push(`疑似${label}`)
  }
  if (SENSITIVE_NAMES.test(fieldName) && !REFERENCE.test(value.trim())) dangerous.push('密钥类字段含字面值')
  if (LOCAL_PATH.test(value)) warnings.push('包含本机路径，换一台电脑后可能无效')
  else if (/(?:^|[\\/])Users[\\/][^\\/]+/i.test(value)) warnings.push('包含用户名目录，换一台电脑后可能无效')
  if (value.length > 200_000) dangerous.push('文本过长')
  return { dangerous: [...new Set(dangerous)], warnings: [...new Set(warnings)] }
}

export function scanValue(value, prefix = []) {
  const dangerous = []
  const warnings = []
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      const result = scanValue(child, [...prefix, key])
      for (const item of result.dangerous) dangerous.push({ path: item.path, reason: item.reason })
      for (const item of result.warnings) warnings.push({ path: item.path, reason: item.reason })
    }
    return { dangerous, warnings }
  }
  const result = scanLeaf(prefix, value)
  for (const reason of result.dangerous) dangerous.push({ path: prefix, reason })
  for (const reason of result.warnings) warnings.push({ path: prefix, reason })
  return { dangerous, warnings }
}
