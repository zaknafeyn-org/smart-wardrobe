import { createServer } from 'node:http'
import { connect } from 'node:net'

/** Provider endpoints the runner may reach. Everything else is refused. */
export const providerHosts = {
  anthropic: ['api.anthropic.com', 'platform.claude.com', 'console.anthropic.com'],
  openai: ['chatgpt.com', 'auth.openai.com', 'api.openai.com'],
}

/** A CONNECT-only proxy on a Unix socket, so a sandbox without a network can reach only `hosts`. */
export async function startEgress(socketPath, hosts, { dial = connect } = {}) {
  const sockets = new Set()
  const server = createServer((request, response) => {
    response.writeHead(403).end()
  })
  server.on('connect', (request, client, head) => {
    sockets.add(client)
    client.on('error', () => client.destroy())
    const [host, port] = request.url.split(':')
    if (port !== '443' || !hosts.includes(host)) {
      client.end('HTTP/1.1 403 Forbidden\r\n\r\n')
      return
    }
    const upstream = dial({ host, port: 443 }, () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      upstream.write(head)
      upstream.pipe(client)
      client.pipe(upstream)
    })
    sockets.add(upstream)
    upstream.on('error', () => client.destroy())
  })
  await new Promise((resolve, reject) => server.once('error', reject).listen(socketPath, resolve))
  return async () => {
    for (const socket of sockets) socket.destroy()
    await new Promise((resolve) => server.close(resolve))
  }
}
