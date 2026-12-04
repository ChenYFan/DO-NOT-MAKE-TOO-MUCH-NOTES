import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'

// Cache schema version; bump when cached scan result fields change so old caches are ignored.
const REVISION = 2

export function openCache(root, enabled, force) {
  const base = process.platform === 'win32' ? process.env.LOCALAPPDATA : process.env.XDG_CACHE_HOME
  const dir = join(base && isAbsolute(base) ? base : join(homedir(), '.cache'), 'dnmtmn')
  const key = createHash('sha256').update(root).digest('hex')
  const file = join(dir, `${key}.json`)
  const current = Object.create(null)
  let changed = false
  let previous = {}
  if (enabled && !force) {
    try {
      const data = JSON.parse(readFileSync(file, 'utf8'))
      if (data.revision === REVISION && data.entries && typeof data.entries === 'object') previous = data.entries
    } catch {}
  }

  return {
    get(path, signature) {
      const item = Object.hasOwn(previous, path) ? previous[path] : null
      const result = item?.result
      if (item?.signature === signature && Number.isSafeInteger(result?.totalLines) &&
          Number.isSafeInteger(result.commentLines) && Number.isSafeInteger(result.inlineCommentLines) &&
          Array.isArray(result.overlongComments) &&
          Array.isArray(result.commentLanguages) && Array.isArray(result.skipped)) return result
    },
    set(path, signature, result) {
      if (!enabled) return
      current[path] = { signature, result }
      changed ||= previous[path]?.result !== result
    },
    save() {
      if (!enabled || (!changed && Object.keys(current).length === Object.keys(previous).length)) return
      const temp = join(dir, `${key}.${randomUUID()}.tmp`)
      try {
        mkdirSync(dir, { recursive: true, mode: 0o700 })
        writeFileSync(temp, JSON.stringify({ revision: REVISION, entries: current }), { mode: 0o600, flag: 'wx' })
        renameSync(temp, file)
      } catch {
        try { rmSync(temp, { force: true }) } catch {}
      }
    },
  }
}
