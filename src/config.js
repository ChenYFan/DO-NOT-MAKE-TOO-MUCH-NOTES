import { mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'

export const defaults = { lowRatio: 0.1, lowShare: 0.8, fileRatio: 0.3, totalRatio: 0.15, hanzi: 50, words: 150 }

function value(key, input) {
  const number = typeof input === 'string' && /^(?:\d+(?:\.\d+)?|\.\d+)%?$/.test(input)
    ? Number(input.replace(/%$/, '')) / (input.endsWith('%') ? 100 : 1) : input
  if (!Object.hasOwn(defaults, key) || !Number.isFinite(number) || number < 0 ||
      (key === 'hanzi' || key === 'words' ? !Number.isSafeInteger(number) || String(input).endsWith('%') : number > 1)) {
    throw Object.assign(new Error(), { code: 'CONFIG_VALUE' })
  }
  return number
}

function globalPath() {
  const base = process.platform === 'win32' ? process.env.APPDATA : process.env.XDG_CONFIG_HOME
  return join(base && isAbsolute(base) ? base : join(homedir(), '.config'), 'dnmtmn', 'config.json')
}

const projectPath = (root) => join(realpathSync(root), '.dnmtmn.json')

function load(path) {
  try {
    const input = JSON.parse(readFileSync(path, 'utf8'))
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error()
    return Object.fromEntries(Object.entries(input).map(([key, input]) => [key, value(key, input)]))
  } catch (error) {
    if (error.code === 'ENOENT') return {}
    throw Object.assign(new Error(), { path, code: error.code ?? 'CONFIG_VALUE' })
  }
}

export function loadConfig(root) {
  return { ...defaults, ...load(globalPath()), ...load(projectPath(root)) }
}

export function saveConfig(root, scope, changes) {
  const entries = changes.map((change) => {
    const [key, ...input] = change.split('=')
    return [key, value(key, input.join('='))]
  })
  const path = scope === 'global' ? globalPath() : projectPath(root)
  const temp = `${path}.${randomUUID()}.tmp`
  try {
    const data = { ...load(path), ...Object.fromEntries(entries) }
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(temp, `${JSON.stringify(data, null, 2)}\n`, { flag: 'wx' })
    renameSync(temp, path)
  } finally {
    rmSync(temp, { force: true })
  }
  return path
}
