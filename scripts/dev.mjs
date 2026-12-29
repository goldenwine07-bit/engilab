import { spawn } from 'node:child_process'

const isWindows = process.platform === 'win32'
const npm = isWindows ? 'npm.cmd' : 'npm'

const processes = [
  { name: 'api', args: ['run', 'dev', '-w', '@engilab/api'] },
  { name: 'web', args: ['run', 'dev', '-w', '@engilab/web'] },
].map(({ name, args }) => {
  const child = spawn(npm, args, { stdio: 'inherit', shell: isWindows })
  child.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`[dev] O processo "${name}" terminou com código ${code}.`)
      shutdown(code)
    }
  })
  return child
})

let closing = false
function shutdown(code = 0) {
  if (closing) return
  closing = true
  for (const child of processes) {
    if (!child.killed) child.kill()
  }
  setTimeout(() => process.exit(code), 300)
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))
