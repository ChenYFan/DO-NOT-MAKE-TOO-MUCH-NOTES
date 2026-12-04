import { readFileSync } from 'node:fs'

export const locales = ['en', 'zh']

export function translator(lang) {
  const locale = locales.includes(lang) ? lang : 'en'
  const data = JSON.parse(readFileSync(new URL(`../i18n/${locale}.json`, import.meta.url), 'utf8'))
  return (key, values = {}) => data[key].replace(/\{([a-zA-Z0-9_]+)\}/g, (_, name) => String(values[name]))
}
