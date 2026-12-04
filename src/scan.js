import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, extname } from 'node:path'

const require = createRequire(import.meta.url)
const extensions = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
  ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'tsx',
  c: 'cpp', h: 'cpp', cc: 'cpp', cpp: 'cpp', cxx: 'cpp', 'c++': 'cpp',
  hh: 'cpp', hpp: 'cpp', hxx: 'cpp', inl: 'cpp',
  py: 'python', pyi: 'python', go: 'go', rs: 'rust', java: 'java', cs: 'c-sharp',
  rb: 'ruby', sh: 'bash', bash: 'bash', php: 'php', ps1: 'powershell',
  css: 'css', vue: 'vue', html: 'html', htm: 'html',
}
const names = {
  javascript: 'js', typescript: 'ts', tsx: 'ts', 'c-sharp': 'csharp',
}
const commentTypes = {
  javascript: 'comment html_comment', typescript: 'comment html_comment',
  tsx: 'comment html_comment', java: 'line_comment block_comment',
  rust: 'line_comment block_comment', css: 'comment js_comment',
}
const embedded = {
  js: 'javascript', javascript: 'javascript', jsx: 'javascript',
  ts: 'typescript', typescript: 'typescript', tsx: 'tsx', css: 'css',
}

export function grammarFor(file) {
  if (/\.(C|H)$/.test(file)) return 'cpp'
  if (['Gemfile', 'Rakefile'].includes(basename(file))) return 'ruby'
  return Object.hasOwn(extensions, extname(file).slice(1).toLowerCase())
    ? extensions[extname(file).slice(1).toLowerCase()]
    : null
}

export function languageFor(file, grammar) {
  if (grammar === 'cpp' && /\.(c|h)$/.test(file)) return 'c'
  return names[grammar] ?? grammar
}

let runtime
let markup
const parsers = new Map()

async function getParser(grammar) {
  if (!runtime) {
    runtime = import('@vscode/tree-sitter-wasm').then(async ({ default: ts }) => {
      await ts.Parser.init()
      return ts
    })
  }
  if (!parsers.has(grammar)) {
    const { Parser, Language, Query } = await runtime
    const language = await Language.load(require.resolve(`@vscode/tree-sitter-wasm/wasm/tree-sitter-${grammar}.wasm`))
    const parser = new Parser()
    parser.setLanguage(language)
    const nodes = (commentTypes[grammar] ?? 'comment').split(' ')
    const query = new Query(language, `[${nodes.map((n) => `(${n})`).join(' ')}] @comment`)
    parsers.set(grammar, { parser, query })
  }
  return parsers.get(grammar)
}

async function syntaxComments(text, grammar, offset, out) {
  const { parser, query } = await getParser(grammar)
  const tree = parser.parse(text)
  try {
    for (const { node } of query.captures(tree.rootNode)) {
      out.push({ start: offset + node.startIndex, end: offset + node.endIndex })
    }
  } finally {
    tree.delete()
  }
}

async function markupComments(text, grammar, out, skipped) {
  markup ??= import('@vue/compiler-dom')
  const { parse, NodeTypes } = await markup
  const sfc = grammar === 'vue'
  const ast = parse(text, { comments: true, parseMode: sfc ? 'sfc' : 'html', onError() {} })
  const pending = ast.children.map((node) => ({ node, top: true }))
  while (pending.length) {
    const { node, top } = pending.pop()
    if (node.type === NodeTypes.COMMENT) {
      out.push({ start: node.loc.start.offset, end: node.loc.end.offset })
      continue
    }
    if (node.type !== NodeTypes.ELEMENT) continue
    const attr = (name) => node.props.find((p) => p.type === NodeTypes.ATTRIBUTE && p.name === name)?.value?.content
    const tag = node.tag.toLowerCase()
    const lang = attr('lang')?.toLowerCase()
    if ((!sfc || top) && (tag === 'script' || tag === 'style')) {
      const type = attr('type')?.toLowerCase()
      const defaultLang = tag === 'style' ? 'css' : 'js'
      if (type && !/^(?:module|(?:text|application)\/(?:javascript|ecmascript|css))$/.test(type) && !lang) continue
      const childGrammar = Object.hasOwn(embedded, lang ?? defaultLang) ? embedded[lang ?? defaultLang] : null
      if (!childGrammar) {
        skipped.add(`lang=${lang}`)
        continue
      }
      for (const child of node.children) {
        if (child.type === NodeTypes.TEXT) {
          await syntaxComments(child.loc.source, childGrammar, child.loc.start.offset, out)
        }
      }
    } else if (sfc && top && tag === 'template' && lang && lang !== 'html') {
      skipped.add(`lang=${lang}`)
    } else {
      for (const child of node.children) pending.push({ node: child, top: false })
    }
  }
}

