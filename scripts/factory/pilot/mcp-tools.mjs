// Minimal stdio MCP server exposing the same confined tools to the Claude Code fallback.
import { createInterface } from 'node:readline'
import { toolset } from './tools.mjs'

const available = toolset(process.env)

function handle({ method, params }) {
  if (method === 'initialize') {
    return {
      protocolVersion: params?.protocolVersion ?? '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'factory', version: '1' },
    }
  }
  if (method === 'ping') return {}
  if (method === 'tools/list') {
    return {
      tools: available.map(({ name, description, parameters }) => ({
        name,
        description,
        inputSchema: parameters,
      })),
    }
  }
  if (method === 'tools/call') {
    try {
      const tool = available.find((candidate) => candidate.name === params.name)
      if (!tool) throw new Error('Unknown tool.')
      return { content: [{ type: 'text', text: tool.call(params.arguments ?? {}) }] }
    } catch (error) {
      return { content: [{ type: 'text', text: error.message }], isError: true }
    }
  }
  return null
}

createInterface({ input: process.stdin }).on('line', (line) => {
  let message
  try {
    message = JSON.parse(line)
  } catch {
    return
  }
  if (message.id === undefined) return
  const result = handle(message)
  const reply = result ? { result } : { error: { code: -32601, message: 'Method not found' } }
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: message.id, ...reply })}\n`)
})
