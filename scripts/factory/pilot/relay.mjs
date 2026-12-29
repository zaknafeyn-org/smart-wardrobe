// Runs inside the runner sandbox: exposes the egress socket as a loopback proxy, then runs the CLI.
import { spawn } from 'node:child_process'
import { connect, createServer } from 'node:net'

const [socketPath, command, ...args] = process.argv.slice(2)
const server = createServer((client) => {
  const upstream = connect(socketPath)
  client.on('error', () => upstream.destroy())
  upstream.on('error', () => client.destroy())
  client.pipe(upstream).pipe(client)
})
server.listen(3128, '127.0.0.1', () => {
  const child = spawn(command, args, { stdio: 'inherit' })
  child.on('error', () => process.exit(127))
  child.on('exit', (code) => process.exit(code ?? 1))
})