function measure(text, spans, limits) {
  if (!spans.length) {
    let totalLines = text.length && !text.endsWith('\n') ? 1 : 0
    for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) totalLines++
    return { totalLines, commentLines: 0, inlineCommentLines: 0, overlongComments: [], commentLanguages: [] }
  }
  const starts = [0]
  for (const match of text.matchAll(/\n/g)) starts.push(match.index + 1)
  if (starts.at(-1) === text.length) starts.pop()
  const lengths = []
  const languages = new Set()
  let row = 0
  let cursor = 0
  let hasCode = false
  let hasComment = false
  let commentLines = 0
  let inlineCommentLines = 0
  let group
  const finishRow = () => {
    if (hasComment) {
      if (hasCode) inlineCommentLines++
      else commentLines++
    }
    hasCode = hasComment = false
    cursor = starts[++row]
  }
  const finishGroup = () => {
    if (!group) return
    let hanzi = 0
    let words = 0
    for (const body of group.bodies) {
      hanzi += (body.match(/\p{Script=Han}/gu) ?? []).length
      words += (body.match(/[A-Za-z][A-Za-z0-9'_-]*/g) ?? []).length
    }
    if (hanzi || words) languages.add(hanzi ? 'zh' : 'en')
    if (hanzi > limits.hanzi || words > limits.words) {
      lengths.push({ startLine: group.first + 1, endLine: group.last + 1, hanzi, words })
    }
  }

  for (const { start, end } of spans.sort((a, b) => a.start - b.start)) {
    if (end <= start || start < cursor) continue
    while (starts[row + 1] <= start) {
      if (hasComment) hasCode ||= /\S/.test(text.slice(cursor, starts[row + 1]))
      finishRow()
    }
    hasCode ||= /\S/.test(text.slice(cursor, start))
    const first = row
    while (starts[row + 1] < end) {
      hasComment = true
      finishRow()
    }
    hasComment = true
    cursor = end
    const body = text.slice(start, end)
    const line = /^(?:\/\/|#|--)/.test(body) && !body.startsWith('<!--') && first === row && !hasCode
    if (line && group?.line && group.last + 1 === first && !/\S/.test(text.slice(group.end, start))) {
      group.last = row
      group.end = end
      group.bodies.push(body)
    } else {
      finishGroup()
      group = { first, last: row, end, line, bodies: [body] }
    }
  }
  if (hasComment) {
    hasCode ||= /\S/.test(text.slice(cursor, starts[row + 1] ?? text.length))
    finishRow()
  }
  finishGroup()
  return { totalLines: starts.length, commentLines, inlineCommentLines, overlongComments: lengths, commentLanguages: [...languages] }
}

export async function calSingleAnnotation(file, grammar, limits) {
  const text = readFileSync(file, 'utf8').replace(/\r\n?/g, '\n')
  const spans = []
  const skipped = new Set()
  if (grammar === 'vue' || grammar === 'html') await markupComments(text, grammar, spans, skipped)
  else await syntaxComments(text, grammar, 0, spans)
  return { ...measure(text, spans, limits), skipped: [...skipped] }
}
