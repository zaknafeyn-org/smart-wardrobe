import { materialize } from '../planning.mjs'

export const proposal = {
  'proposal.md':
    '# Proposal\n\n## Why\n\nColor names make filters harder to scan.\n\n## What Changes\n\n- Show color swatches in filters.\n\n## Capabilities\n\n### Modified Capabilities\n\n- `wardrobe`: Color swatches in filters.\n\n## Impact\n\nWardrobe filters and tests.\n',
  'design.md': '# Design\n\nReuse the color swatches.\n',
  'tasks.md': '# Tasks\n\n## 1. Filters\n\n- [ ] 1.1 Test color swatches in filters.\n',
  'specs/wardrobe/spec.md':
    '# Spec Delta\n\n## ADDED Requirements\n\n### Requirement: Color swatches\nFilters SHALL show color swatches.\n\n#### Scenario: Open filters\n- **WHEN** a person opens filters\n- **THEN** common color choices show swatches.\n',
}

export function plannedFor(number, files = proposal) {
  const folder = `openspec/changes/factory-issue-${number}`
  return {
    result: { status: 'planned' },
    files: Object.fromEntries(Object.entries(files).map(([path, body]) => [`${folder}/${path}`, body])),
  }
}

export async function planTool(work, tool, [cmd, , name]) {
  let stdout = ''
  if (tool === 'openspec' && cmd === 'new') {
    materialize(work, { [`openspec/changes/${name}/.openspec.yaml`]: 'schema: spec-driven\n' })
  }
  if (tool === 'openspec' && cmd === 'show') {
    stdout = JSON.stringify({
      deltas: [
        {
          spec: 'wardrobe',
          operation: 'ADDED',
          requirement: { name: 'Color swatches', text: 'Filters SHALL show color swatches.', scenarios: [] },
        },
      ],
    })
  }
  return { code: 0, stdout, stderr: '' }
}
