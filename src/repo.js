import { execFileSync } from 'node:child_process'
import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { openCache } from './cache.js'
import { defaults } from './config.js'
import { calSingleAnnotation, grammarFor, languageFor } from './scan.js'

const ignored = new Set([
  '.git', 'node_modules', 'dist', 'build', 'coverage', '.next', '.nuxt', '.output',
  'target', '__pycache__', '.venv', 'vendor', '.gradle', '.cache',
])
const excluded = (path) => path.split('/').slice(0, -1).some((part) => ignored.has(part) || part.startsWith('cmake-build-'))
const generated = /(?:\.min\.(?:js|css)|\.generated\.[cm]?[jt]sx?)$/i
const packageDeps = { react: 'React', next: 'Next.js', vue: 'Vue', nuxt: 'Nuxt', 'nuxt-edge': 'Nuxt', '@nuxt/bridge': 'Nuxt' }
const projectMarkers = {
  'CMakeLists.txt': 'CMake', 'Cargo.toml': 'Cargo', 'go.mod': 'Go modules',
  'pom.xml': 'Maven', 'build.gradle': 'Gradle', 'build.gradle.kts': 'Gradle',
  'pyproject.toml': 'Python', 'Gemfile': 'Ruby', 'composer.json': 'Composer',
}

function walk(root, errors) {
  const dirs = ['']
  const files = []
  while (dirs.length) {
    const dir = dirs.pop()
    try {
      for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
        const path = dir ? `${dir}/${entry.name}` : entry.name
        if (entry.isDirectory() && !excluded(`${path}/`)) dirs.push(path)
        else if (entry.isFile()) files.push(path)
      }
    } catch (error) {
      errors.push({ path: dir || '.', code: error.code ?? 'READ_ERROR' })
    }
  }
  return files
}

function listFiles(root, errors) {
  try {
    const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '.'], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 32 * 1024 * 1024,
    })
    return [...new Set(out.split('\0').filter((path) => path && !excluded(path)))].sort()
  } catch {
    return walk(root, errors).sort()
  }
}

function inspectMarker(name, path, frameworks, tools) {
  if (Object.hasOwn(projectMarkers, name)) tools.add(projectMarkers[name])
  if (/^nuxt\.config\.[cm]?[jt]s$/i.test(name)) frameworks.add('Nuxt')
  if (/^next\.config\.[cm]?[jt]s$/i.test(name)) frameworks.add('Next.js')
  if (name !== 'package.json') return
  try {
    const pkg = JSON.parse(readFileSync(path, 'utf8'))
    for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
      for (const dep of Object.keys(pkg?.[field] ?? {})) {
        if (Object.hasOwn(packageDeps, dep)) frameworks.add(packageDeps[dep])
      }
    }
  } catch {}
}

const signature = (stat) => `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`

export async function calRepoAnnotation(root, { force = false, cache: enabled = true, limits = defaults } = {}) {
  root = realpathSync(root)
  if (!lstatSync(root).isDirectory()) throw Object.assign(new Error(), { code: 'ENOTDIR' })
  const cache = openCache(root, enabled, force)
  const list = []
  const errors = []
  const frameworks = new Set()
  const tools = new Set()
  const languages = Object.create(null)
  const directories = new Map()
  let hits = 0
  for (const file of listFiles(root, errors)) {
    const name = basename(file)
    const grammar = generated.test(name) ? null : grammarFor(file)
    if (!grammar && name !== 'package.json' && !Object.hasOwn(projectMarkers, name)) continue
    const path = join(root, file)
    try {
      const dir = dirname(path)
      if (!directories.has(dir)) directories.set(dir, realpathSync(dir) === dir)
      if (!directories.get(dir)) continue
      const stat = lstatSync(path, { bigint: true })
      if (!stat.isFile()) continue
      inspectMarker(name, path, frameworks, tools)
      if (!grammar) continue
      if (grammar === 'vue') frameworks.add('Vue')
      const stamp = `${signature(stat)}:${limits.hanzi}:${limits.words}`
      let result = cache.get(file, stamp)
      if (result) hits++
      else result = await calSingleAnnotation(path, grammar, limits)
      cache.set(file, stamp, result)
      const language = languageFor(file, grammar)
      languages[language] = (languages[language] ?? 0) + 1
      const { totalLines, commentLines } = result
      list.push({ file, ...result, commentRatio: totalLines ? commentLines / totalLines : 0 })
    } catch (error) {
      if (error.code !== 'ENOENT') errors.push({ path: file, code: error.code ?? 'PARSE_ERROR' })
    }
  }
  cache.save()
  return {
    list, errors, hits,
    project: { languages, frameworks: [...frameworks].sort(), tools: [...tools].sort() },
  }
}

export function checkRules(list, limits = defaults) {
  let totalLines = 0
  let commentLines = 0
  let inlineCommentLines = 0
  let commentOnlyLines = 0
  let lowRatioFiles = 0
  let highRatioFiles = 0
  let overlongTotal = 0
  let commentOnlyFiles = 0
  const languages = new Set()
  for (const file of list) {
    totalLines += file.totalLines
    commentLines += file.commentLines
    inlineCommentLines += file.inlineCommentLines ?? 0
    if (isCommentOnly(file)) {
      commentOnlyFiles++
      commentOnlyLines += file.totalLines
      continue
    }
    if (file.commentRatio <= limits.lowRatio) lowRatioFiles++
    if (file.commentRatio > limits.fileRatio) highRatioFiles++
    overlongTotal += file.overlongComments.length
    for (const lang of file.commentLanguages) languages.add(lang)
  }
  const totalFiles = list.length
  const checkedFiles = totalFiles - commentOnlyFiles
  const totalRatio = totalLines ? commentLines / totalLines : 0
  const inlineRatio = totalLines ? inlineCommentLines / totalLines : 0
  const checkedLines = totalLines - commentOnlyLines
  const checkedRatio = checkedLines ? (commentLines - commentOnlyLines) / checkedLines : 0
  return {
    totalFiles, checkedFiles, commentOnlyFiles, totalLines, commentLines, inlineCommentLines, totalRatio, inlineRatio, checkedRatio, lowRatioFiles, highRatioFiles, overlongTotal,
    commentLanguages: [...languages].sort(),
    rules: {
      LOW_SHARE: !checkedFiles || lowRatioFiles / checkedFiles >= limits.lowShare,
      FILE_RATIO: !highRatioFiles,
      TOTAL_RATIO: checkedRatio <= limits.totalRatio,
      LANG_LEN: languages.size <= 1 && !overlongTotal,
    },
  }
}

export const isCommentOnly = ({ totalLines, commentLines }) => totalLines > 0 && totalLines === commentLines
