#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { loadConfig, saveConfig } from '../src/config.js'
import { locales, translator } from '../src/i18n.js'
import { checkRules, calRepoAnnotation } from '../src/repo.js'
import { formatReport } from '../src/report.js'

const flags = new Map([
  ['-h', 'help'], ['--help', 'help'], ['-f', 'force'], ['--force', 'force'],
  ['--no-cache', 'noCache'], ['--all', 'all'], ['--color', 'color'], ['--no-color', 'noColor'],
])

function parse(args) {
  const config = args[0] === 'config'
  if (config) args.shift()
  const options = { config, lang: 'en', changes: [], invalid: false }
  let positional = false
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    const [flag] = arg.split('=')
    if (!positional && arg === '--') positional = true
    else if (!positional && (flag === '--lang' || (!config && flag === '--format'))) {
      const value = arg === flag ? args[++i] : arg.slice(flag.length + 1)
      const key = flag.slice(2)
      const valid = key === 'lang' ? locales : ['human', 'ai', 'json']
      if (valid.includes(value)) options[key] = value
      else options.invalid = true
    } else if (!positional && flags.has(arg) && (!config || flags.get(arg) === 'help')) {
      options[flags.get(arg)] = true
    } else if (!positional && config && (arg === '--global' || arg === '--project') && !options.scope) {
      options.scope = arg.slice(2)
    } else if (!positional && arg.startsWith('-')) options.invalid = true
    else if (!positional && config && arg.includes('=')) options.changes.push(arg)
    else if (options.root === undefined && arg) options.root = arg
    else options.invalid = true
  }
  options.invalid ||= Boolean(options.scope) !== Boolean(options.changes.length) || Boolean(options.color && options.noColor)
  return options
}

async function main() {
  const options = parse(process.argv.slice(2))
  const t = translator(options.lang)
  const root = resolve(options.root ?? '.')
  const error = (key, fields, machine = false) => {
    const message = t(key, fields.path === undefined ? fields : { ...fields, path: JSON.stringify(fields.path) })
    if (machine) console.log(JSON.stringify({ status: 'PARTIAL', errors: [{ ...fields, message }] }))
    else console.error(message)
    return 2
  }
  if (options.invalid) return error('USAGE_ERR', { code: 'USAGE_ERR' }, options.format === 'json')
  try {
    if (options.help) {
      if (options.all) {
        const readDoc = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
        const readme = readDoc('README.md')
        const skill = readDoc('SKILL.md')
        process.stdout.write(`${readme}${readme.endsWith('\n') ? '' : '\n'}\n${skill}`)
      } else {
        console.log(options.config ? t('CFG_HELP') : `${t('HELP')}\n\n${t('CFG_HELP')}\n\n${t('DOC_HELP')}`)
      }
      return 0
    }
    if (options.config && options.scope) {
      const path = saveConfig(root, options.scope, options.changes)
      console.log(t('CFG_DONE', { path: JSON.stringify(path) }))
      return 0
    }
    const limits = loadConfig(root)
    if (options.config) {
      console.log(JSON.stringify(limits, null, 2))
      return 0
    }
    const format = options.format ?? (process.stdout.isTTY ? 'human' : 'ai')
    const color = format === 'human' && !options.noColor && (options.color ||
      (process.stdout.isTTY && !Object.hasOwn(process.env, 'NO_COLOR') && process.env.TERM !== 'dumb'))
    const scan = await calRepoAnnotation(root, { force: options.force, cache: !options.noCache, limits })
    const result = checkRules(scan.list, limits)
    console.log(formatReport(scan, result, limits, { ...options, format, color }, t))
    if (scan.errors.length || scan.list.some((file) => file.skipped.length)) return 2
    return Object.values(result.rules).every(Boolean) ? 0 : 1
  } catch (err) {
    return error('SCAN_ERR', { path: err.path ?? root, code: err.code ?? 'SCAN_ERROR' }, options.format === 'json')
  }
}

process.exitCode = await main()
