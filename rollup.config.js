import { chmodSync, cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire, isBuiltin } from 'node:module'
import { dirname, join } from 'node:path'
import commonjs from '@rollup/plugin-commonjs'
import { nodeResolve } from '@rollup/plugin-node-resolve'
import { minify } from 'terser'

const require = createRequire(import.meta.url)
const parser = '@vscode/tree-sitter-wasm'

export default {
  input: { dnmtmn: 'bin/dnmtmn.js' },
  external: (id) => isBuiltin(id) || id === parser,
  output: { dir: 'dist/bin', entryFileNames: '[name].min.js', format: 'es' },
  plugins: [nodeResolve({ exportConditions: ['node'] }), commonjs(), {
    name: 'runtime-files',
    async renderChunk(code) {
      return minify(code, { module: true, format: { comments: /@license|@preserve|^!/ } })
    },
    writeBundle() {
      const src = dirname(require.resolve(`${parser}/package.json`))
      const dest = join('dist/node_modules', parser)
      mkdirSync(dirname(dest), { recursive: true })
      cpSync(src, dest, { recursive: true })
      cpSync('i18n', 'dist/i18n', { recursive: true })
      cpSync('README.md', 'dist/README.md')
      cpSync('SKILL.md', 'dist/SKILL.md')
      const { name, version, engines } = JSON.parse(readFileSync('package.json', 'utf8'))
      writeFileSync('dist/package.json', JSON.stringify({ name, version, engines, type: 'module' }, null, 2) + '\n')
      chmodSync('dist/bin/dnmtmn.min.js', 0o755)
    },
  }],
}
