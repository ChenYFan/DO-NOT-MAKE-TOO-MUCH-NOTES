import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { defaults } from '../src/config.js'
import { calSingleAnnotation, grammarFor } from '../src/scan.js'

const cases = [
  ['JavaScript', 'app.js', ['const url = "https://example.test";', '', '// first', '// second', 'const n = 1; // inline'], 2, [[3, 4], [5, 5]]],
  ['TypeScript (TSX)', 'app.tsx', ['const name: string = "/* text */";', 'const app = <div>{/* inline */}{name}</div>;', '// trailing'], 1, [[2, 2], [3, 3]]],
  ['C', 'main.c', ['/* first', '', 'last */', 'int n = 1; /* inline */'], 3, [[1, 3], [4, 4]]],
  ['C++', 'main.cpp', ['auto text = R"(// literal)";', '// reason', 'int n = 1;'], 1, [[2, 2]]],
  ['Python', 'main.py', ['text = "# literal"', '# reason', 'x = 1  # inline'], 1, [[2, 2], [3, 3]]],
  ['Go', 'main.go', ['package main', 'var s = `// literal`', '', '// reason'], 1, [[4, 4]]],
  ['Rust', 'lib.rs', ['/* outer', '   /* nested */', '   end */', 'const N: i32 = 1; // inline'], 3, [[1, 3], [4, 4]]],
  ['Java', 'App.java', ['class App {', '  String text = "// literal";', '  /** reason */', '  int n = 1;', '}'], 1, [[3, 3]]],
  ['C#', 'App.cs', ['class App {', '  string text = @"// literal";', '  // reason', '}'], 1, [[3, 3]]],
  ['HTML', 'index.html', ['<div title="<!-- literal -->">', '<!-- reason -->', '</div><!-- inline -->'], 1, [[2, 2], [3, 3]]],
  ['Vue', 'App.vue', ['<template>', '<!-- template -->', '</template>', '<script setup lang="ts">', '// script', '</script>', '<style>/* inline */</style>'], 2, [[2, 2], [5, 5], [7, 7]]],
]

for (const [language, name, lines, commentLines, ranges] of cases) {
  test(`${language}: finds exact comment ranges and counts comment-only lines`, async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'dnmtmn-'))
    t.after(() => rmSync(dir, { recursive: true }))
    const file = join(dir, name)
    writeFileSync(file, lines.join('\r\n') + '\r\n')

    const result = await calSingleAnnotation(file, grammarFor(file), { ...defaults, words: 0 })
    assert.equal(result.totalLines, lines.length)
    assert.equal(result.commentLines, commentLines)
    assert.deepEqual(result.overlongComments.map(({ startLine, endLine }) => [startLine, endLine]), ranges)
  })
}
