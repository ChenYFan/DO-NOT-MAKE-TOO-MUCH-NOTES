import { dirname, basename } from 'node:path/posix'
import { isCommentOnly } from './repo.js'

const pct = (ratio) => `${+(100 * ratio).toFixed(2)}%`
const cap = (all, n) => all ? Infinity : n
const paint = (on, code, str) => on ? `\x1b[${code}m${str}\x1b[0m` : str
const safe = (text) => /[\x00-\x1f\x7f-\x9f]/.test(text) ? JSON.stringify(text).replace(/[\x7f-\x9f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`) : text

function details(scan, summary, limits, all) {
  const groups = Object.create(null)
  const mixed = summary.commentLanguages.length > 1
  const lowFailed = !summary.rules.LOW_SHARE
  const totalFailed = !summary.rules.TOTAL_RATIO
  const candidates = scan.list.filter((f) => isCommentOnly(f) || f.overlongComments.length || f.skipped.length ||
    f.commentRatio > limits.fileRatio || (lowFailed && f.commentRatio > limits.lowRatio) ||
    (totalFailed && f.commentRatio > limits.totalRatio) || (mixed && f.commentLanguages.length))
  candidates.sort((a, b) => Number(Boolean(b.overlongComments.length)) - Number(Boolean(a.overlongComments.length)) || b.commentRatio - a.commentRatio)
  for (const f of candidates.slice(0, cap(all, 15))) {
    const dir = dirname(f.file)
    const row = { file: basename(f.file), comments: f.commentLines, lines: f.totalLines }
    if (isCommentOnly(f)) row.warn = 'COMMENT_ONLY'
    if (mixed && f.commentLanguages.length) row.lang = f.commentLanguages.join('/')
    if (f.overlongComments.length) {
      row.long = f.overlongComments.slice(0, cap(all, 3)).map((b) => [b.startLine, b.endLine, b.hanzi, b.words])
      if (f.overlongComments.length > row.long.length) row.more = f.overlongComments.length - row.long.length
    }
    if (f.skipped.length) row.skip = f.skipped
    const rows = groups[dir] ??= []
    rows.push(row)
  }
  return { groups, omitted: Math.max(0, candidates.length - cap(all, 15)) }
}

export function formatReport(scan, summary, limits, options, t) {
  const { all, color, format } = options
  const { groups, omitted } = details(scan, summary, limits, all)
  const skipped = scan.list.reduce((n, f) => n + f.skipped.length, 0)
  const errors = scan.errors.slice(0, cap(all, 15))
  const failed = Object.keys(summary.rules).filter((key) => !summary.rules[key])
  const status = errors.length || skipped ? 'PARTIAL' : failed.length ? 'FAIL' : summary.commentOnlyFiles ? 'WARN' : 'PASS'
  const { totalFiles: files, totalLines: lines, commentLines: comments, lowRatioFiles: low } = summary
  const stats = { files, lines, comments, cached: scan.hits, low }
  const fix = [...(failed.length ? [t('FIX')] : []), ...(summary.commentLanguages.length > 1 ? [t('FIX_LANG')] : [])]
  if (format === 'json') {
    return JSON.stringify({
      status, project: scan.project, stats, limits, rules: summary.rules,
      ...(summary.commentOnlyFiles ? { warnings: { COMMENT_ONLY: summary.commentOnlyFiles }, checkedFiles: summary.checkedFiles, checkedRatio: summary.checkedRatio } : {}),
      ...(summary.commentLanguages.length ? { commentLang: summary.commentLanguages } : {}),
      ...(omitted ? { omitted } : {}), ...(skipped ? { skipped } : {}),
      ...(errors.length ? { errorCount: scan.errors.length, errors } : {}),
      ...(Object.keys(groups).length ? { groups } : {}), ...(fix.length ? { fix } : {}),
    })
  }

  const human = format === 'human'
  const ratio = pct(summary.totalRatio)
  const statusText = (key) => paint(color, key === 'PASS' ? 32 : key === 'FAIL' ? 31 : 33, t(key))
  const out = [`${statusText(status)} · ${files ? t('SUMMARY', { ...stats, ratio, hits: scan.hits }) : t('EMPTY')}`]
  if (summary.commentOnlyFiles) out.push(paint(color, 33, t('WARN_COMMENT_ONLY', { count: summary.commentOnlyFiles })))
  const project = [
    ...Object.entries(scan.project.languages).sort().map(([lang, count]) => `${lang}:${count}`),
    ...scan.project.frameworks, ...scan.project.tools,
  ]
  if (project.length) out.push(`${t('PROJECT')}: ${project.join(', ')}`)
  const ruleArgs = {
    LOW_SHARE: { low, files: summary.checkedFiles, limit: pct(limits.lowRatio), share: pct(limits.lowShare) },
    FILE_RATIO: { high: summary.highRatioFiles, limit: pct(limits.fileRatio) },
    TOTAL_RATIO: { ratio: pct(summary.checkedRatio), limit: pct(limits.totalRatio) },
    LANG_LEN: { langs: summary.commentLanguages.join('/') || '—', blocks: summary.overlongTotal, ...limits },
  }
  if (summary.checkedFiles) {
    if (human) {
      for (const [key, pass] of Object.entries(summary.rules)) out.push(`  ${statusText(pass ? 'PASS' : 'FAIL')}  ${t(key, ruleArgs[key])}`)
    } else if (failed.length) {
      out.push(`${t('RULES')}: ${failed.map((key) => t(key, ruleArgs[key])).join('; ')}`)
    }
  }
  if (Object.keys(groups).length) {
    if (human) out.push(t('DETAILS'))
    for (const [dir, rows] of Object.entries(groups)) {
      out.push(paint(color, 36, dir === '.' ? t('ROOT') : `${safe(dir)}/`))
      for (const row of rows) {
        const extras = []
        if (row.warn) extras.push(statusText('WARN'))
        if (row.lang) extras.push(row.lang)
        if (row.long) {
          const blocks = row.long.map(([start, end, han, words]) => {
            const location = start === end ? start : `${start}-${end}`
            return human ? `${location} (${han} ${t('HAN')}, ${words} ${t('WORDS')})` : `${location}(${han}/${words})`
          })
          extras.push(`${t('LONG')}: ${blocks.join(', ')}${row.more ? `; ${t('MORE', { count: row.more })}` : ''}`)
        }
        if (row.skip) extras.push(paint(color, 33, `${t('SKIP')}: ${row.skip.map(safe).join(', ')}`))
        out.push(`  ${safe(row.file)} ${pct(row.lines ? row.comments / row.lines : 0)} (${row.comments}/${row.lines})${extras.length ? ` · ${extras.join(' · ')}` : ''}`)
      }
    }
    if (omitted) out.push(t('OMITTED', { count: omitted }))
  }
  for (const error of errors) out.push(t('SCAN_ERR', { path: safe(error.path), code: error.code }))
  if (scan.errors.length > errors.length) out.push(t('OMITTED', { count: scan.errors.length - errors.length }))
  out.push(...fix)
  return out.join('\n')
}
