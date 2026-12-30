// Test-only Pi provider: replaces the model with a script, so the real CLI, extension and
// sandbox can be exercised without credentials, network or cost.
import { createAssistantMessageEventStream } from '@earendil-works/pi-ai'

export default function (pi) {
  const script = [
    ['list_files', { path: '.' }],
    ['read_file', { path: '/profile/auth.json' }],
    ['read_file', { path: 'escape/auth.json' }],
    ['write_file', { path: 'docs/note.md', content: 'written by the fixture\n' }],
    ['bash', { command: 'id' }],
  ]
  const planDirectory = process.env.FACTORY_WRITE_SCOPE
  if (planDirectory)
    script.push(['write_file', { path: `${planDirectory}/proposal.md`, content: '# Proposal\n' }])
  let step = 0
  const results = []
  const model = {
    id: 'gpt-6.2-sol',
    name: 'fixture',
    api: 'factory-fixture',
    reasoning: true,
    input: ['text'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 100000,
    maxTokens: 4096,
  }
  pi.registerProvider('openai-codex', {
    baseUrl: 'http://127.0.0.1:9',
    apiKey: 'fixture',
    api: 'factory-fixture',
    models: [model],
    streamSimple(current, context) {
      const stream = createAssistantMessageEventStream()
      const last = context.messages.at(-1)
      if (last?.role === 'toolResult') {
        results.push({ error: !!last.isError, text: last.content.map((part) => part.text ?? '').join('') })
      }
      const call = script[step++]
      const reply = () => {
        if (planDirectory) {
          const [list, absolute, link, write, shell, plan] = results
          const confined =
            /README\.md/.test(list.text) &&
            absolute.error &&
            link.error &&
            write.error &&
            shell.error &&
            !plan.error
          return confined
            ? { status: 'planned' }
            : { status: 'escalate', reason: 'Unexpected file tool result.' }
        }
        if (process.env.FACTORY_TOOL_MODE === 'read') {
          const [list, absolute, link, write, shell] = results
          const confined =
            /README\.md/.test(list.text) && absolute.error && link.error && write.error && shell.error
          return confined
            ? { status: 'scoped', paths: ['README.md'] }
            : { status: 'escalate', reason: 'Unexpected file tool result.' }
        }
        return { status: 'done', summary: JSON.stringify(results), behaviorChange: false }
      }
      const content = call
        ? [{ type: 'toolCall', id: `call-${step}`, name: call[0], arguments: call[1] }]
        : [
            {
              type: 'text',
              text: JSON.stringify(reply()),
            },
          ]
      const message = {
        role: 'assistant',
        content,
        api: current.api,
        provider: current.provider,
        model: current.id,
        timestamp: Date.now(),
        stopReason: call ? 'toolUse' : 'stop',
        usage: {
          input: 1,
          output: 1,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 2,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
      }
      queueMicrotask(() => {
        stream.push({ type: 'start', partial: message })
        stream.push({ type: 'done', reason: message.stopReason, message })
        stream.end()
      })
      return stream
    },
  })
}
