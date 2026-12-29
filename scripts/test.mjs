import { readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { spawnSync } from 'node:child_process'

const root = process.cwd()
const roots = ['packages', 'apps']
const files = []

function walk(directory) {
  let entries = []
  try {
    entries = readdirSync(directory)
  } catch {
    return
  }
  for (const entry of entries) {
    if (entry === 'node_modules' || entry === 'dist') continue
    const full = join(directory, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) walk(full)
    else if (entry.endsWith('.test.ts')) files.push(full)
  }
}

for (const base of roots) walk(join(root, base))
files.sort()

if (files.length === 0) {
  console.error('Nenhum ficheiro de teste encontrado.')
  process.exit(1)
}

console.log(`A executar ${files.length} ficheiro(s) de teste:\n${files.map((f) => '  - ' + relative(root, f)).join('\n')}\n`)

const result = spawnSync(process.execPath, ['--import', 'tsx', '--test', ...files], {
  stdio: 'inherit',
  cwd: root,
  env: { ...process.env, NODE_ENV: 'test' },
})

process.exit(result.status ?? 1)
