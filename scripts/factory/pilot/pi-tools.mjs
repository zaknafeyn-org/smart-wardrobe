// Pi extension: registers the confined file tools. Loaded with --no-builtin-tools.
import { toolset } from './tools.mjs'

export default function (pi) {
  let turns = 0
  pi.on('turn_start', (_event, context) => {
    if (++turns > (Number(process.env.FACTORY_MAX_TURNS) || 1)) context.abort()
  })
  for (const tool of toolset(process.env)) {
    pi.registerTool({
      name: tool.name,
      label: tool.name,
      description: tool.description,
      parameters: tool.parameters,
      async execute(_id, args) {
        return { content: [{ type: 'text', text: tool.call(args) }], details: {} }
      },
    })
  }
}
